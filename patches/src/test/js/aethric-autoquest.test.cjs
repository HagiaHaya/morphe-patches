// Run with node --test patches/src/test/js/aethric-autoquest.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const read = file => readFileSync(join(__dirname, '../../main/resources/aethric', file), 'utf8');
const quick = read('giga-quickhacks.js');
const itemSource = read('bundles/itemids-BSym0T5E.js');
const avalonSource = read('bundles/avalon-C4zSlzPr.js');
const commonSource = read('bundles/common-BNp8PKS7.js');
const itemGlobals = itemSource.split('//GIGA: END OF GLOBALS')[0];
const globals = read('../../kotlin/app/hagiahaya/patches/aethric/GigaAethricPatch.kt')
    .split('GIGA_GLOBALS_JS = """')[1].split('"""')[0];
const plain = value => JSON.parse(JSON.stringify(value));

function element() {
    const el = {
        children: [], style: {}, textContent: '', className: '', id: '',
        classList: {
            add() {}, remove() {},
            toggle() {}, contains() { return false; }
        },
        appendChild(child) { this.children.push(child); return child; },
        replaceChildren() { this.children = []; },
        addEventListener(event, fn) { this[event] = fn; },
        getAttribute(name) { return this[name]; },
        setAttribute(name, value) { this[name] = value; },
        getClientRects() { return [1]; }
    };
    return el;
}

// Run the shipped settings and Quick Hacks script with a fake clock and DOM.
function game(storage = {}) {
    const toast = element();
    const bar = element();
    const timers = [];
    let nextTimer = 1;
    const document = {
        readyState: 'loading',
        head: element(),
        body: element(),
        addEventListener() {},
        createElement: element,
        createEvent: () => ({ initEvent() {} }),
        getElementsByClassName: () => [],
        getElementById: id => ({ 'giga-qh-toast': toast, 'giga-right-bar': bar, 'giga-quickhacks-style': true })[id] || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const window = {};
    const clock = { now: 10000 };
    const context = {
        window, document, console: { log() {}, warn: console.warn },
        Date: { now: () => clock.now },
        localStorage: { setItem(k, v) { storage[k] = v; }, getItem: k => storage[k] },
        setTimeout(fn, ms) { timers.push({ id: nextTimer, fn, ms, cleared: false }); return nextTimer++; },
        clearTimeout(id) { const t = timers.find(x => x.id === id); if (t) t.cleared = true; },
        clearInterval() {}, setInterval() { return 0; }
    };
    const exposed = quick.replace('if (document.readyState ===',
        'window.syncQuests = syncAutoQuests; window.automationTab = buildAutomationTab; ' +
        'window.__aq = { parseStoryObjectives: parseStoryObjectives, trackerQuestList: trackerQuestList, ' +
        'parseTrackedQuests: parseTrackedQuests, questMonitorRegions: questMonitorRegions, ' +
        'parseTrackedObjectives: parseTrackedObjectives, parseAcceptObjectives: parseAcceptObjectives, ' +
        'chooseQuestObjective: chooseQuestObjective, chooseQuestMob: chooseQuestMob, ' +
        'npcQuestsToAccept: npcQuestsToAccept }; if (document.readyState ===');
    runInNewContext(globals, context);
    runInNewContext(exposed, context);
    runInNewContext(itemGlobals, context);
    return { window, document, toast, bar, clock, timers, context, storage };
}

test('Auto Quests toggles default off and survive a profile reload', () => {
    const storage = {};
    const { window } = game(storage);
    assert.equal(window.autoQuest, false);
    assert.equal(window.autoQuestAccept, false);
    window.autoQuest = true;
    window.autoQuestAccept = true;
    window.saveProfile();
    const { window: next } = game(storage);
    assert.deepEqual([next.autoQuest, next.autoQuestAccept], [true, true]);
});

test('Automation tab has Auto Quests and Accept New Quests toggles', () => {
    const { window } = game();
    const tab = window.automationTab();
    const find = label => tab.children.find(row => row.children[0] && row.children[0].children[0] &&
        row.children[0].children[0].textContent === label);
    const autoRow = find('Auto Quests');
    const acceptRow = find('Accept New Quests');
    assert.ok(autoRow && acceptRow);
    const autoInput = autoRow.children[1].children[0];
    autoInput.checked = true;
    autoInput.change();
    const acceptInput = acceptRow.children[1].children[0];
    acceptInput.checked = true;
    acceptInput.change();
    assert.deepEqual([window.autoQuest, window.autoQuestAccept], [true, true]);
});

test('itemids quest bridge exposes stores, endpoints and response-body helpers', async () => {
    const block = itemSource.match(/window\.gigaQuestBridge = \{[\s\S]*?\n    \};/);
    assert.ok(block, 'gigaQuestBridge block');
    const Re = { questgivers: {}, hints: [], metaHints: [] };
    const plain = value => JSON.parse(JSON.stringify(value));
    const Vr = {};
    const V = (url, params) => Promise.resolve({ data: { success: true, url, params,
        result: url === 'story' ? [{ uuid: 'giver1' }] : [], hints: ['h'], hints_meta: ['m'] } });
    const x = (url, params) => Promise.resolve({ data: { success: true, url, params } });
    const context = { window: {}, Re, Vr, il: uuid => uuid, Vi: 'tracker', Ni: 'npc', ji: 'storyList',
        pi: 'story', Qi: 'map', qi: 'towns', V, x };
    runInNewContext(block[0], context);
    const bridge = context.window.gigaQuestBridge;
    assert.equal(bridge.storyStore, Re);
    assert.equal(bridge.gameContext, Vr);
    assert.deepEqual(plain(bridge.endpoints), { tracker: 'tracker', npc: 'npc', storyList: 'storyList',
        story: 'story', map: 'map', towns: 'towns' });
    const got = await bridge.get('u', { a: 1 });
    assert.equal(got.url, 'u');
    assert.equal(got.params.a, 1);
    const posted = await bridge.post('p', { action: 'sync' });
    assert.equal(posted.url, 'p');
    assert.equal(posted.params.action, 'sync');
    const story = await bridge.refreshStory();
    assert.equal(story.success, true);
    assert.equal(Re.questgivers.giver1.uuid, 'giver1');
    assert.deepEqual(plain(Re.hints), ['h']);
    assert.deepEqual(plain(Re.metaHints), ['m']);
});

test('map bridge lists live quest mobs, enters towns and resolves region centers', () => {
    const bridge = avalonSource.match(/    const gigaNode = id =>[\s\S]*?window\.gigaSceneApi = \{[\s\S]*?\n            \};/)[0];
    const plain = value => JSON.parse(JSON.stringify(value));
    const calls = [];
    const gigaSelf = {
        populations: {
            monsters: { nodes: {
                m1: { entity: { battlespec: 'monster', type_id: 'rat', is_quest: true, location: [5, 7], name: 'Rat' }, needsQuestKill: () => true },
                m2: { removed: true, entity: { battlespec: 'monster' } },
                m3: { entity: { location: [1, 1] } }
            } },
            bosses: { nodes: {
                b1: { entity: { battlespec: 'boss', type_id: 'ogre', location: [2, 3], name: 'Ogre' }, needsQuestKill: () => false, location: { x: 9, y: 9 } }
            } }
        },
        forceLocation: loc => calls.push(['force', plain(loc)]),
        enterTown: () => calls.push(['town']),
        nearestTown: null
    };
    const T = {
        loton: { type: 'town', worldmap_tile: { x: 194, y: 260 } },
        reg: { type: 'region', bounds: [{ left: 10, right: 20, top: 30, bottom: 40 }] }
    };
    const context = { window: {}, gigaSelf, T, W: { metaHints: [] }, xi: () => true, Ks: () => {}, j: {}, se: () => 0 };
    runInNewContext(bridge, context);
    const api = context.window.gigaSceneApi;
    assert.deepEqual(plain(api.mobs()), [
        { id: 'm1', x: 7, y: 5, type_id: 'rat', is_quest: true, needsQuest: true, name: 'Rat' },
        { id: 'b1', x: 3, y: 2, type_id: 'ogre', is_quest: false, needsQuest: false, name: 'Ogre' }
    ]);
    assert.equal(api.enterTown('loton'), true);
    assert.deepEqual(calls, [['force', { x: 194, y: 260 }], ['town']]);
    assert.equal(gigaSelf.nearestTown, T.loton);
    assert.equal(api.enterTown('reg'), false);
    assert.equal(api.enterTown('nope'), false);
    assert.deepEqual(plain(api.regionCenter('reg')), { x: 15, y: 35 });
    assert.equal(api.regionCenter('nope'), null);
});

test('town scene is exposed for Auto Quests and battle results dismiss when Auto Quests is on', () => {
    assert.match(avalonSource, /mounted\(\) \{\s*\n\s*window\.gigaTown = this;/);
    assert.match(avalonSource, /if \(window\.gigaTown === this\) window\.gigaTown = null;/);
    assert.ok(commonSource.includes('window.autoContinue || (window.autoFisher && !window.gigaSceneApi) || window.autoQuest'));
});

test('story objectives parse monsters and meet_npc and skip unsupported hints', () => {
    const { window } = game();
    const q = window.__aq;
    const hints = [
        { req_key: 'items', req_meta_hint: { cls_key: 'items', amount: { num_acquired: 0, num_required: 2 } } },
        { req_key: 'monsters', hint_text: 'Slay rats', req_meta_hint: { cls_key: 'monsters', amount: { thing: 'rat', num_acquired: 2, num_required: 5, monster_name: 'Rat' }, monster_regions: [['reg1', [10, 20]], ['reg2'], [123]] } },
        { req_key: 'monsters', req_meta_hint: { cls_key: 'monsters', amount: { thing: 'rat', num_acquired: 5, num_required: 5 }, monster_regions: [['reg1', [10, 20]]] } },
        { req_key: 'meet_npc', hint_text: 'Find Bob', town_hint: { town_id: 'loton' }, questgiver_hint: { questgiver_uuid: 'bob' } },
        { req_key: 'meet_npc', town_hint: { town_id: 'loton' } }
    ];
    const out = q.parseStoryObjectives(hints);
    assert.deepEqual(plain(out.map(o => [o.kind, o.key, o.typeId || o.town, o.giver || o.remaining])), [
        ['kill', 'story:kill:rat', 'rat', 3], ['talk', 'story:talk:bob', 'loton', 'bob']
    ]);
    assert.deepEqual(plain(out[0].locations), [{ x: 10, y: 20 }, { region: 'reg2' }]);
    assert.deepEqual(plain(q.parseStoryObjectives(null)), []);
});

test('tracked quests normalise sync groups with a tracked_quest fallback', () => {
    const { window } = game();
    const q = window.__aq;
    const sync = { result: { quests: [
        { heading: 'Daily', quests: [
            { type: 'achievement', quest: { uuid: 'skip' } },
            { type: 'quest', quest: { uuid: 'q1', type_id: 'daily', name: 'Hunt', tasks: [
                { key: 'monsters', subject_id: 'goblin', progress: [2, 5] },
                { key: 'monsterslayer', progress: [1, 3] },
                { key: 'items', progress: [0, 1] }
            ] } },
            { type: 'quest', quest: { uuid: 'q2', type_id: 'guild', name: 'Done', can_complete: false, tasks: [{ key: 'monsters', subject_id: 'x', progress: [2, 2] }] } }
        ] }
    ] } };
    const tracked = q.parseTrackedQuests(sync, { uuid: 't1', type_id: 'story', name: 'Story', tasks: [{ key: 'monsters', subject_id: 'wolf', progress: [0, 2] }] });
    assert.deepEqual(plain(tracked.map(x => x.uuid)), ['q1', 'q2', 't1']);
    assert.deepEqual(plain(tracked[0].tasks), [
        { key: 'monsters', subjectId: 'goblin', done: 2, total: 5 },
        { key: 'monsterslayer', subjectId: null, done: 1, total: 3 },
        { key: 'items', subjectId: null, done: 0, total: 1 }
    ]);
    assert.equal(tracked[1].canComplete, false);
    assert.equal(tracked[1].allComplete, true);
    assert.equal(tracked[2].allComplete, false);
    assert.deepEqual(plain(tracked[2].tasks[0]), { key: 'monsters', subjectId: 'wolf', done: 0, total: 2 });
    const missing = q.parseTrackedQuests({}, { uuid: 'q1', tasks: null });
    assert.equal(missing.length, 1);
    assert.deepEqual(plain(missing[0].tasks), []);
    assert.equal(missing[0].allComplete, false);
    assert.equal(missing[0].canComplete, true);
});

test('tracked objectives put completions first and map monster tasks to regions', () => {
    const { window } = game();
    const q = window.__aq;
    const mapData = { result: { quest_targets: [{ regions: ['r1', 'r2'] }, { regions: ['r2'] }, {}] } };
    assert.deepEqual(plain(q.questMonitorRegions(mapData)), ['r1', 'r2']);
    assert.deepEqual(plain(q.questMonitorRegions({})), []);
    const quests = [
        { uuid: 'q1', name: 'Hunt', canComplete: true, allComplete: false, typeId: 'daily', tasks: [
            { key: 'monsters', subjectId: 'goblin', done: 2, total: 5 },
            { key: 'monsterslayer', done: 1, total: 3 },
            { key: 'items', done: 0, total: 1 }
        ] },
        { uuid: 'q2', name: 'Done', canComplete: true, allComplete: true, typeId: 'guild', tasks: [] }
    ];
    const out = q.parseTrackedObjectives(quests, mapData);
    assert.deepEqual(plain(out.map(o => [o.kind, o.key, o.typeId, o.remaining])), [
        ['complete', 'complete:q2', 'guild', null],
        ['kill', 'tracked:kill:q1:goblin:0', 'goblin', 3],
        ['kill', 'tracked:kill:q1:*:1', null, 2]
    ]);
    assert.deepEqual(plain(out[1].locations), [{ region: 'r1' }, { region: 'r2' }]);
});

test('accept objectives, objective priority and mob choice follow the design', () => {
    const { window } = game();
    const q = window.__aq;
    const givers = {
        g1: { uuid: 'g1', name: 'New', has_new_quests: true, questgiver_ref_id: 'loton' },
        g2: { uuid: 'g2', name: 'Old', has_new_quests: false, questgiver_ref_id: 'loton' },
        g3: { uuid: 'g3', name: 'Home', has_new_quests: true, questgiver_ref_id: null }
    };
    assert.deepEqual(plain(q.parseAcceptObjectives(givers, () => false).map(o => [o.key, o.town, o.giver])),
        [['accept:g1', 'loton', 'g1']]);
    assert.deepEqual(plain(q.parseAcceptObjectives(givers, k => k === 'accept:g1')), []);

    const storyKill = { kind: 'kill', source: 'story', key: 'story:kill:rat', typeId: 'rat', remaining: 1, locations: [] };
    const trackedKill = { kind: 'kill', source: 'tracked', key: 'tracked:kill:q1:x:0', typeId: 'x', remaining: 1, locations: [] };
    const base = { metaHints: [], trackedQuests: [], mapData: { result: { quest_targets: [] } }, questgivers: givers, autoQuestAccept: false, acceptTried: () => false };
    assert.equal(q.chooseQuestObjective(base), null);
    assert.equal(q.chooseQuestObjective({ ...base, metaHints: [{ req_key: 'monsters', req_meta_hint: { amount: { thing: 'rat', num_acquired: 0, num_required: 1 }, monster_regions: [] } }], trackedQuests: [{ uuid: 'q1', name: 'Q', canComplete: true, allComplete: false, typeId: 'd', tasks: [{ key: 'monsters', subjectId: 'x', done: 0, total: 1 }] }] }).key,
        storyKill.key);
    const acceptPick = q.chooseQuestObjective({ ...base, autoQuestAccept: true });
    assert.equal(acceptPick.key, 'accept:g1');
    assert.equal(q.chooseQuestObjective({ ...base, trackedQuests: [{ uuid: 'q1', name: 'Q', canComplete: true, allComplete: false, typeId: 'd', tasks: [{ key: 'monsters', subjectId: 'x', done: 0, total: 1 }] }] }).key, 'tracked:kill:q1:x:0');
    assert.equal(trackedKill.key, 'tracked:kill:q1:x:0');

    const mobs = [
        { id: 'plain', x: 1, y: 0, type_id: 'rat', needsQuest: false, is_quest: false },
        { id: 'quest', x: 9, y: 0, type_id: 'rat', needsQuest: true, is_quest: true },
        { id: 'other', x: 0, y: 0, type_id: 'bat', needsQuest: true, is_quest: true }
    ];
    assert.equal(q.chooseQuestMob(mobs, 'rat', { x: 0, y: 0 }).id, 'quest');
    assert.equal(q.chooseQuestMob(mobs, null, { x: 0, y: 0 }).id, 'other');
    assert.equal(q.chooseQuestMob(mobs.filter(m => !m.needsQuest), 'rat', { x: 0, y: 0 }).id, 'plain');
    assert.equal(q.chooseQuestMob([], 'rat', { x: 0, y: 0 }), null);

    assert.deepEqual(plain(q.npcQuestsToAccept([
        { uuid: 'q1', can_take: true, tier: 2 },
        { uuid: 'q2', can_take: false, tier: 2 },
        { uuid: 'q3', can_take: true, tier: 20 },
        { uuid: 'q4', can_take: true, tier: 2, completed: true }
    ], 10).map(x => x.uuid)), ['q1']);
    assert.deepEqual(plain(q.npcQuestsToAccept(null, 10)), []);
});
