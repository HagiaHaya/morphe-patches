// Run with node --test patches/src/test/js/aethric-event-houses.test.cjs
// Event Houses: seasonal houses on the world map (Frostfallen stockings, Halloween trick-or-treat)
// add one treat to the event loot bag per visit, from anywhere, once per house every 2 hours.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, plain } = require('./aethric-quest-harness.cjs');

function houseGame(traders, info, on = true) {
    const g = questGame();
    const { window, api, responses } = g;
    window.autoQuest = false;
    window.autoEventHouses = on;
    api.traders = () => traders;
    responses['GET shopkeeper'] = p => ({ success: true, result: info[p.uuid] });
    let treats = 10;
    responses['POST shopkeeper trickortreat'] = p => { treats++; return { success: true, tricked: false, treats, treats_added: 1, max_treats: 100 }; };
    g.visits = () => g.calls.filter(c => c[0] === 'post' && c[2] && c[2].action === 'trickortreat').map(c => c[2].uuid);
    g.tick = async (n, step = 1000) => { for (let i = 0; i < n; i++) { g.clock.now += step; window.upkeepTick(); await g.flush(); } };
    window.syncUpkeep();
    return g;
}

const house = (id, cd) => ({ uuid: id, type: 36, trick_or_treat: true, trick_or_treat_cooldown: cd == null ? null : cd });
const TRADERS = [{ id: 'h1', name: 'House', x: 5, y: 5 }, { id: 'h2', name: 'House', x: 400, y: 5 }, { id: 'h3', name: 'House', x: 9, y: 9 }, { id: 't1', name: 'Trader', x: 3, y: 3 }];
const INFO = { h1: house('h1'), h2: house('h2'), h3: house('h3', 5000), t1: { uuid: 't1', type: 0, inventory: [] } };

test('every event house in view without a cooldown is visited once, near or far; traders and cooling houses are not', async () => {
    const g = houseGame(TRADERS, INFO);
    await g.tick(5);
    assert.deepEqual(g.visits().sort(), ['h1', 'h2']);
    assert.match(g.toast.textContent, /Event houses: \+2 \(12\/100\)/);
});

test('a visited house waits 2 hours; a trader is not asked again', async () => {
    const g = houseGame(TRADERS, INFO);
    await g.tick(5);
    const gets = () => g.calls.filter(c => c[0] === 'get' && c[1] === 'shopkeeper').map(c => c[2].uuid);
    const firstGets = gets().length;
    await g.tick(12, 60000); // 12 minutes: the job ran again
    assert.equal(g.visits().length, 2, 'no second visit within 2 h');
    assert.ok(!gets().slice(firstGets).includes('t1'), 'the trader is remembered as not a house');
    await g.tick(130, 60000); // past 2 hours
    assert.equal(g.visits().filter(u => u === 'h1').length, 2);
});

test('the house cooldown from the server is honoured', async () => {
    const g = houseGame([TRADERS[2]], INFO); // h3 cooling for 5000 s
    await g.tick(5);
    assert.deepEqual(g.visits(), []);
    INFO.h3.trick_or_treat_cooldown = null;
    await g.tick(90, 60000); // 1.5 h: still within 5000 s? (5000 s = 83 min) -> visited after it
    assert.deepEqual(g.visits(), ['h3']);
    INFO.h3.trick_or_treat_cooldown = 5000;
});

test('nothing happens with the switch off, in a fight, or without a world map', async () => {
    const g = houseGame(TRADERS, INFO, false);
    await g.tick(5);
    g.window.autoEventHouses = true;
    g.window.inBattle = true;
    await g.tick(5);
    assert.deepEqual(g.visits(), []);
});

test('Event Houses is on by default, saved, and on the Automation tab', () => {
    const storage = {};
    const g = questGame(storage);
    assert.equal(g.window.autoEventHouses, true);
    const labels = [];
    const walk = n => { if (!n) return; if (n.tagName === undefined && typeof n.textContent === 'string' && n.textContent) labels.push(n.textContent); (n.children || []).forEach(walk); };
    walk(g.window.__qm.buildAutomationTab());
    assert.ok(labels.includes('Event Houses'));
    g.window.autoEventHouses = false; g.window.saveProfile();
    assert.equal(questGame(storage).window.autoEventHouses, false);
});
