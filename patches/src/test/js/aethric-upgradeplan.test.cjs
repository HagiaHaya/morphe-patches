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
