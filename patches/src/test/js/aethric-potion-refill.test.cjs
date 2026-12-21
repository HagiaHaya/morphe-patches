// Run with node --test patches/src/test/js/aethric-potion-refill.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const read = file => readFileSync(join(__dirname, '../../main/resources/aethric', file), 'utf8');
const quick = read('giga-quickhacks.js');
const itemGlobals = read('bundles/itemids-BSym0T5E.js').split('//GIGA: END OF GLOBALS')[0];
const globals = read('../../kotlin/app/hagiahaya/patches/aethric/GigaAethricPatch.kt')
    .split('GIGA_GLOBALS_JS = """')[1].split('"""')[0];

const HOOKS = `window.gigaRefillTest = {
    key: potionIconKey, held: heldPotionCount, goals: activePotionRefillGoals,
    qty: purchaseQuantity, tick: autoRefillTick, sync: syncAutoRefill,
    battle: doStartBattle, walk: performWalk, gather: performGather,
    fish: performAutoFish, heal: performAutoHeal,
    state: function () { return refill; }
}; if (document.readyState ===`;

function element() {
    return {
        children: [], style: {}, textContent: '',
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild(el) { this.children.push(el); }, replaceChildren() { this.children = []; },
        addEventListener(event, fn) { this[event] = fn; },
        getAttribute(name) { return this[name]; }, setAttribute(name, value) { this[name] = value; }
    };
}

function game(storage = {}) {
    const toast = element();
    const document = {
        readyState: 'loading', head: element(),
        addEventListener() {}, createElement: element,
        createEvent: () => ({ initEvent() {} }), getElementsByClassName: () => [],
        getElementById: id => ({
            'giga-qh-toast': toast,
            'giga-quickhacks-style': true
        })[id] || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const window = {};
    const clock = { now: 10000 };
    const context = {
        window, document, console: { log() {}, warn: console.warn },
        Date: { now: () => clock.now },
        localStorage: { setItem(k, v) { storage[k] = v; }, getItem: k => storage[k] },
        setTimeout() {}, clearTimeout() {}
    };
    runInNewContext(globals, context);
    runInNewContext(quick.replace('if (document.readyState ===', HOOKS), context);
    runInNewContext(itemGlobals, context);
    return { window, toast, clock, context, hooks: window.gigaRefillTest };
}

test('saved profile keeps Potion Refill settings and fresh defaults are off', () => {
    const storage = {};
    const { window } = game(storage);
    assert.equal(window.autoPotionRefill, false);
    assert.equal(window.potionRefillHealth, 'off');
    assert.equal(window.potionRefillMana, 'off');
    assert.equal(window.potionRefillHealthLow, 10);
    assert.equal(window.potionRefillHealthKeep, 20);
    assert.equal(window.potionRefillManaLow, 10);
    assert.equal(window.potionRefillManaKeep, 20);
    window.autoPotionRefill = true;
    window.potionRefillHealth = 'x';
    window.potionRefillHealthLow = 30;
    window.potionRefillHealthKeep = 70;
    window.potionRefillMana = 'small';
    window.potionRefillManaLow = 15;
    window.potionRefillManaKeep = 45;
    window.saveProfile();
    const { window: next } = game(storage);
    assert.equal(next.autoPotionRefill, true);
    assert.equal(next.potionRefillHealth, 'x');
    assert.equal(next.potionRefillHealthLow, 30);
    assert.equal(next.potionRefillHealthKeep, 70);
    assert.equal(next.potionRefillMana, 'small');
    assert.equal(next.potionRefillManaLow, 15);
    assert.equal(next.potionRefillManaKeep, 45);
});

test('potion icons map to stable tier and kind keys', () => {
    const { hooks } = game();
    assert.equal(hooks.key('https://cdn/x/img/useables/x_health_potion.png?v=2'), 'x_health');
    assert.equal(hooks.key('img/useables/super_mana_potion.png'), 'super_mana');
    assert.equal(hooks.key('img/useables/small_health_potion.png'), 'small_health');
    assert.equal(hooks.key('img/useables/greater_mana_potion.png'), 'greater_mana');
    assert.equal(hooks.key('img/useables/large_health_potion.png'), 'large_health');
    assert.equal(hooks.key('img/items/gold.png'), null);
    assert.equal(hooks.key(null), null);
});

test('held potion count sums matching stacks only', () => {
    const { hooks } = game();
    const inventory = [
        { icon: 'img/useables/x_health_potion.png', count: 3 },
        { icon: 'img/useables/x_health_potion.png', count: 2 },
        { icon: 'img/useables/x_mana_potion.png', count: 9 },
        { icon: 'img/items/gold.png', count: 500 },
        { icon: 'img/useables/x_health_potion.png', count: 0 }
    ];
    assert.equal(hooks.held(inventory, 'x_health'), 5);
    assert.equal(hooks.held(inventory, 'x_mana'), 9);
    assert.equal(hooks.held(inventory, 'small_mana'), 0);
    assert.equal(hooks.held(null, 'x_health'), 0);
});

test('potion refill goals honor tiers and clamp Keep At to Refill Below', () => {
    const { window, hooks } = game();
    assert.deepEqual(JSON.parse(JSON.stringify(hooks.goals())), []);
    window.potionRefillHealth = 'x';
    window.potionRefillHealthLow = 20;
    window.potionRefillHealthKeep = 60;
    assert.deepEqual(JSON.parse(JSON.stringify(hooks.goals())), [
        { key: 'x_health', name: 'X Health Potion', low: 20, keep: 60 }
    ]);
    window.potionRefillMana = 'small';
    window.potionRefillManaLow = 15;
    window.potionRefillManaKeep = 5;
    assert.deepEqual(JSON.parse(JSON.stringify(hooks.goals())), [
        { key: 'x_health', name: 'X Health Potion', low: 20, keep: 60 },
        { key: 'small_mana', name: 'Small Mana Potion', low: 15, keep: 15 }
    ]);
    window.potionRefillHealth = 'off';
    window.potionRefillManaLow = 0;
    assert.deepEqual(JSON.parse(JSON.stringify(hooks.goals())), []);
});

test('purchase quantity clamps to need, stock and gold', () => {
    const { hooks } = game();
    assert.equal(hooks.qty(30, { quantity: 10, price: 5 }, 100), 10);
    assert.equal(hooks.qty(3, { quantity: 10, price: 5 }, 14), 2);
    assert.equal(hooks.qty(5, null, 100), 0);
    assert.equal(hooks.qty(5, { quantity: 0, price: 5 }, 100), 0);
    assert.equal(hooks.qty(5, { quantity: 5, price: 0 }, 100), 0);
    assert.equal(hooks.qty(7, { quantity: 50, price: 10 }, 40), 4);
    assert.equal(hooks.qty(4, { price: 10 }, 40), 4);
});
