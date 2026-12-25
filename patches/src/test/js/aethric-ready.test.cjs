// Run with node --test patches/src/test/js/aethric-ready.test.cjs
// Heal Before Fights: Auto Battle waits a moment for Auto Heal when HP or (with a skill as the
// battle action) mana is low. From the Battle Log: fights started under 50 mana were won 59% of the
// time in 2.7 turns, with mana 83% in 1.8 turns; the next fight started 1 s after the last one, too
// soon for Auto Heal to drink anything.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { questGame, element } = require('./aethric-quest-harness.cjs');

const elixir = { id: 'ex', name: 'Elixir', icon: 'img/useables/small_elixir.png', count: 10 };

function readyGame({ hp = 2600, mana = 300, items = [elixir], attack = false } = {}) {
    const g = questGame();
    const { window, api } = g;
    window.autoQuest = false;
    window.activateAutoBattle = true;
    window.autoRefresh = true;
    window.healBeforeFights = true;
    window.battleAttack = attack;
    window.xpRegion = 'off';
    Object.assign(window.currentUser, { hp: 2600, current_hp: hp, mana: 340, current_mana: mana });
    window.gigaPlayer = { loading: false, inventory: items, useableHealItems: items, user: window.currentUser, useItem() {}, autoHeal() {} };
    const bar = g.document.getElementById('giga-right-bar');
    bar.replaceChildren();
    bar.appendChild(Object.assign(element(), { id: 'm1' }));
    api.mob = () => ({ x: 1, y: 0 });
    g.setMobs([{ id: 'm1', name: 'Drake', type_id: 'drake', x: 1, y: 0 }]);
    api.engage = id => g.calls.push(['engage', id]);
    api.fightRange = () => 23;
    g.engaged = () => g.calls.filter(c => c[0] === 'engage').length;
    g.battle = (n = 1, step = 1000) => { for (let i = 0; i < n; i++) { g.clock.now += step; window.battleTick(); } };
    return g;
}

test('low mana with a skill as the battle action: wait for Auto Heal instead of fighting at once', () => {
    const g = readyGame({ mana: 40 });
    g.battle(3);
    assert.equal(g.engaged(), 0);
    g.window.currentUser.current_mana = 300; // Auto Heal drank
    g.battle(1);
    assert.equal(g.engaged(), 1);
});

test('low HP: wait for Auto Heal too', () => {
    const g = readyGame({ hp: 900 });
    g.battle(3);
    assert.equal(g.engaged(), 0);
});

test('the wait ends after 20 s even if nothing got better (no deadlock)', () => {
    const g = readyGame({ mana: 40 });
    g.battle(15);
    assert.equal(g.engaged(), 0);
    g.battle(10);
    assert.ok(g.engaged() >= 1);
});

test('no wait when nothing could heal, with Attack as the action and fine HP, or with the switch off', () => {
    assert.equal((g => { g.battle(2); return g.engaged(); })(readyGame({ mana: 40, items: [] })), 1);
    assert.equal((g => { g.battle(2); return g.engaged(); })(readyGame({ mana: 40, attack: true })), 1);
    const off = readyGame({ mana: 40 });
    off.window.healBeforeFights = false;
    off.battle(2);
    assert.equal(off.engaged(), 1);
});

test('Heal Before Fights is on by default, saved, and on the Automation tab', () => {
    const storage = {};
    const g = questGame(storage);
    assert.equal(g.window.healBeforeFights, true);
    const labels = [];
    const walk = n => { if (!n) return; if (n.tagName === undefined && typeof n.textContent === 'string' && n.textContent) labels.push(n.textContent); (n.children || []).forEach(walk); };
    walk(g.window.__qm.buildAutomationTab());
    assert.ok(labels.includes('Heal Before Fights'));
    g.window.healBeforeFights = false; g.window.saveProfile();
    assert.equal(questGame(storage).window.healBeforeFights, false);
});
