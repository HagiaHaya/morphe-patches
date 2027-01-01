// Run with node --test patches/src/test/js/aethric-developer.test.cjs
// Develop Origin Town: the builder pays material prices from the bag, builds every useful building
// it can afford above a gold reserve, upgrades buildings (Citadel first), and Claim Rewards takes
// the Citadel offering.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, plain } = require('./aethric-quest-harness.cjs');

const b = (id, shop_type, gold, more) => ({ id, type: 'building', shop_type, name: id, price: Object.assign({ gold, orns: 0, wood: 0, stone: 0, hide: 0, runestone: 0, tokens: 0 }, more) });
const CATALOG = [b('Shop', 0, 50000, { wood: 25 }), b('Blacksmith', 1, 125000, { stone: 5 }), b('Citadel', 16, 5000000, { stone: 15 }),
    b('Residence', 20, 500000, { wood: 10, stone: 2 }), b('Wayvessel', 18, 10000000, { stone: 25 }),
    { id: 'candy', type: 'decor', shop_type: 'decor__candy', name: 'Candy', price: { tokens: 3 } }];
const BAG = [{ id: 'w', name: 'Wood', icon: 'img/materials/wood.png', type: 'material', count: 500 },
    { id: 's', name: 'Stone', icon: 'img/materials/stone.png', type: 'material', count: 400 },
    { id: 'pr', name: 'Perfect Runestone', icon: 'img/materials/perfect_runestone.png', type: 'material', count: 50 }];

test('the wallet counts wood, stone, hide and runestone from the bag', () => {
    const { window } = questGame();
    assert.deepEqual(plain(window.__qm.homeWallet({ gold: 100, orns: 5 }, BAG)), { gold: 100, orns: 5, wood: 500, stone: 400, hide: 0, runestone: 0 });
});

test('a story build with a material price is built when the bag has the materials', () => {
    const { window } = questGame();
    const want = [{ req_key: 'build', req_meta_hint: { cls_key: 'build', amount: { thing: 1, num_required: 1, num_acquired: 0 } } }];
    const wallet = window.__qm.homeWallet({ gold: 1000000 }, BAG);
    assert.equal(window.__qm.pickBuildable(CATALOG, want, wallet).id, 'Blacksmith');
});

test('Develop picks the most useful unbuilt building it can pay above the gold reserve', () => {
    const { window } = questGame();
    const pick = (gold, built, reserve, refused) => {
        const p = window.__qm.pickBuildable(CATALOG, [], window.__qm.homeWallet({ gold }, BAG), { develop: true, built, reserve, refused });
        return p && p.id;
    };
    assert.equal(pick(20000000, { 0: true }, 5000000), 'Citadel', 'Citadel first');
    assert.equal(pick(20000000, { 0: true, 16: true }, 5000000), 'Residence');
    assert.equal(pick(6000000, { 0: true }, 2000000), 'Residence', 'Citadel (5M) would cut into the 2M reserve of 6M');
    assert.equal(pick(20000000, { 0: true, 16: true, 20: true, 1: true }, 5000000), 'Wayvessel');
    assert.equal(pick(20000000, { 0: true, 16: true, 20: true, 1: true, 18: true }, 5000000), null, 'never decor');
    assert.equal(pick(20000000, { 0: true }, 5000000, { 16: true }), 'Residence', 'a type the town refused is skipped');
});

test('without Develop the builder still only builds story and free buildings', () => {
    const { window } = questGame();
    assert.equal(window.__qm.pickBuildable(CATALOG, [], window.__qm.homeWallet({ gold: 1e9 }, BAG)), null);
});

function devGame(levels, maxLevel = {}) {
    const g = questGame();
    const { window, responses } = g;
    window.autoQuest = false;
    window.SERVER_URI = 'https://srv';
    window.currentUser.gold = 10000000;
    window.autoDevelopHome = true;
    window.homeGoldReserve = 2000000;
    const buildings = [{ uuid: 'home:house', keep_type: 23, type: 'building' }, { uuid: 'shop1', shop_type: 0, type: 'building' }, { uuid: 'cit1', shop_type: 16, type: 'building' }]
        .concat(Object.keys(levels).filter(u => !['home:house', 'shop1', 'cit1'].includes(u)).map(u => ({ uuid: u, shop_type: maxLevel[u] ? 40 : 24, type: 'building' })));
    responses['POST towns undefined'] = () => ({ success: true, result: { buildings } });
    responses['GET https://srv/api/build/'] = () => ({ success: true, result: [] });
    responses['GET https://srv/api/inventory/'] = () => ({ success: true, result: BAG });
    responses['GET shopkeeper'] = p => ({ success: true, result: Object.assign({ uuid: p.uuid, upgradable: levels[p.uuid] < (maxLevel[p.uuid] || 10), maximum_level: maxLevel[p.uuid] || 10, level: levels[p.uuid], upgrade_cost: 100000 * levels[p.uuid] }) });
    responses['POST https://srv/api/shops/ upgrade'] = p => { levels[p.uuid]++; return { success: true }; };
    g.upgrades = () => g.calls.filter(c => c[0] === 'post' && c[2] && c[2].action === 'upgrade').map(c => c[2].uuid);
    g.tick = async (n, step = 1000) => { for (let i = 0; i < n; i++) { g.clock.now += step; window.upkeepTick(); await g.flush(); } };
    return g;
}

test('with nothing left to build, Develop upgrades the Citadel first, then the Shop, up to level 10', async () => {
    const levels = { 'home:house': 10, shop1: 1, cit1: 8 };
    const g = devGame(levels);
    g.window.syncUpkeep();
    await g.tick(10);
    assert.deepEqual(g.upgrades().slice(0, 3), ['cit1', 'cit1', 'shop1']);
    assert.equal(levels.cit1, 10);
});

test('Develop never upgrades into the gold reserve', async () => {
    const levels = { 'home:house': 10, shop1: 9, cit1: 10 };
    const g = devGame(levels);
    g.window.currentUser.gold = 2800000; // a 2M reserve leaves 800k: the 900k upgrade waits
    g.window.syncUpkeep();
    await g.tick(10);
    assert.deepEqual(g.upgrades(), []);
});

function giftGame(offer) {
    const g = questGame();
    const { window, responses } = g;
    window.autoQuest = false;
    window.SERVER_URI = 'https://srv';
    window.autoClaimRewards = true;
    responses['GET https://srv/api/context/'] = () => ({ success: true, result: { archpaths: [], gift_available: true } });
    responses['POST towns undefined'] = () => ({ success: true, result: { buildings: [{ uuid: 'cit1', shop_type: 16, type: 'building' }] } });
    responses['GET shopkeeper'] = () => ({ success: true, result: { uuid: 'cit1', type: 16, inventory: offer } });
    g.gifts = () => g.calls.filter(c => c[0] === 'post' && c[1] === 'shopkeeper' && c[2].action === 'claim-gift' && c[2].uuid === 'cit1');
    g.run = async () => { window.syncUpkeep(); for (let i = 0; i < 10; i++) { g.clock.now += 1000; window.upkeepTick(); await g.flush(); } };
    return g;
}

test('Claim Rewards takes the Citadel offering while the Citadel holds one', async () => {
    const g = giftGame([{ name: 'Offering' }]);
    await g.run();
    assert.equal(g.gifts().length, 1);
});

test('no Citadel offering waiting: nothing is claimed (gift_available alone does not count)', async () => {
    const g = giftGame([]);
    await g.run();
    assert.equal(g.gifts().length, 0);
});

test('Develop Origin Town and its gold reserve are saved and on the Automation tab', () => {
    const storage = {};
    const g = questGame(storage);
    const tab = g.window.__qm.buildAutomationTab();
    const labels = [];
    const walk = n => { if (!n) return; if (n.tagName === undefined && typeof n.textContent === 'string' && n.textContent) labels.push(n.textContent); (n.children || []).forEach(walk); };
    walk(tab);
    assert.ok(labels.includes('Develop Origin Town'), labels.join('|'));
    assert.ok(labels.includes('Gold Reserve'));
    g.window.autoDevelopHome = true; g.window.homeGoldReserve = 50000000; g.window.saveProfile();
    const again = questGame(storage).window;
    assert.equal(again.autoDevelopHome, true);
    assert.equal(again.homeGoldReserve, 50000000);
});

test('the gold reserve is a fixed amount: many upgrades in a row never go below it', async () => {
    const levels = { 'home:house': 1, shop1: 1, cit1: 1 };
    const g = devGame(levels); // 10M gold, 2M reserve
    g.window.syncUpkeep();
    for (let run = 0; run < 6; run++) { await g.tick(5); g.clock.now += 11 * 60000; }
    assert.ok(g.window.currentUser.gold >= 2000000, String(g.window.currentUser.gold));
    assert.ok(g.upgrades().length > 10, 'kept upgrading while above the reserve');
});

test('the gold reserve defaults to 10 million', () => {
    assert.equal(questGame().window.homeGoldReserve, 10000000);
});

test('buildings that go past level 10 (Grand Market, up to 100) wait until every other building is at 10', async () => {
    // Seen live: the Grand Market went 10 -> 46 (4.6M a level by then) while six buildings sat at level 1.
    const levels = { 'home:house': 10, shop1: 10, cit1: 10, gm: 46, tp: 1, ref: 1 };
    const g = devGame(levels, { gm: 100 });
    g.window.syncUpkeep();
    await g.tick(10);
    assert.deepEqual(g.upgrades().slice(0, 4), ['tp', 'ref', 'tp', 'ref'], 'the lowest level first');
    assert.ok(!g.upgrades().includes('gm'));
});

test('the Grand Market past 10 is upgraded once everything else is done', async () => {
    const levels = { 'home:house': 10, shop1: 10, cit1: 10, gm: 46 };
    const g = devGame(levels, { gm: 100 });
    g.window.syncUpkeep();
    await g.tick(5);
    assert.ok(g.upgrades().includes('gm'));
});

// ---- Build Residences (the player's request, 2027-01-01) ---------------------------------------
// Town Hall (shop_type 15) reports residences 11 / residences_max 20. A Residence costs 6M gold,
// 120 Wood and 24 Stone (seen live in /api/build/). Build them one after another until the Town
// Hall's maximum, never below the gold reserve.
const RES = b('Residence', 20, 6000000, { wood: 120, stone: 24 });

test('Build Residences picks a Residence while the town has fewer than the Town Hall allows', () => {
    const { window } = questGame();
    const wallet = window.__qm.homeWallet({ gold: 50000000 }, BAG);
    const pick = (residences, reserve = 10000000, refused) => {
        const p = window.__qm.pickBuildable([RES], [], wallet, { residences, reserve, built: { 20: true }, refused });
        return p && p.id;
    };
    assert.equal(pick(9), 'Residence', 'even with a Residence built (Develop alone skips built types)');
    assert.equal(pick(0), null, 'at the maximum');
    assert.equal(pick(9, 45000000), null, 'the 6M would cut into the reserve');
    assert.equal(pick(9, 10000000, { 20: true }), null, 'refused lately (e.g. no free spot)');
    const poor = window.__qm.homeWallet({ gold: 50000000 }, [{ icon: 'img/materials/wood.png', type: 'material', count: 50 }, BAG[1]]);
    assert.equal(window.__qm.pickBuildable([RES], [], poor, { residences: 9, reserve: 0, built: {} }), null, 'not enough Wood');
});

function resGame({ residences = 11, wood = 500, stone = 400, gold = 60000000 } = {}) {
    const g = questGame();
    const { window, api, responses } = g;
    window.autoQuest = false;
    window.SERVER_URI = 'https://srv';
    window.currentUser.gold = gold;
    window.buildResidences = true;
    window.homeGoldReserve = 10000000;
    const buildings = [{ uuid: 'hall', shop_type: 15, type: 'building' }];
    for (let i = 0; i < residences; i++) buildings.push({ uuid: 'r' + i, shop_type: 20, type: 'building' });
    const bag = [{ id: 'w', icon: 'img/materials/wood.png', type: 'material', count: wood }, { id: 's', icon: 'img/materials/stone.png', type: 'material', count: stone }];
    responses['POST towns undefined'] = () => ({ success: true, result: { buildings } });
    responses['GET https://srv/api/build/'] = () => ({ success: true, result: [RES] });
    responses['GET https://srv/api/inventory/'] = () => ({ success: true, result: bag });
    responses['GET shopkeeper'] = p => ({ success: true, result: p.uuid === 'hall' ? { uuid: 'hall', type: 15, residences: buildings.filter(x => x.shop_type === 20).length, residences_max: 20 } : { uuid: p.uuid, upgradable: false } });
    g.built = [];
    api.enterTown = uuid => {
        g.calls.push(['enterTown', uuid]);
        window.gigaTownApi = { uuid: () => uuid, loaded: () => true, shops: () => [],
            leave() { g.calls.push(['leave']); window.gigaTownApi = null; },
            build(id, type, cb) {
                g.built.push(id);
                buildings.push({ uuid: 'n' + g.built.length, shop_type: 20, type: 'building' });
                bag[0].count -= 120; bag[1].count -= 24; window.currentUser.gold -= 6000000;
                cb(true, { success: true });
            } };
        return true;
    };
    g.buildings = buildings;
    g.tick = async (n, step = 1000) => { for (let i = 0; i < n; i++) { g.clock.now += step; window.upkeepTick(); await g.flush(); } };
    return g;
}

test('Build Residences builds one after another until the Town Hall maximum, then stops', async () => {
    const g = resGame({ residences: 17 });
    g.window.syncUpkeep();
    await g.tick(600);
    assert.equal(g.built.length, 3, 'three more: 17 -> 20');
    assert.equal(g.buildings.filter(x => x.shop_type === 20).length, 20);
    await g.tick(1800);
    assert.equal(g.built.length, 3, 'none past the maximum');
});

test('Build Residences stops at the gold reserve', async () => {
    const g = resGame({ residences: 11, gold: 23000000 }); // 10M reserve: two 6M Residences fit
    g.window.syncUpkeep();
    await g.tick(900);
    assert.equal(g.built.length, 2);
});

test('the Wood and Stone the remaining Residences need are what the Market Buyer tops up', () => {
    const { window } = questGame();
    window.buildResidences = true;
    const need = plain(window.__qm.residenceMaterialNeed({ residences: 11, max: 20, price: { wood: 120, stone: 24 } },
        window.__qm.homeWallet({ gold: 0 }, [{ icon: 'img/materials/wood.png', type: 'material', count: 700 }, { icon: 'img/materials/stone.png', type: 'material', count: 1000 }])));
    assert.deepEqual(need, { wood: 1080, stone: 216, shortWood: 380, shortStone: 0 });
});

test('Build Residences is off by default, saved with the profile, and on the Automation tab', () => {
    const storage = {};
    const g = questGame(storage);
    assert.equal(g.window.buildResidences, false);
    g.window.buildResidences = true;
    g.window.saveProfile();
    assert.equal(questGame(storage).window.buildResidences, true);
    const all = [];
    const walk = n => { if (!n) return; if (typeof n.textContent === 'string' && n.textContent) all.push(n.textContent); (n.children || []).forEach(walk); };
    walk(g.window.__qm.buildAutomationTab());
    assert.ok(all.includes('Build Residences'));
});
