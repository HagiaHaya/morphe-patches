/*!
 * GigaAethric — Quick Hacks UI (standalone, Vue-free)
 * -----------------------------------------------------------------------
 * Replaces the old 400-line Vue 2 render function for the Quick Hacks menu,
 * which cannot be ported to the game's new Vue 3 / Vite build. This file is
 * pure DOM + CSS with zero framework dependency, so it can be dropped in as
 * a plain <script> tag alongside the game's ES modules.
 *
 * Open the menu:  window.gigaQuickhacksOpen = true   (or window.openGigaQuickHacks())
 * Close the menu: window.gigaQuickhacksOpen = false  (or window.closeGigaQuickHacks())
 *
 * All mod state lives on window.* so every other GIGA-patched module can
 * read/write it directly, exactly like the rest of the mod.
 * -----------------------------------------------------------------------
 */
(function () {
    'use strict';

    if (window.__gigaQuickHacksLoaded) return; // guard against double-inclusion
    window.__gigaQuickHacksLoaded = true;

    /* ======================================================================
     * 0. Safe global defaults
     *    itemids-BSym0T5E.js already defines most of these at boot. We only
     *    fill in the ones that are missing so loading this script never
     *    clobbers state set up by the rest of the mod (or by a saved
     *    profile loaded via window.loadProfile()).
     * ==================================================================== */
    function ensureGlobal(name, def) {
        if (typeof window[name] === 'undefined') window[name] = def;
    }

    // Hacks (section 2)
    ensureGlobal('alwaysTeleport', false);
    ensureGlobal('removeInteraction', true);
    ensureGlobal('removeAnimations', true);
    ensureGlobal('removeTurul', true);
    ensureGlobal('removeFishing', true);
    ensureGlobal('removeRenderingRange', true);
    ensureGlobal('citiesRangeAndSpeed', true);
    ensureGlobal('alwaysAllowFlee', true);

    // Automation (section 3)
    ensureGlobal('autoGather', false);
    ensureGlobal('battleAttack', true);
    ensureGlobal('autoArena', false);
    ensureGlobal('activateAutoBattle', false);
    ensureGlobal('autoBattle', false);
    ensureGlobal('inBattle', false);

    // Internal thresholds used by the auto-battle loop (not exposed as their
    // own toggle, but kept on window.* so they can be tuned from devtools).
    ensureGlobal('autoBattleMinHpPercent', 20);
    ensureGlobal('autoBattleMinManaPercent', 0);

    // Menu open/close state
    ensureGlobal('gigaQuickhacksOpen', false);

    // Fallback no-op so toggles never throw if the main mod script hasn't
    // finished loading yet.
    if (typeof window.saveProfile !== 'function') {
        window.saveProfile = function () {};
    }

    function randomIntFromInterval(min, max) {
        return Math.floor(Math.random() * (max - min + 1) + min);
    }

    /* ======================================================================
     * 1. City data — instant teleport targets
     * ==================================================================== */
    var CITIES = [
        { name: 'Origin Town', x: 184, y: 249, img: 'img/origin_town/house_tile_2.png' },
        { name: 'Loton', x: 194, y: 260, img: 'img/origin_town/house_tile_2.png' },
        { name: 'Svarga', x: 254, y: 259, img: 'img/origin_town/house_tile_1.png' },
        { name: 'Vinland', x: 201, y: 142, img: 'img/origin_town/house_tile_3.png' },
        { name: 'Lythryn', x: 254, y: 142, img: 'img/origin_town/house_tile_4.png' },
        { name: 'Athantia', x: 359, y: 161, img: 'img/origin_town/house_tile_5.png' },
        { name: 'Avalon', x: 505, y: 400, img: 'img/origin_town/house_tile_6.png' },
        { name: 'Suddun', x: 314, y: 465, img: 'img/npcs/townfolk/suddun1.png' },
        { name: 'Jotunheim', x: 178, y: 82, img: 'img/npcs/townfolk/jotunheim/jotunheim1.png' },
        { name: 'Nothren', x: 246, y: 289, img: 'img/npcs/townfolk/nothren/nothren1.png' },
        { name: 'Myrkheim', x: 34, y: 319, img: 'img/npcs/dwarf.png' },
        { name: 'Lyonesse', x: 72, y: 101, img: 'img/npcs/townfolk/lyonesse/lyonesse1.png' },
        { name: 'Balor', x: 28, y: 415, img: 'img/npcs/townfolk/balor/memory1.png' },
        { name: 'T10 Area', x: 142, y: 185, img: 'img/bosses/odin.png' },
        { name: 'Olympia', x: 535, y: 27, img: 'img/bosses/zeus.png' },
        { name: 'Fishing Hut', x: 280, y: 268, img: 'img/packs/community/fish_f.png' },
        { name: 'Tower of Oceanus', x: 496, y: 513, img: 'img/bosses/titan_oceanus.png' },
        { name: 'Tower of Eos', x: 117, y: 17, img: 'img/bosses/titan_eos.png' },
        { name: 'Tower of Prometheus', x: 21, y: 538, img: 'img/bosses/titan_prometheus.png' },
        { name: 'Tower of Selene', x: 382, y: 357, img: 'img/bosses/titan_selene.png' },
        { name: 'Tower of Themis', x: 18, y: 118, img: 'img/bosses/titan_themis.png' }
    ];

    /* ======================================================================
     * 2. Hacks (toggles) config — section 2
     * ==================================================================== */
    var HACKS = [
        { key: 'alwaysTeleport', label: 'Teleport Hack', desc: 'Instantly move to any tapped tile instead of walking' },
        { key: 'removeInteraction', label: 'Interaction Range', desc: 'Interact with anything regardless of distance' },
        { key: 'removeAnimations', label: 'Battle Animations', desc: 'Skip/speed up battle animations' },
        { key: 'removeTurul', label: 'Bird Collision', desc: 'Disable collision in the Turul mini-game' },
        { key: 'removeFishing', label: 'Fishing Hack', desc: "Catch fish without using the rod" },
        { key: 'removeRenderingRange', label: 'Render Distance', desc: 'Render every mob in the area, regardless of distance' },
        { key: 'citiesRangeAndSpeed', label: 'Cities Speedhack', desc: 'Faster movement & bigger range inside cities/towers' },
        { key: 'alwaysAllowFlee', label: 'Always Flee', desc: 'Allow the Flee option in every battle' }
    ];

    /* ======================================================================
     * 3. Scene lookup + teleport mechanism
     *
     * The game mounts its Vue 3 app on #app. Vue 3 attaches an internal
     * component instance to every element it rendered via the non-enumerable
     * `__vueParentComponent` property. We walk the DOM looking for a
     * component instance whose public proxy exposes `mapClicked` (and,
     * ideally, `forceLocation`) — that is the overworld/avalon scene.
     * ==================================================================== */
    function findGameScene() {
        var app = document.getElementById('app');
        if (!app) return null;

        var seen = typeof Set !== 'undefined' ? new Set() : null;
        var nodes = app.querySelectorAll('*');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var comp = el.__vueParentComponent;
            while (comp) {
                var proxy = comp.proxy || comp.ctx || comp;
                if (proxy && !(seen && seen.has(proxy))) {
                    if (seen) seen.add(proxy);
                    if (typeof proxy.mapClicked === 'function' &&
                        (typeof proxy.forceLocation === 'function' || typeof proxy.setDestination === 'function')) {
                        return proxy;
                    }
                }
                comp = comp.parent;
            }
        }
        return null;
    }

    /**
     * Instantly teleports the player to {x, y}, mirroring the behaviour of
     * the old `mapClicked({ location: { x, y }, force: true })` call.
     *
     * The live game's `mapClicked` expects a real pointer event (it reads
     * `layerX`/`layerY` or `targetTouches` to work out the tapped tile) and
     * decides whether to force-move or walk based on `window.alwaysTeleport`.
     * We still attempt the documented call shape first for forward
     * compatibility, then fall back to calling `forceLocation()` directly
     * (the same method the scene uses internally once it has decided to
     * force-teleport) which is the reliable path on the current build.
     */
    function teleportTo(x, y) {
        var scene = findGameScene();
        if (!scene) {
            console.warn('[GigaQuickHacks] Could not find the game scene to teleport. Is the map open?');
            if (typeof window.sendToast === 'function') window.sendToast('Open the map first.');
            return false;
        }

        var location = { x: x, y: y };

        try {
            scene.mapClicked({ location: location, force: true });
        } catch (e) {
            /* ignore — current build's mapClicked() takes a pointer event, not a location object */
        }

        try {
            if (typeof scene.forceLocation === 'function') {
                scene.forceLocation(location);
            } else if (typeof scene.setDestination === 'function') {
                scene.setDestination(location, true);
            }
            if (typeof scene.populate === 'function') scene.populate();
            if (typeof scene.findPlace === 'function') scene.findPlace();
        } catch (e) {
            console.warn('[GigaQuickHacks] Teleport failed:', e);
            return false;
        }
        return true;
    }

    /* ======================================================================
     * 4. Battle / automation helpers
     * ==================================================================== */
    function getAttackButton() {
        return document.querySelector('.orna-arena-command-menu-attack');
    }

    // The default spell / weapon-skill slot renders as the sibling right
    // before the Attack button inside the same command-menu row.
    function getSpellSlotButton() {
        var atk = getAttackButton();
        if (!atk || !atk.parentElement) return atk;
        var siblings = Array.prototype.filter.call(atk.parentElement.children, function (el) { return el !== atk; });
        return siblings[0] || atk;
    }

    function getRightBar() {
        return document.getElementById('giga-right-bar') || document.getElementById('mega-right-bar');
    }

    function getMobElements() {
        var bar = getRightBar();
        if (!bar) return [];
        return Array.prototype.slice.call(bar.children);
    }

    function clickRandomMob() {
        var mobs = getMobElements();
        if (!mobs.length) return false;
        mobs[randomIntFromInterval(0, mobs.length - 1)].click();
        return true;
    }

    function readBarPercent(selector) {
        var el = document.querySelector(selector);
        if (!el) return 100; // assume ok if we can't find the bar (e.g. not in-game yet)
        var val = parseFloat(el.style.width);
        return isNaN(val) ? 100 : val;
    }

    function healthManaOk() {
        var hp = readBarPercent('.playerbar-item.player .hp-bar-inner-bar');
        var mana = readBarPercent('.playerbar-item.player .mana-bar-inner-bar');
        var minHp = typeof window.autoBattleMinHpPercent === 'number' ? window.autoBattleMinHpPercent : 20;
        var minMana = typeof window.autoBattleMinManaPercent === 'number' ? window.autoBattleMinManaPercent : 0;
        return hp >= minHp && mana >= minMana;
    }

    function findButtonByText(text) {
        var candidates = document.querySelectorAll('button, .button, [class*="button"]');
        text = text.toLowerCase();
        for (var i = 0; i < candidates.length; i++) {
            var content = (candidates[i].textContent || '').trim().toLowerCase();
            if (content === text || content.indexOf(text) !== -1) return candidates[i];
        }
        return null;
    }

    /* ---- Auto Gather -------------------------------------------------- */
    function repeatGather() {
        if (!window.autoGather) return;
        try {
            // Chest markers are injected into the top-left activity bar by
            // the GIGA population-update patch (white label text == chest).
            var markers = document.querySelectorAll('.playerbar-top-left .playerbar-activity[giga]');
            for (var i = 0; i < markers.length; i++) {
                var nameEl = markers[i].querySelector('.playerbar-activity-name');
                var color = nameEl ? getComputedStyle(nameEl).color : '';
                if (color === 'rgb(255, 255, 255)' || color === 'white') {
                    markers[i].click();
                    break;
                }
            }
        } catch (e) {
            console.warn('[GigaQuickHacks] autoGather error:', e);
        }
        setTimeout(repeatGather, randomIntFromInterval(2000, 4000));
    }

    /* ---- Auto Rematch (arena) ------------------------------------------ */
    function repeatArena() {
        if (!window.autoArena) return;
        try {
            var btn = findButtonByText('Rematch');
            if (btn && !btn.disabled) btn.click();
        } catch (e) {
            console.warn('[GigaQuickHacks] autoArena error:', e);
        }
        if (window.autoArena) setTimeout(repeatArena, randomIntFromInterval(1500, 2800));
    }

    /* ---- Auto Battle ----------------------------------------------------
     * 1. If not currently in battle and HP/mana are above the configured
     *    thresholds, pick a random mob from the right-hand mob bar to
     *    start a fight.
     * 2. If in battle, repeatedly hit Attack or the slot-1 spell/skill,
     *    depending on window.battleAttack.
     * 3. Reschedule itself with a randomized delay so it doesn't look like
     *    a perfectly-timed bot and keeps running while activateAutoBattle
     *    stays true.
     * -------------------------------------------------------------------- */
    function repeatBattle() {
        if (!window.activateAutoBattle) return;
        try {
            if (!window.inBattle) {
                if (healthManaOk()) clickRandomMob();
            } else {
                var btn = window.battleAttack ? getAttackButton() : getSpellSlotButton();
                if (btn && !btn.disabled) btn.click();
            }
        } catch (e) {
            console.warn('[GigaQuickHacks] autoBattle error:', e);
        }
        if (window.activateAutoBattle) setTimeout(repeatBattle, randomIntFromInterval(800, 1700));
    }

    /* ======================================================================
     * 5. Styles
     * ==================================================================== */
    function injectStyles() {
        if (document.getElementById('giga-quickhacks-style')) return;
        var style = document.createElement('style');
        style.id = 'giga-quickhacks-style';
        style.textContent =
            '.giga-qh-outer{position:fixed;inset:0;z-index:99999;overflow-y:auto;' +
            'background:rgba(10,8,14,.88);display:flex;align-items:flex-start;justify-content:center;' +
            'padding:2rem 1rem 4rem;font-family:Merriweather,Inter,Arial,Helvetica,sans-serif;}' +
            '.giga-qh-inner{width:min(640px,96vw);background:linear-gradient(160deg,#20203a,#121122);' +
            'border:2px solid rgba(255,196,97,.55);border-radius:10px;box-shadow:0 10px 30px #000a;color:#f1e6d8;}' +
            '.giga-qh-heading{display:flex;align-items:center;justify-content:space-between;padding:1.2rem 1.5rem;' +
            'border-bottom:1px solid rgba(255,196,97,.35);background:#1a1a2e;border-radius:8px 8px 0 0;}' +
            '.giga-qh-heading h2{margin:0;color:#f6c453;letter-spacing:.05em;text-transform:uppercase;font-size:1.1rem;}' +
            '.giga-qh-close{cursor:pointer;color:#f6c453;border:1px solid #f6c453;border-radius:50%;width:2rem;height:2rem;' +
            'display:flex;align-items:center;justify-content:center;font-size:1.1rem;line-height:1;background:transparent;' +
            'transition:background .15s,color .15s;}' +
            '.giga-qh-close:hover{background:#f6c453;color:#1a1a2e;}' +
            '.giga-qh-body{padding:1.25rem 1.5rem 1.5rem;}' +
            '.giga-qh-section-title{color:#f6c453;text-transform:uppercase;font-size:.85rem;letter-spacing:.08em;' +
            'margin:1.4rem 0 .6rem;border-bottom:1px solid rgba(255,196,97,.25);padding-bottom:.35rem;}' +
            '.giga-qh-section-title:first-child{margin-top:0;}' +
            '.giga-qh-city-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:.5rem;}' +
            '.giga-qh-city{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:.3rem;' +
            'padding:.5rem .3rem;border:1px solid rgba(255,196,97,.3);border-radius:6px;background:rgba(255,255,255,.03);' +
            'cursor:pointer;color:#e8ddcf;text-align:center;font-size:.72rem;transition:background .15s,border-color .15s;}' +
            '.giga-qh-city:hover{background:rgba(246,196,83,.15);border-color:#f6c453;}' +
            '.giga-qh-city img{width:32px;height:32px;object-fit:contain;image-rendering:pixelated;' +
            'border-radius:4px;background:rgba(0,0,0,.35);}' +
            '.giga-qh-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:1rem;' +
            'padding:.55rem .25rem;border-bottom:1px solid rgba(255,255,255,.06);}' +
            '.giga-qh-toggle-row:last-child{border-bottom:none;}' +
            '.giga-qh-toggle-label{display:flex;flex-direction:column;}' +
            '.giga-qh-toggle-label strong{color:#f1e6d8;font-size:.85rem;}' +
            '.giga-qh-toggle-label span{color:#a99d8c;font-size:.72rem;}' +
            '.giga-qh-switch{position:relative;display:inline-block;width:42px;height:24px;flex:0 0 auto;}' +
            '.giga-qh-switch input{opacity:0;width:0;height:0;}' +
            '.giga-qh-slider{position:absolute;inset:0;cursor:pointer;background:#45405a;border-radius:24px;' +
            'transition:background .15s;border:1px solid rgba(255,196,97,.3);}' +
            '.giga-qh-slider:before{content:"";position:absolute;height:16px;width:16px;left:3px;top:3px;' +
            'background:#cabfb6;border-radius:50%;transition:transform .15s,background .15s;}' +
            '.giga-qh-switch input:checked + .giga-qh-slider{background:#8a5a1f;}' +
            '.giga-qh-switch input:checked + .giga-qh-slider:before{transform:translateX(18px);background:#f6c453;}' +
            '.giga-qh-battle-select{display:flex;border:1px solid rgba(255,196,97,.4);border-radius:6px;overflow:hidden;}' +
            '.giga-qh-battle-select button{flex:1;padding:.4rem .6rem;background:transparent;color:#cabfb6;' +
            'border:none;cursor:pointer;font-size:.75rem;text-transform:uppercase;letter-spacing:.03em;}' +
            '.giga-qh-battle-select button.active{background:#f6c453;color:#1a1a2e;font-weight:bold;}';
        document.head.appendChild(style);
    }

    /* ======================================================================
     * 6. UI construction
     * ==================================================================== */
    var rootEl = null;

    function makeToggleRow(label, desc, checked, onChange) {
        var row = document.createElement('div');
        row.className = 'giga-qh-toggle-row';

        var labelWrap = document.createElement('div');
        labelWrap.className = 'giga-qh-toggle-label';
        var strong = document.createElement('strong');
        strong.textContent = label;
        labelWrap.appendChild(strong);
        if (desc) {
            var span = document.createElement('span');
            span.textContent = desc;
            labelWrap.appendChild(span);
        }

        var switchLabel = document.createElement('label');
        switchLabel.className = 'giga-qh-switch';
        var input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!checked;
        var slider = document.createElement('span');
        slider.className = 'giga-qh-slider';
        switchLabel.appendChild(input);
        switchLabel.appendChild(slider);

        input.addEventListener('change', function () {
            onChange(input.checked);
        });

        row.appendChild(labelWrap);
        row.appendChild(switchLabel);
        return row;
    }

    function buildCitySection() {
        var wrap = document.createElement('div');
        var title = document.createElement('div');
        title.className = 'giga-qh-section-title';
        title.textContent = 'Instant Teleport';
        wrap.appendChild(title);

        var grid = document.createElement('div');
        grid.className = 'giga-qh-city-grid itembag-inner-section';

        CITIES.forEach(function (city) {
            var btn = document.createElement('div');
            btn.className = 'giga-qh-city item-tile';
            btn.title = city.name + ' (' + city.x + ', ' + city.y + ')';

            var img = document.createElement('img');
            img.src = city.img;
            img.alt = city.name;
            img.loading = 'lazy';

            var name = document.createElement('div');
            name.textContent = city.name;

            btn.appendChild(img);
            btn.appendChild(name);

            btn.addEventListener('click', function () {
                teleportTo(city.x, city.y);
            });

            grid.appendChild(btn);
        });

        wrap.appendChild(grid);
        return wrap;
    }

    function buildHacksSection() {
        var wrap = document.createElement('div');
        var title = document.createElement('div');
        title.className = 'giga-qh-section-title';
        title.textContent = 'Hacks';
        wrap.appendChild(title);

        HACKS.forEach(function (hack) {
            var row = makeToggleRow(hack.label, hack.desc, window[hack.key], function (checked) {
                window[hack.key] = checked;
                window.saveProfile();
            });
            wrap.appendChild(row);
        });

        return wrap;
    }

    function buildAutomationSection() {
        var wrap = document.createElement('div');
        var title = document.createElement('div');
        title.className = 'giga-qh-section-title';
        title.textContent = 'Automation';
        wrap.appendChild(title);

        // Auto Gather
        wrap.appendChild(makeToggleRow('Auto Gather', 'Automatically collect nearby chests', window.autoGather, function (checked) {
            window.autoGather = checked;
            if (checked) repeatGather();
        }));

        // Battle Attack selector (Attack vs Slot 1 spell)
        var attackRow = document.createElement('div');
        attackRow.className = 'giga-qh-toggle-row';
        var attackLabel = document.createElement('div');
        attackLabel.className = 'giga-qh-toggle-label';
        var attackStrong = document.createElement('strong');
        attackStrong.textContent = 'Battle Attack';
        var attackDesc = document.createElement('span');
        attackDesc.textContent = 'Which action auto-battle uses each turn';
        attackLabel.appendChild(attackStrong);
        attackLabel.appendChild(attackDesc);

        var selectWrap = document.createElement('div');
        selectWrap.className = 'giga-qh-battle-select';
        var attackBtn = document.createElement('button');
        attackBtn.type = 'button';
        attackBtn.textContent = 'Attack';
        var spellBtn = document.createElement('button');
        spellBtn.type = 'button';
        spellBtn.textContent = 'Spell 1';

        function refreshBattleSelect() {
            attackBtn.classList.toggle('active', !!window.battleAttack);
            spellBtn.classList.toggle('active', !window.battleAttack);
        }
        attackBtn.addEventListener('click', function () { window.battleAttack = true; refreshBattleSelect(); });
        spellBtn.addEventListener('click', function () { window.battleAttack = false; refreshBattleSelect(); });
        refreshBattleSelect();

        selectWrap.appendChild(attackBtn);
        selectWrap.appendChild(spellBtn);
        attackRow.appendChild(attackLabel);
        attackRow.appendChild(selectWrap);
        wrap.appendChild(attackRow);

        // Auto Rematch
        wrap.appendChild(makeToggleRow('Auto Rematch', 'Automatically click Rematch in the Arena', window.autoArena, function (checked) {
            window.autoArena = checked;
            if (checked) repeatArena();
        }));

        // Auto Battle
        wrap.appendChild(makeToggleRow('Auto Battle', 'Find, fight and clear mobs automatically', window.activateAutoBattle, function (checked) {
            window.activateAutoBattle = checked;
            if (checked) repeatBattle();
        }));

        return wrap;
    }

    function buildUI() {
        injectStyles();

        var outer = document.createElement('div');
        outer.className = 'itembag-outer inventory giga-qh-outer';
        outer.id = 'giga-quickhacks-overlay';

        var inner = document.createElement('div');
        inner.className = 'itembag-inner giga-qh-inner';

        var heading = document.createElement('div');
        heading.className = 'itembag-heading giga-qh-heading';
        var h2 = document.createElement('h2');
        h2.textContent = 'Quick Hacks';
        var closeBtn = document.createElement('div');
        closeBtn.className = 'giga-qh-close';
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', function () {
            window.gigaQuickhacksOpen = false;
        });
        heading.appendChild(h2);
        heading.appendChild(closeBtn);

        var body = document.createElement('div');
        body.className = 'itembag-inner-inner giga-qh-body';
        body.appendChild(buildCitySection());
        body.appendChild(buildHacksSection());
        body.appendChild(buildAutomationSection());

        inner.appendChild(heading);
        inner.appendChild(body);
        outer.appendChild(inner);

        // Click outside the inner panel closes the menu, same convention as
        // the game's other full-screen overlays.
        outer.addEventListener('click', function (evt) {
            if (evt.target === outer) window.gigaQuickhacksOpen = false;
        });

        return outer;
    }

    function openMenu() {
        if (!rootEl) {
            rootEl = buildUI();
            document.body.appendChild(rootEl);
        } else if (!rootEl.isConnected) {
            document.body.appendChild(rootEl);
        }
        rootEl.style.display = 'flex';
    }

    function closeMenu() {
        if (rootEl) rootEl.style.display = 'none';
    }

    /* ======================================================================
     * 7. Open/close watcher for window.gigaQuickhacksOpen
     * ==================================================================== */
    (function setupWatcher() {
        var internal = !!window.gigaQuickhacksOpen;

        function applyState(value) {
            internal = !!value;
            if (internal) openMenu(); else closeMenu();
        }

        try {
            Object.defineProperty(window, 'gigaQuickhacksOpen', {
                configurable: true,
                enumerable: true,
                get: function () { return internal; },
                set: function (value) {
                    value = !!value;
                    if (value !== internal) applyState(value);
                    else internal = value;
                }
            });
        } catch (e) {
            // Property couldn't be redefined (e.g. non-configurable from another
            // script) — fall back to polling so the menu still works.
            setInterval(function () {
                if (!!window.gigaQuickhacksOpen !== internal) applyState(window.gigaQuickhacksOpen);
            }, 200);
        }

        if (internal) applyState(true);
    })();

    window.openGigaQuickHacks = function () { window.gigaQuickhacksOpen = true; };
    window.closeGigaQuickHacks = function () { window.gigaQuickhacksOpen = false; };

    // Resume automation loops across a page refresh / script re-init if the
    // toggles were already on (e.g. restored from a saved profile).
    if (window.autoGather) repeatGather();
    if (window.autoArena) repeatArena();
    if (window.activateAutoBattle) repeatBattle();
})();
