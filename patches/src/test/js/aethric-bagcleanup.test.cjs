// Run with node --test patches/src/test/js/aethric-bagcleanup.test.cjs
// Bag Cleanup: the game warns "Overencumbered" above 4,000 bag entries (each distinct item or
// stack is one entry; the player's mage had 6,188, mostly unstacked superior/famed/legendary
// spares of tiers 7-8). Keep the bag under a target by bulk-dismantling the least useful spares
// with the bag screen's own request, and keep the game's auto-dismantle of drops in step.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, plain } = require('./aethric-quest-harness.cjs');

let n = 0;
const gear = (over) => Object.assign({ uuid: 'g' + (++n), type: 'armor', place: 'torso', tier: 8, level: 1, quality_id: 'superior', count: 1, defense_bonus: 100, magic_defense_bonus: 100 }, over);

function bag() {
    n = 0;
    const worn = gear({ uuid: 'worn', quality_id: 'ornate', defense_bonus: 500, magic_defense_bonus: 500 });
    return {
        worn,
        items: [
            worn,
            gear({ uuid: 't5', tier: 5, quality_id: 'legendary' }),
            gear({ uuid: 't7broken', tier: 7, quality_id: 'broken' }),
            gear({ uuid: 't8poor', tier: 8, quality_id: 'poor' }),
            gear({ uuid: 't7sup', tier: 7, quality_id: 'superior' }),
            gear({ uuid: 't8sup', tier: 8, quality_id: 'superior' }),
            gear({ uuid: 't8leg', tier: 8, quality_id: 'legendary' }),
            gear({ uuid: 'orn', tier: 7, quality_id: 'ornate', defense_bonus: 10 }),
            gear({ uuid: 'up', tier: 7, quality_id: 'superior', level: 3 }),
            gear({ uuid: 'lock', tier: 6, quality_id: 'superior', locked: true }),
            gear({ uuid: 't9', tier: 9, quality_id: 'superior' }),
            gear({ uuid: 'stack', tier: 7, quality_id: 'standard', count: 120 }),
            { uuid: 'mat', type: 'material', id: 'wood', count: 500 }
        ]
    };
}

test('cleanup picks the least useful spares first: low tier, then broken and poor, then the weakest qualities', () => {
    const { window } = questGame();
    const { items, worn } = bag();
    const picks = plain(window.__qm.chooseCleanup(items, { torso: worn }, 8, { count: 5, keepPerSlot: 0 })).map(p => p.uuid);
    assert.deepEqual(picks, ['t5', 't7broken', 't8poor', 'stack', 't7sup']);
});

test('cleanup never takes worn, locked, ornate, upgraded, higher-tier or plan items, or non-gear', () => {
    const { window } = questGame({ gigaPlanProtected: JSON.stringify({ t8leg: true }) });
    const { items, worn } = bag();
    const picks = plain(window.__qm.chooseCleanup(items, { torso: worn }, 8, { count: 100, keepPerSlot: 0 })).map(p => p.uuid);
    for (const keep of ['worn', 'lock', 'orn', 'up', 't9', 't8leg', 'mat']) assert.ok(!picks.includes(keep), keep);
});

test('cleanup keeps the best spares per slot of the hero tier and the tier below', () => {
    const { window } = questGame();
    const { items, worn } = bag();
    const picks = plain(window.__qm.chooseCleanup(items, { torso: worn }, 8, { count: 100, keepPerSlot: 2 })).map(p => p.uuid);
    assert.ok(!picks.includes('t8leg') && !picks.includes('t8sup'), 'the two best torso spares stay: ' + picks);
    assert.ok(picks.includes('t7sup') && picks.includes('t5'));
});

function cleanupGame(entries, over = {}) {
    const g = questGame();
    const { window, responses } = g;
    window.autoQuest = false;
    window.SERVER_URI = 'https://srv';
    window.bagCleanup = true;
    window.bagCleanupTarget = 3500;
    Object.assign(window.currentUser, { tier: 8, settings: over.settings || { auto_dismantle_tier: true, auto_dismantle_tier__1: true, auto_dismantle_tier__2: true, auto_dismantle_tier__3: true, auto_dismantle: false } });
    let inv = [];
    for (let i = 0; i < entries; i++) inv.push({ uuid: 'e' + i, type: 'armor', place: ['head', 'torso', 'legs'][i % 3], tier: 7, level: 1, quality_id: 'superior', count: 1 });
    responses['GET https://srv/api/inventory/'] = () => ({ success: true, result: inv });
    responses['POST https://srv/api/item/ dismantle'] = p => {
        const gone = new Set(JSON.parse(p.data).map(x => x.uuid));
        inv = inv.filter(i => !gone.has(i.uuid));
        return { success: true, result: [{ name: 'Mithril' }] };
    };
    responses['POST https://srv/api/player/ setting'] = () => ({ success: true });
    g.dismantled = () => g.calls.filter(c => c[0] === 'post' && c[2] && c[2].action === 'dismantle').reduce((a, c) => a + JSON.parse(c[2].data).length, 0);
    g.settingsSent = () => g.calls.filter(c => c[0] === 'post' && c[2] && c[2].action === 'setting').map(c => [c[2].key, c[2].value]);
    g.entries = () => inv.length;
    g.tick = async (k, step = 5000) => { for (let i = 0; i < k; i++) { g.clock.now += step; window.__qm.performBagCleanup(g.clock.now); for (let f = 0; f < 6; f++) await g.flush(); } };
    return g;
}

test('over the target, the bag is dismantled in batches of 50 down to below the target, then it stops', async () => {
    const g = cleanupGame(3800);
    await g.tick(20);
    assert.ok(g.entries() <= 3500 - 100 && g.entries() >= 3500 - 300, 'entries ' + g.entries());
    const done = g.dismantled();
    assert.ok(g.calls.filter(c => c[2] && c[2].action === 'dismantle').every(c => JSON.parse(c[2].data).length <= 50));
    await g.tick(100);
    assert.equal(g.dismantled(), done, 'under the target: nothing more');
});

test('under the target nothing is dismantled; a dismantle is logged with what it gave', async () => {
    const g = cleanupGame(3000);
    await g.tick(10);
    assert.equal(g.dismantled(), 0);
    const g2 = cleanupGame(3600);
    await g2.tick(10);
    const rows = plain(await g2.window.__qm.battleLogAll()).filter(r => r.type === 'dismantle' && r.via === 'bag-cleanup');
    assert.ok(rows.length >= 1 && rows[0].items > 0);
});

test('no cleanup during a fight, or with Bag Cleanup off', async () => {
    const g = cleanupGame(5000);
    g.window.inBattle = true;
    await g.tick(10);
    assert.equal(g.dismantled(), 0);
    const off = cleanupGame(5000);
    off.window.bagCleanup = false;
    await off.tick(10);
    assert.equal(off.dismantled(), 0);
});

test("the game's auto-dismantle of drops is set to broken and poor, and tiers up to two below the hero", async () => {
    const g = cleanupGame(100);
    await g.tick(3);
    assert.deepEqual(g.settingsSent().sort(), [['auto_dismantle', true], ['auto_dismantle__1', true], ['auto_dismantle__2', true],
        ['auto_dismantle_tier__4', true], ['auto_dismantle_tier__5', true], ['auto_dismantle_tier__6', true]].sort());
    await g.tick(20);
    assert.equal(g.settingsSent().length, 6, 'once');
});

test('Bag Cleanup settings: off by default, saved with the profile, on the Automation tab', () => {
    const storage = {};
    const g = questGame(storage);
    assert.equal(g.window.bagCleanup, false);
    assert.equal(g.window.bagCleanupTarget, 3500);
    Object.assign(g.window, { bagCleanup: true, bagCleanupTarget: 3000 });
    g.window.saveProfile();
    const w = questGame(storage).window;
    assert.deepEqual([w.bagCleanup, w.bagCleanupTarget], [true, 3000]);
    const all = [];
    const walk = x => { if (!x) return; if (typeof x.textContent === 'string' && x.textContent) all.push(x.textContent); (x.children || []).forEach(walk); };
    walk(g.window.__qm.buildAutomationTab());
    assert.ok(all.includes('Bag Cleanup'));
});

test('Bag Cleanup starts with the other loops when it is on in the saved profile', () => {
    const { readFileSync } = require('node:fs');
    const src = readFileSync(require('node:path').join(__dirname, '../../main/resources/aethric/giga-quickhacks.js'), 'utf8');
    const body = src.split('function syncAllLoops()')[1].split('\n    }\n')[0];
    assert.match(body, /syncBagCleanup\(\);/);
});
