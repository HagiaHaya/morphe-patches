// Run with node --test patches/src/test/js/aethric-boosts.test.cjs
// Auto Boosts: while Auto Battle farms on the world map, keep the chosen 1-hour consumables lit
// (Occult Candle: twice the monsters, seen live as monster_seed_bonus 2; Lucky Coin: gold x2;
// Silver Lucky Coin: orns). Items and their active effects are matched by icon, never by text.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, plain } = require('./aethric-quest-harness.cjs');

const CANDLE = { id: 'candle-type', name: 'Okultystyczna Świeca', type: 'field', icon: 'img/useables/candle.png', count: 152 };
const LURE = { id: 'lure-type', name: 'Nęcąca Świeca', type: 'field', icon: 'img/useables/affinity_candle.png', count: 166 };
const GOLD = { id: 'gold-type', name: 'Szczęśliwa Moneta', type: 'field', icon: 'img/useables/lucky_coin.png', count: 406 };
const ORNS = { id: 'orns-type', name: 'Srebrna Moneta Szczęścia', type: 'field', icon: 'img/useables/silver_coin.png', count: 394 };
const WRIT = { id: 'writ-type', name: 'Writ of the Royal Hunt', type: 'field', icon: 'img/useables/royal_hunt_writ.png', count: 4 };

function boostGame(over = {}) {
    const storage = over.storage || {};
    const g = questGame(storage);
    const { window } = g;
    window.autoQuest = false;
    window.activateAutoBattle = true;
    window.autoBoosts = true;
    window.currentUser.active_items = over.active || [];
    g.responses['GET /api/inventory/'] = { success: true, result: over.inventory || [CANDLE, LURE, GOLD, ORNS, WRIT] };
    let refreshed = 0;
    g.bridge.refreshPlayer = () => { refreshed++; return true; };
    g.refreshed = () => refreshed;
    g.uses = () => g.calls.filter(c => c[0] === 'post' && /\/api\/player\/$/.test(c[1]) && c[2] && c[2].action === 'item').map(c => c[2].type_id);
    g.tick = async (n = 1, step = 15000) => {
        for (let i = 0; i < n; i++) { g.clock.now += step; window.__qm.performAutoBoosts(g.clock.now); for (let k = 0; k < 8; k++) await g.flush(); }
    };
    return { g, storage, q: window.__qm };
}

test('the default boosts are lit while Auto Battle farms: candle, gold and orns coins, not the strong-monster candle or the scarce writ', async () => {
    const { g } = boostGame();
    await g.tick(6);
    assert.deepEqual(g.uses().sort(), ['candle-type', 'gold-type', 'orns-type']);
    assert.ok(g.refreshed() >= 1, 'the session is refreshed after a use (fresh active effects)');
    const rows = plain(await g.window.__qm.battleLogAll()).filter(r => r.type === 'boost');
    assert.equal(rows.length, 3);
});

test('a boost that is active (its effect icon is in active_items) is not used again', async () => {
    const { g } = boostGame({ active: [{ id: 'x1', uuid: 'e1', icon: 'img/useables/candle.png', expires: 3000, monster_seed_bonus: 2 }] });
    await g.tick(6);
    assert.ok(!g.uses().includes('candle-type'));
});

test('a boost is renewed when its hour runs out, counted from when the mod first saw it', async () => {
    const { g } = boostGame({ active: [{ id: 'x1', uuid: 'e1', icon: 'img/useables/candle.png', expires: 120, monster_seed_bonus: 2 }] });
    await g.tick(2);
    assert.ok(!g.uses().includes('candle-type'));
    await g.tick(6); // 120 s on: about to run out (the snapshot's expires is not updated)
    assert.ok(g.uses().includes('candle-type'));
});

test('after a use the boost counts as active for the hour even before the session shows it', async () => {
    const { g } = boostGame({ inventory: [CANDLE] });
    await g.tick(2);
    assert.equal(g.uses().length, 1);
    await g.tick(200); // 50 minutes, active_items never updated
    assert.equal(g.uses().length, 1);
    await g.tick(50); // past the hour
    assert.equal(g.uses().length, 2);
});

test('no boost in a fight, in town, on a refill or upgrade trip, with Auto Battle or Auto Boosts off', async () => {
    for (const [k, v] of [['inBattle', true], ['gigaRefillActive', true], ['activateAutoBattle', false], ['autoBoosts', false]]) {
        const { g } = boostGame();
        g.window[k] = v;
        await g.tick(4);
        assert.deepEqual(g.uses(), [], k);
    }
    const { g } = boostGame();
    g.window.gigaTownApi = { uuid: () => 'home' };
    await g.tick(4);
    assert.deepEqual(g.uses(), [], 'in town');
});

test('a boost with none left is not looked for again for a while, and the status says so', async () => {
    const { g, q } = boostGame({ inventory: [GOLD, ORNS] });
    await g.tick(4);
    const gets = () => g.calls.filter(c => c[0] === 'get' && /\/api\/inventory\/$/.test(c[1])).length;
    const before = gets();
    await g.tick(20); // 5 minutes
    assert.equal(gets(), before, 'no inventory reads just for the missing candle');
    assert.match(q.autoBoostsStatusText(g.clock.now), /More Monsters: none left/);
});

test('Auto Boosts settings: defaults, saved with the profile, on the Potion Refill tab', () => {
    const storage = {};
    const g = questGame(storage);
    assert.deepEqual([g.window.autoBoosts, g.window.boostMonsters, g.window.boostStronger, g.window.boostGold, g.window.boostOrns, g.window.boostRoyalHunt], [false, true, false, true, true, false]);
    Object.assign(g.window, { autoBoosts: true, boostMonsters: false, boostStronger: true, boostGold: false, boostOrns: false, boostRoyalHunt: true });
    g.window.saveProfile();
    const w = questGame(storage).window;
    assert.deepEqual([w.autoBoosts, w.boostMonsters, w.boostStronger, w.boostGold, w.boostOrns, w.boostRoyalHunt], [true, false, true, false, false, true]);
    const all = [];
    const walk = n => { if (!n) return; if (typeof n.textContent === 'string' && n.textContent) all.push(n.textContent); (n.children || []).forEach(walk); };
    walk(g.window.__qm.buildRefillTab());
    for (const label of ['Auto Boosts', 'More Monsters', 'Stronger Monsters', 'Gold', 'Orns', 'Royal Hunt']) assert.ok(all.includes(label), label);
});
