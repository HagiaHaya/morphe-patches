// Run with node --test patches/src/test/js/aethric-questmodes.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./aethric-quest-harness.cjs');
const { plain, questGame, fakeTown, trackerSync } = h;

function mapBridge(water) {
    const block = h.avalonSource.match(/    const gigaNode = id =>[\s\S]*?window\.gigaSceneApi = \{[\s\S]*?\n            \};/)[0];
    const calls = [];
    const gigaSelf = {
        user: { tier: 3 },
        populations: {
            monsters: { nodes: {} }, bosses: { nodes: {} },
            npcs: { nodes: {
                n1: { entity: { uuid: 'n1', name: 'Hermit', has_new_quests: true, location: [12, 11] } },
                n2: { entity: { uuid: 'n2', name: 'Quiet', location: [1, 1] } },
                n3: { removed: true, entity: { uuid: 'n3', has_new_quests: true, location: [2, 2] } }
            } }
        },
        forceLocation: loc => calls.push(['force', plain(loc)]),
        pathfind: opts => { calls.push(['path', plain(opts.destination)]); return true; },
        populate: cb => { calls.push(['populate']); cb && cb(); },
        enterTown: () => calls.push(['town']),
        player: { path: [] }
    };
    const T = {
        loton: { type: 'town', name: 'Loton', tier: 1, worldmap_tile: { x: 194, y: 260 } },
        far: { type: 'town', name: 'Far', tier: 9, worldmap_tile: { x: 400, y: 400 } },
        reg: { type: 'region', name: 'Reg', bounds: [] }
    };
    const j = { location: { x: 190, y: 258 } };
    const context = { window: {}, gigaSelf, T, W: { metaHints: [] }, xi: () => true, Ks: () => {}, j, vh: 10,
        se: (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2),
        pt: loc => water.has(loc.x + ':' + loc.y), si: () => false };
    h.runInNewContext(block, context);
    return { api: context.window.gigaSceneApi, calls, j, gigaSelf, T };
}

test('map bridge moves teleport and walk targets off water and refuses all-water spots', () => {
    const water = new Set(['10:10', '11:10', '9:10', '10:11', '10:9']);
    const { api, calls } = mapBridge(water);
    assert.equal(api.walkable({ x: 10, y: 10 }), false);
    assert.equal(api.walkable({ x: 12, y: 10 }), true);
    assert.equal(api.walkable({ x: -1, y: 4 }), false);
    const snapped = plain(api.nearestWalkable({ x: 10, y: 10 }));
    assert.equal(Math.abs(snapped.x - 10) + Math.abs(snapped.y - 10), 2, JSON.stringify(snapped));
    assert.equal(api.teleportTo({ x: 10, y: 10 }), true);
    assert.equal(api.walkTo({ x: 10, y: 10 }), true);
    assert.deepEqual(calls.map(c => c[0]), ['force', 'path']);
    assert.ok(!water.has(calls[0][1].x + ':' + calls[0][1].y));
    assert.ok(!water.has(calls[1][1].x + ':' + calls[1][1].y));
    // A spot of open sea: nothing within reach, so no teleport at all.
    const sea = new Set();
    for (let x = 0; x < 60; x++) for (let y = 0; y < 60; y++) sea.add(x + ':' + y);
    const open = mapBridge(sea);
    assert.equal(open.api.nearestWalkable({ x: 30, y: 30 }), null);
    assert.equal(open.api.teleportTo({ x: 30, y: 30 }), false);
    assert.equal(open.api.walkTo({ x: 30, y: 30 }), false);
    assert.deepEqual(open.calls, []);
});

test('map bridge lists towns and quest NPCs, refreshes with a callback and enters towns on foot', () => {
    const { api, calls, j, gigaSelf, T } = mapBridge(new Set());
    assert.deepEqual(plain(api.towns()), [
        { uuid: 'loton', name: 'Loton', tier: 1, x: 194, y: 260 },
        { uuid: 'far', name: 'Far', tier: 9, x: 400, y: 400 }
    ]);
    assert.deepEqual(plain(api.townTile('loton')), { x: 194, y: 260 });
    assert.equal(api.townTile('reg'), null);
    assert.deepEqual(plain(api.npcs()), [
        { id: 'n1', uuid: 'n1', name: 'Hermit', x: 11, y: 12, hasNew: true, hasActive: false },
        { id: 'n2', uuid: 'n2', name: 'Quiet', x: 1, y: 1, hasNew: false, hasActive: false }
    ]);
    let done = 0;
    api.refresh(() => done++);
    assert.equal(done, 1);
    calls.length = 0;
    j.location = { x: 150, y: 150 };
    assert.equal(api.enterTown('loton', true), false, 'too far to walk in');
    assert.deepEqual(calls, []);
    j.location = { x: 190, y: 258 };
    assert.equal(api.enterTown('loton', true), true);
    assert.deepEqual(calls, [['town']], 'no teleport when walking in');
    assert.equal(gigaSelf.nearestTown, T.loton);
    calls.length = 0;
    assert.equal(api.enterTown('loton'), true);
    assert.deepEqual(calls, [['force', { x: 194, y: 260 }], ['town']]);
});

test('quest bridge exposes the shopkeeper endpoint', () => {
    assert.match(h.itemSource, /endpoints: \{ tracker: Vi, npc: Ni, storyList: ji, story: pi, map: Qi, towns: qi, codex: ii, shopkeeper: qt \}/);
});

const rowFinder = tab => label => tab.children.find(row => row.children[0] && row.children[0].children[0] &&
    row.children[0].children[0].textContent === label);

test('Quests tab holds the Auto Quests switches and they survive a profile reload', () => {
    const storage = {};
    const { window } = h.game(storage);
    assert.deepEqual([window.autoQuestTeleport, window.autoQuestBuy, window.autoQuestTour], [true, true, true]);
    const tab = window.__qm.buildQuestsTab();
    const find = rowFinder(tab);
    const labels = ['Auto Quests', 'Teleport', 'Accept New Quests', 'Buy Quest Items', 'Town Tour When Idle'];
    for (const label of labels) assert.ok(find(label), label);
    const flip = (label, value) => { const input = find(label).children[1].children[0]; input.checked = value; input.change(); };
    flip('Teleport', false);
    flip('Buy Quest Items', false);
    flip('Town Tour When Idle', false);
    flip('Accept New Quests', true);
    const { window: next } = h.game(storage);
    assert.deepEqual([next.autoQuestTeleport, next.autoQuestBuy, next.autoQuestTour, next.autoQuestAccept], [false, false, false, true]);
    const automation = rowFinder(window.__qm.buildAutomationTab());
    assert.equal(automation('Auto Quests'), undefined);
    assert.equal(automation('Accept New Quests'), undefined);
    assert.ok(h.quick.includes("['quests', 'Quests']"));
});

function killHint(regions, thing = 'rat') {
    return { req_key: 'monsters', hint_text: 'Slay', req_meta_hint: { cls_key: 'monsters',
        amount: { thing, num_acquired: 0, num_required: 3, monster_name: thing }, monster_regions: regions } };
}

function walkGame() {
    const s = questGame();
    s.window.autoQuestTeleport = false;
    s.api.walkInstant = false;
    s.setMobs([]);
    return s;
}

test('walk mode: a kill objective walks to its region, never teleports, then hunts there', async () => {
    const s = walkGame();
    s.store.metaHints = [killHint([['reg1', [10, 20]]])];
    s.window.questTick(); await s.flush();
    s.window.questTick();
    assert.deepEqual(s.calls.filter(c => c[0] === 'walk'), [['walk', 10, 20]]);
    s.moveHero(5, 10);
    await s.run(2);
    assert.equal(s.calls.filter(c => c[0] === 'walk').length >= 2, true, 'walks on after the path ends');
    s.moveHero(10, 19);
    await s.run(1);
    s.setMobs([{ id: 'm1', x: 12, y: 21, type_id: 'rat', needsQuest: true }]);
    await s.run(2);
    assert.deepEqual(s.calls.filter(c => c[0] === 'walk').slice(-1), [['walk', 12, 21]]);
    s.moveHero(12, 21);
    await s.run(1);
    assert.deepEqual(s.calls.filter(c => c[0] === 'engage'), [['engage', 'm1']]);
    assert.equal(s.calls.filter(c => c[0] === 'tp').length, 0);
});

test('walk mode: a quest mob seen on the way is fought before reaching the region', async () => {
    const s = walkGame();
    s.store.metaHints = [killHint([['reg1', [100, 100]]])];
    s.window.questTick(); await s.flush();
    s.window.questTick();
    s.moveHero(30, 30);
    s.setMobs([{ id: 'm1', x: 33, y: 31, type_id: 'rat', needsQuest: true }]);
    await s.run(1);
    assert.deepEqual(s.calls.filter(c => c[0] === 'walk').slice(-1), [['walk', 33, 31]]);
});

test('walk mode: a refused long path is walked in shorter hops', async () => {
    const s = walkGame();
    s.store.metaHints = [killHint([['reg1', [40, 80]]])];
    s.api.walkResult = loc => !(loc.x === 40 && loc.y === 80);
    s.window.questTick(); await s.flush();
    s.window.questTick();
    assert.deepEqual(s.calls.filter(c => c[0] === 'walk'), [['walk', 40, 80], ['walk', 20, 40]]);
});

test('walk mode: a hero that stops getting closer gives up on that location', async () => {
    const s = walkGame();
    s.store.metaHints = [killHint([['reg1', [40, 80]], ['reg2', [-30, 5]]])];
    s.window.questTick(); await s.flush();
    await s.run(14);
    assert.equal(s.calls.some(c => c[0] === 'walk' && c[1] === -30), false, 'still trying before the stall time');
    await s.run(6);
    assert.ok(s.calls.some(c => c[0] === 'walk' && c[1] === -30 && c[2] === 5), JSON.stringify(s.calls.filter(c => c[0] === 'walk')));
    assert.equal(s.calls.filter(c => c[0] === 'tp').length, 0);
});

test('walk mode: a talk objective walks to the town gate and enters on foot', async () => {
    const s = walkGame();
    s.store.metaHints = [{ req_key: 'meet_npc', town_hint: { town_id: 'loton' }, questgiver_hint: { questgiver_uuid: 'bob' } }];
    s.store.questgivers = { bob: { uuid: 'bob' } };
    s.window.questTick(); await s.flush();
    s.window.questTick();
    assert.deepEqual(s.calls.filter(c => c[0] === 'walk'), [['walk', 194, 260]]);
    assert.equal(s.calls.filter(c => c[0] === 'enterTown').length, 0);
    s.moveHero(193, 259);
    await s.run(1);
    assert.deepEqual(s.calls.filter(c => c[0] === 'enterTown'), [['enterTown', 'loton', true]]);
    fakeTown(s.window, s.calls);
    s.window.questTick();
    assert.ok(s.calls.some(c => c[0] === 'open' && c[1] === 'bob'));
});

test('walk mode: a far patrol point is walked to instead of jumped', async () => {
    const s = walkGame();
    s.store.metaHints = [killHint([['reg1', [3, 3]]])];
    s.api.regionBounds = uuid => (uuid === 'reg1' ? [{ left: 0, right: 12, top: 0, bottom: 12 }, { left: 100, right: 112, top: 0, bottom: 12 }] : []);
    s.window.questTick(); await s.flush();
    s.window.questTick();
    s.moveHero(3, 3);
    await s.run(2);
    s.moveHero(6, 6);
    await s.run(4);
    assert.ok(s.calls.some(c => c[0] === 'walk' && c[1] === 106 && c[2] === 6), JSON.stringify(s.calls.filter(c => c[0] === 'walk')));
    assert.equal(s.calls.filter(c => c[0] === 'tp').length, 0);
});

test('walk mode: after a fight on the way the walk to the region carries on', async () => {
    const s = walkGame();
    s.store.metaHints = [killHint([['reg1', [100, 100]]])];
    s.window.questTick(); await s.flush();
    s.window.questTick();
    s.moveHero(40, 40);
    s.window.inBattle = true;
    for (let i = 0; i < 20; i++) { s.clock.now += 1000; s.window.questTick(); }
    s.window.inBattle = false;
    const before = s.calls.filter(c => c[0] === 'walk').length;
    await s.run(3);
    assert.ok(s.calls.filter(c => c[0] === 'walk').length > before, 'walks again after the fight');
    assert.deepEqual(s.calls.filter(c => c[0] === 'walk').slice(-1), [['walk', 100, 100]]);
    assert.equal(s.calls.filter(c => c[0] === 'tp').length, 0);
});
