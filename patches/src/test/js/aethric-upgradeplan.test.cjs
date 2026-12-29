// Run with node --test patches/src/test/js/aethric-upgradeplan.test.cjs
// Upgrade Planner: ranks gear upgrade paths per slot (worn item or a spare) by gain per gold.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, plain } = require('./aethric-quest-harness.cjs');

const MAGE = 29;
const mat = (id, amount) => ({ amount, material: { id, name: id } });
const tiamat = (over = {}) => Object.assign({
    uuid: 't1', name: 'Tiamat Staff', archetype_name: 'Kostur Tiamata', place: 'weapon', type: 'weapon', level: 1, tier: 7, quality_id: 'ornate',
    magic_bonus: 325, upgradable: true, useable_by: [MAGE], upgrade_stats: { magic_bonus: 84 }, upgrade_cost_gold: 813750,
    upgrade_cost_orns: 20, upgrade_cost_time: 60, upgrade_materials: [mat('rd', 3)]
}, over);
const robe = (over = {}) => Object.assign({
    uuid: 'r8', name: 'Legendary Robe', archetype_name: 'Szata Wysokich Fomorian', place: 'torso', type: 'armor', level: 8, tier: 7, quality_id: 'legendary',
    magic_defense_bonus: 405, defense_bonus: 103, upgradable: true, useable_by: [MAGE], upgrade_stats: { magic_defense_bonus: 22, defense_bonus: 5 },
    upgrade_cost_gold: 235000, upgrade_cost_orns: 80, upgrade_cost_time: 2880, upgrade_materials: [mat('silver', 24), mat('bone', 24)]
}, over);

function qm() {
    const g = questGame();
    return { g, q: g.window.__qm };
}

test('path: exact next step, then half the first gain; gold base x level; materials 3 x level; whetstones on weapons', () => {
    const { q } = qm();
    const p = plain(q.upgradePath(tiamat(), 4));
    assert.deepEqual(p.map(s => [s.from, s.to]), [[1, 2], [2, 3], [3, 4]]);
    assert.deepEqual(p.map(s => s.gain.magic), [84, 42, 42]);
    assert.deepEqual(p.map(s => s.gold), [813750, 1627500, 2441250]);
    assert.deepEqual(p.map(s => s.mats.rd), [3, 6, 9]);
    assert.deepEqual(p.map(s => s.whetstone), ['upgrade_weapon_2', 'upgrade_weapon_3', null]);
    assert.deepEqual(p.map(s => s.exact), [true, false, false]);
    assert.equal(p[0].minutes, 60);
    assert.equal(p[1].minutes, null);
    assert.equal(p[1].orns, null);
});

test('path from +2 or more repeats the exact gain; stops at +10; armor gets no whetstone', () => {
    const { q } = qm();
    const p = plain(q.upgradePath(robe(), 12));
    assert.deepEqual(p.map(s => [s.from, s.to]), [[8, 9], [9, 10]]);
    assert.deepEqual(p.map(s => s.gain.magic_defense), [22, 22]);
    assert.deepEqual(p.map(s => s.gain.defense), [5, 5]);
    assert.deepEqual(p.map(s => s.gold), [235000, 264375]);
    assert.deepEqual(p.map(s => s.mats.silver), [24, 27]);
    assert.deepEqual(p.map(s => s.whetstone), [null, null]);
    assert.deepEqual(plain(q.upgradePath(robe({ level: 10 }), 10)), []);
});

test('running upgrade counts as its target, no step', () => {
    const { q } = qm();
    assert.deepEqual(plain(q.upgradePath(robe(), 9, { fromLevel: 9 })), []);
    const p = plain(q.upgradePath(robe(), 10, { fromLevel: 9 }));
    assert.equal(p.length, 1);
    assert.deepEqual([p[0].from, p[0].to, p[0].gold, p[0].exact], [9, 10, 264375, false]);
});

test('candidates: usable by job id, unlocked, upgradable, by slot', () => {
    const { q } = qm();
    const worn = robe();
    const inv = [worn, robe({ uuid: 'o1', level: 1, quality_id: 'ornate' }), robe({ uuid: 'war', useable_by: [] }),
        robe({ uuid: 'lk', locked: true }), robe({ uuid: 'no', upgradable: false }), tiamat(), { uuid: 'acc', place: 'acc', type: 'armor', upgradable: false, useable_by: [MAGE] }];
    const c = plain(q.upgradeCandidates(inv, { torso: worn }, { job_id: MAGE }));
    assert.deepEqual(Object.keys(c).sort(), ['head', 'legs', 'torso', 'ward', 'weapon']);
    assert.equal(c.torso.worn.uuid, 'r8');
    assert.deepEqual(c.torso.spares.map(i => i.uuid), ['o1']);
    assert.deepEqual(c.weapon.spares.map(i => i.uuid), ['t1']);
    assert.equal(c.weapon.worn, null);
});

// ---- Region stats ---------------------------------------------------------------------------
const REGIONS = [
    { uuid: 'mines', tier: 7, bounds: [{ left: 0, right: 100, top: 0, bottom: 100 }] },
    { uuid: 'lakes', tier: 8, bounds: [{ left: 200, right: 300, top: 0, bottom: 100 }] }
];
const fight = (x, outcome, ms, exp, ts = 1) => ({ ts, type: 'world:monster', x, y: 50, outcome, ms, exp, foes: [{ name: 'Orc', level: 160 }] });

test('region stats: win rate, seconds, xp per region tier', () => {
    const { q } = qm();
    const rows = [];
    for (let i = 0; i < 30; i++) rows.push(fight(50, 'won', 2000, 80000));
    for (let i = 0; i < 10; i++) rows.push(fight(50, 'lost', 4000, 0));
    for (let i = 0; i < 5; i++) rows.push(fight(250, 'won', 3000, 120000));
    rows.push(fight(50, 'raid', 9000, 0), fight(500, 'won', 1000, 5));
    const s = plain(q.regionStats(rows, REGIONS, 7));
    assert.deepEqual([s.now.fights, s.now.p, s.now.seconds, s.now.xp, s.now.estimated], [40, 0.75, 2.5, 80000, false]);
    assert.deepEqual([s.next.fights, s.next.p, s.next.seconds, s.next.xp, s.next.estimated], [5, 0.5, 3, 120000, true]);
});

test('no rows: estimated stats', () => {
    const { q } = qm();
    const s = plain(q.regionStats([], REGIONS, 7));
    assert.deepEqual([s.now.p, s.now.seconds, s.now.xp, s.now.estimated], [0.98, 2, 80000, true]);
    assert.deepEqual([s.next.p, s.next.seconds, s.next.xp, s.next.estimated], [0.5, 2, 80000, true]);
});

test('top tier: next is null', () => {
    const { q } = qm();
    assert.equal(plain(q.regionStats([], REGIONS, 8)).next, null);
});

test('battle log recent: newest first, only the last N days', async () => {
    const day = 86400000, now = 100 * day;
    const g = questGame({ gigaBattleLogLite: JSON.stringify([{ ts: now - 9 * day, outcome: 'won' }, { ts: now - 2 * day, outcome: 'lost' }, { ts: now - day, outcome: 'won' }]) });
    g.clock.now = now;
    const rows = plain(await g.window.__qm.battleLogRecent(7));
    assert.deepEqual(rows.map(r => r.ts), [now - day, now - 2 * day]);
});

// ---- Value of a gear change ---------------------------------------------------------------
const MAGE_STATS = { magic: 1090, attack: 297, defense: 414, magic_defense: 1557, hp: 2827, ward: 2768 };

test('gear test anchor: +49 weapon magic on 1,090 magic gives about +2.9% at p 0.98', () => {
    const { q } = qm();
    const g = q.gearGain(MAGE_STATS, Object.assign({}, MAGE_STATS, { magic: 1139 }), { p: 0.98, seconds: 2.1, xp: 83000 });
    assert.ok(g > 0.025 && g < 0.035, g);
});

test('resistance matters more where fights are lost', () => {
    const { q } = qm();
    const more = Object.assign({}, MAGE_STATS, { magic_defense: 1693 });
    const easy = q.gearGain(MAGE_STATS, more, { p: 0.98, seconds: 2.1, xp: 83000 });
    const hard = q.gearGain(MAGE_STATS, more, { p: 0.5, seconds: 2.1, xp: 83000 });
    assert.ok(easy > 0 && hard > 5 * easy, easy + ' ' + hard);
    assert.equal(q.gearGain(MAGE_STATS, MAGE_STATS, { p: 0.9, seconds: 2, xp: 1 }), 0);
    assert.equal(q.gearGain(MAGE_STATS, more, null), 0);
});

test('two-handed weapon loses the off-hand; ward bonus is a percentage of max HP', () => {
    const { q } = qm();
    const worn = { uuid: 'w', magic_bonus: 444, attack_bonus: 75 };
    const shield = { uuid: 's', ward_bonus: 39, magic_defense_bonus: 0 };
    const big = { uuid: 'b', magic_bonus: 600, is_double_handed: true };
    const s = plain(q.heroStatsWith(MAGE_STATS, worn, big, 'weapon', { weapon: worn, ward: shield }));
    assert.equal(s.magic, 1090 - 444 + 600);
    assert.equal(s.attack, 297 - 75);
    assert.equal(s.ward, Math.round(2768 - 0.39 * 2827));
    const one = plain(q.heroStatsWith(MAGE_STATS, shield, { uuid: 'a', ward_bonus: 43, magic_defense_bonus: 136 }, 'ward', { weapon: worn, ward: shield }));
    assert.equal(one.magic_defense, 1557 + 136);
    assert.equal(one.ward, Math.round(2768 + 0.04 * 2827));
});

test('blend: 0.4 at 169 for tier 8 at 175, 0.9 at 174, 0 at 164, 0.5 when unknown', () => {
    const { q } = qm();
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    assert.ok(near(q.blendWeight(169, 7), 0.4));
    assert.ok(near(q.blendWeight(174, 7), 0.9));
    assert.equal(q.blendWeight(164, 7), 0);
    assert.equal(q.blendWeight(175, 7), 1);
    assert.equal(q.blendWeight(180, 8), 0.5);
});
