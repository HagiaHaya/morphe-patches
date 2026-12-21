// Run with node --test patches/src/test/js/aethric-autoquest.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const read = file => readFileSync(join(__dirname, '../../main/resources/aethric', file), 'utf8');
const quick = read('giga-quickhacks.js');
const itemSource = read('bundles/itemids-BSym0T5E.js');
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
