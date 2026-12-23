// Run with node --test patches/src/test/js/aethric-towntour.test.cjs
// Tour All Towns and the Item Finder: shop catalog, recipes, traders, the tour state machine.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { game, plain } = require('./aethric-quest-harness.cjs');

const HERB = [{
    makes: { id: 'herb-potion', name: 'Healing Draught', icon: 'img/useables/draught.png', tier: 3 },
    requires: [{ item: { uuid: 'leaf', name: 'Green Leaf', icon: 'img/materials/leaf.png' }, amount: 2 }],
    has_quantity: true
}];

test('herbalist recipes are stored with their ingredients', () => {
    const { window, storage } = game();
    window.__qm.rememberShop('loton', { uuid: 'herb1', name: 'Herbalist' }, 17, HERB, { townName: 'Loton' });
    const shop = JSON.parse(storage.gigaQuestShops).shops.herb1;
    assert.equal(shop.type, 17);
    assert.equal(shop.townName, 'Loton');
    assert.deepEqual(plain(shop.items), []);
    assert.equal(shop.recipes.length, 1);
    assert.deepEqual(plain(shop.recipes[0].makes), { id: 'herb-potion', name: 'Healing Draught', icon: 'img/useables/draught.png', tier: 3 });
    assert.deepEqual(plain(shop.recipes[0].requires), [{ uuid: 'leaf', name: 'Green Leaf', icon: 'img/materials/leaf.png', amount: 2 }]);
});

test('trader offers are never chosen for buying', () => {
    const { window } = game();
    const catalog = { shops: {
        trader1: { town: null, trader: true, x: 5, y: 6, type: 0, items: [{ id: 7, name: 'Rope', price: 5 }] },
        shop1: { town: 'loton', type: 0, items: [{ id: 7, name: 'Rope', price: 50 }] }
    } };
    const offer = window.__qm.findShopOffer(catalog, { name: 'Rope' });
    assert.equal(offer.shopUuid, 'shop1');
    assert.equal(offer.town, 'loton');
});

function finderCatalog() {
    return { shops: {
        a: { town: 'loton', townName: 'Loton', name: 'Shop', type: 0, at: 1000, items: [{ name: 'Small Health Potion', price: 40 }, { name: 'Rope', price: 5 }] },
        b: { town: 'suddun', townName: 'Suddun', name: 'Market', type: 40, at: 2000, items: [{ name: 'small health potion', price: 25 }] },
        t: { town: null, trader: true, x: 3, y: 4, name: 'Trader', type: 0, at: 3000, items: [{ name: 'Small Health Potion', price: 30 }] },
        h: { town: 'loton', townName: 'Loton', name: 'Herbalist', type: 17, at: 1000, items: [],
            recipes: [{ makes: { name: 'Small Health Potion' }, requires: [{ name: 'Green Leaf', amount: 2 }] }] }
    } };
}

test('item finder lists shops cheapest first, then recipes and drops', () => {
    const { window } = game();
    const drops = { entries: { rat: { name: 'Rat', seeds: 'Field', drops: [{ name: 'Small Health Potion' }] } } };
    const rows = plain(window.__qm.findItemSources(finderCatalog(), drops, 'health pot'));
    assert.deepEqual(rows.map(r => r.kind), ['sold', 'trader', 'sold', 'recipe', 'drop']);
    assert.deepEqual(rows.map(r => r.price || null), [25, 30, 40, null, null]);
    assert.equal(rows[0].townName, 'Suddun');
    assert.equal(rows[1].x, 3);
    assert.deepEqual(rows[3].requires, [{ name: 'Green Leaf', amount: 2 }]);
    assert.equal(rows[4].monster, 'Rat');
    assert.equal(rows[4].seeds, 'Field');
});

test('item finder ignores one-letter queries and caps results at 30', () => {
    const { window } = game();
    assert.deepEqual(plain(window.__qm.findItemSources(finderCatalog(), null, 'r')), []);
    const many = { shops: {} };
    for (let i = 0; i < 40; i++) many.shops['s' + i] = { town: 'loton', type: 0, items: [{ name: 'Rope', price: i + 1 }] };
    const rows = window.__qm.findItemSources(many, null, 'rope');
    assert.equal(rows.length, 30);
    assert.equal(rows[0].price, 1);
    assert.deepEqual(plain(window.__qm.findItemSources(null, null, 'rope')), []);
});
