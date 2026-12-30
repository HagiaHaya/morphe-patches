// Run with node --test patches/src/test/js/aethric-autoupgrade.test.cjs
// Auto Upgrade: carries out the Upgrade Planner's plan within the player's rules.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, fakeTown, plain } = require('./aethric-quest-harness.cjs');

const MAGE = 29;
const mat = (id, amount) => ({ amount, material: { id, name: id } });
const step = (o = {}) => Object.assign({ from: 1, to: 2, gain: { magic: 10 }, gold: 100000, whetstone: null, minutes: 60, orns: 10, mats: {}, exact: true }, o);
const row = (o = {}) => Object.assign({ slot: 'weapon', item: { uuid: 'i1', name: 'Staff', level: 1, place: 'weapon' }, worn: null, from: 1, to: 2,
    steps: [step()], gold: 100000, gain: 0.01, gainNow: 0.01, gainNext: 0.01, ratio: 1e-7, wear: false, overtakesAt: null, exact: true, blocked: null }, o);
const ctx = (o = {}) => Object.assign({ gold: 30000000, reserve: 10000000, budgetLeft: 5000000, stones: {}, keepStones: 5, now: 1 }, o);

function qm(storage = {}) {
    const g = questGame(storage);
    return { g, q: g.window.__qm };
}

// ---- Task 1: choosing actions ---------------------------------------------------------------
test('whetstones first, keep the last few', () => {
    const { q } = qm();
    const r = row({ steps: [step({ whetstone: 'upgrade_weapon_2' })], gold: 0 });
    assert.equal(plain(q.chooseUpgradeActions([r], ctx({ stones: { upgrade_weapon_2: 6 } }))).stones.length, 1);
    assert.equal(plain(q.chooseUpgradeActions([r], ctx({ stones: { upgrade_weapon_2: 5 } }))).stones.length, 0);
});

test('budget and reserve limit the steps', () => {
    const { q } = qm();
    const rows = [row({ item: { uuid: 'a' }, gain: 0.05, gold: 3000000, steps: [step({ gold: 3000000 })] }),
        row({ item: { uuid: 'b' }, gain: 0.05, gold: 3000000, steps: [step({ gold: 3000000 })] })];
    const a = plain(q.chooseUpgradeActions(rows, ctx({ budgetLeft: 5000000 })));
    assert.deepEqual(a.smith.map(r => r.item.uuid), ['a'], 'the second step would pass the daily budget');
    const b = plain(q.chooseUpgradeActions(rows, ctx({ gold: 14000000, budgetLeft: 50000000 })));
    assert.deepEqual(b.smith.map(r => r.item.uuid), ['a'], 'the second step would go below the reserve');
});

test('low-value rows are ignored', () => {
    const { q } = qm();
    // 0.1% gain for 1M gold = 0.001 per 1M: under 0.002
    const r = row({ gain: 0.001, gold: 1000000, steps: [step({ gold: 1000000 })] });
    assert.equal(plain(q.chooseUpgradeActions([r], ctx())).smith.length, 0);
});

test('material-blocked rows ask for dismantling; other blocks do not', () => {
    const { q } = qm();
    const a = plain(q.chooseUpgradeActions([row({ blocked: { reason: 'material', text: 'needs 3 x' } }), row({ item: { uuid: 'g' }, blocked: { reason: 'gold', text: 'reserve' } })], ctx()));
    assert.deepEqual(a.dismantleFor.map(r => r.item.uuid), ['i1']);
    assert.equal(a.smith.length, 0);
});

test('a spare that already beats the worn item is worn', () => {
    const { q } = qm();
    const worn = { uuid: 'w', place: 'torso' };
    const now = row({ slot: 'torso', item: { uuid: 's', level: 4, place: 'torso' }, worn, wear: true, overtakesAt: 4, from: 4 });
    const later = row({ slot: 'head', item: { uuid: 'h', level: 1, place: 'head' }, worn, wear: true, overtakesAt: 3, from: 1 });
    assert.deepEqual(plain(q.chooseUpgradeActions([now, later], ctx())).equip.map(r => r.item.uuid), ['s']);
});

// ---- Task 2: dismantling -----------------------------------------------------------------------
const spare = (uuid, o = {}) => Object.assign({ uuid, name: uuid, base_name: uuid, type: 'weapon', place: 'weapon', tier: 6, quality_id: 'standard', quality: 'standard',
    level: 1, price_gold: 40000, upgrade_materials: [mat('rd', 3)] }, o);
const target = row({ item: spare('t', { tier: 7, quality_id: 'ornate', quality: 'ornate', level: 4 }), gain: 0.03, gold: 3255000,
    steps: [step({ from: 4, to: 5, gold: 3255000, mats: { rd: 12 } })], blocked: { reason: 'material', text: 'needs 12 rd (have 9)' } });
const inv = extra => [target.item, { uuid: 'm', id: 'rd', type: 'material', count: 9 }].concat(extra);

test('dismantle picks weakest matching spares, never plan or ornate items', () => {
    const { q } = qm();
    const items = [spare('t6a'), spare('t5', { tier: 5 }), spare('t6b'), spare('plan1'), spare('orn', { quality_id: 'ornate', quality: 'ornate' }),
        spare('lock', { locked: true }), spare('other', { upgrade_materials: [mat('wood', 3)] }), spare('t6c')];
    const yields = { t5: { rd: 1 }, t6a: { rd: 1 }, t6b: { rd: 1 }, t6c: { rd: 1 } };
    const res = plain(q.pickDismantle(inv(items), target, { plan1: true, t: true }, yields, { dismantledToday: 0 }));
    assert.equal(res.ok, true, res.reason);
    assert.deepEqual(res.items.map(i => i.uuid), ['t5', 't6a', 't6b']);
    assert.equal(res.gives, 3);
    assert.equal(res.saleValue, 3 * 10000);
});

test('sale value counts as cost: expensive sources are refused', () => {
    const { q } = qm();
    const boss = n => spare('boss' + n, { price_gold: 6000000 });
    const yields = { boss1: { rd: 1 }, boss2: { rd: 1 }, boss3: { rd: 1 } };
    const res = plain(q.pickDismantle(inv([boss(1), boss(2), boss(3)]), target, { t: true }, yields, { dismantledToday: 0, budgetLeft: 5000000 }));
    assert.equal(res.ok, false);
    assert.match(res.reason, /the spares are worth 4\.5M gold sold/);
});

test('unknown kinds go one at a time; daily limit', () => {
    const { q } = qm();
    const res = plain(q.pickDismantle(inv([spare('new1', { base_name: 'New' }), spare('new2', { base_name: 'New' }), spare('new3', { base_name: 'New' })]), target, { t: true }, {}, { dismantledToday: 0 }));
    assert.equal(res.ok, false);
    assert.deepEqual(res.items.map(i => i.uuid), ['new1'], 'learn the yield first');
    assert.equal(res.reason, 'learning what New gives');
    const yields = { t6a: { rd: 1 }, t6b: { rd: 1 }, t6c: { rd: 1 } };
    const capped = plain(q.pickDismantle(inv([spare('t6a'), spare('t6b'), spare('t6c')]), target, { t: true }, yields, { dismantledToday: 19 }));
    assert.equal(capped.ok, false);
    assert.equal(capped.reason, 'daily limit');
});

test('plan items are protected from Auto Junk and Quick Upgrade', () => {
    const { g, q } = qm();
    q.notePlanProtected([row({ item: { uuid: 'planA' } }), row({ item: { uuid: 'planB' } })]);
    const keep = plain(q.protectedUuids({}));
    assert.ok(keep.planA && keep.planB);
    const junk = plain(q.chooseJunk([spare('planA'), spare('free')], {}, 7)).map(i => i.uuid);
    assert.ok(junk.indexOf('planA') === -1, 'Auto Junk keeps plan items: ' + junk);
});

test('quality comes from quality_id, not the game language (a Polish ornate item is ornate)', () => {
    const { q } = qm();
    const polish = spare('pl', { quality: 'ornamentowej jakości', quality_id: 'ornate' });
    const junk = plain(q.chooseJunk([polish, spare('std', { quality: 'standardowy', quality_id: 'standard' })], {}, 7)).map(i => i.uuid);
    assert.ok(junk.indexOf('pl') === -1, 'Auto Junk keeps a Polish ornate item: ' + junk);
});

test('dismantling posts each item, learns the yield and logs it', async () => {
    const storage = {};
    const g = questGame(storage);
    let count = 9;
    g.responses['GET /api/inventory/'] = () => ({ success: true, result: [{ uuid: 'm', id: 'rd', type: 'material', count }] });
    g.responses['POST /api/inventory/ dismantle'] = () => { count += 1; return { success: true }; };
    const res = plain(await g.window.__qm.dismantleItems([spare('x1', { base_name: 'Kind X' }), spare('x2', { base_name: 'Kind X' })], 'rd'));
    for (let i = 0; i < 6; i++) await g.flush();
    assert.equal(res.gained, 2);
    assert.deepEqual(g.calls.filter(c => c[0] === 'post' && c[2] && c[2].action === 'dismantle').map(c => c[2].uuid), ['x1', 'x2']);
    assert.equal(JSON.parse(storage.gigaDismantleYields)['Kind X'].rd, 1);
    const rows = plain(await g.window.__qm.battleLogAll()).filter(r => r.type === 'dismantle');
    assert.equal(rows.length, 2);
});
