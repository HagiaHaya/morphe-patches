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
        'window.syncQuests = syncAutoQuests; window.automationTab = buildAutomationTab; if (document.readyState ===');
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
