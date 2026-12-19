package app.hagiahaya.patches.aethric

import app.hagiahaya.patches.shared.Constants
import app.morphe.patcher.patch.patch
import app.morphe.patcher.patch.resourceFile
import java.util.logging.Logger

/**
 * GigaAethric: a mod overlay for Hero of Aethric that adds Quick Hacks UI, automation tools,
 * and gameplay modifications. Works by injecting JavaScript into the game's WebView assets.
 *
 * The game is a Vite-built Vue 3 app served from `assets/bundle.idx` (HTML entry point) with
 * ES module JS files. This patch:
 * 1. Injects `giga-globals.js` (mod state, helper functions) and `giga-quickhacks.js` (UI)
 *    as script tags in bundle.idx.
 * 2. Applies targeted text replacements to the game's JS modules for inline behavior hooks
 *    (speed hack, animation removal, flee override, battle tracking, etc.).
 */
@Suppress("unused")
val gigaAethricPatch = patch(
    name = "GigaAethric",
    description = "Adds Quick Hacks UI with teleport, automation, and gameplay mods.",
) {
    compatibleWith(Constants.COMPATIBILITY_AETHRIC)

    execute {
        val logger = Logger.getLogger("GigaAethric")

        // --- Step 1: Write the mod JS files to assets ---

        // Write giga-globals.js (mod state variables and helper functions)
        val globalsJs = resourceFile("assets/giga-globals.js", copy = false)
        globalsJs.parentFile.mkdirs()
        globalsJs.writeText(GIGA_GLOBALS_JS)
        logger.info("Wrote giga-globals.js (${GIGA_GLOBALS_JS.length} chars)")

        // Write giga-quickhacks.js (the Quick Hacks UI)
        val quickhacksResource = javaClass.classLoader.getResourceAsStream("aethric/giga-quickhacks.js")
        if (quickhacksResource != null) {
            val quickhacksJs = resourceFile("assets/giga-quickhacks.js", copy = false)
            quickhacksJs.writeBytes(quickhacksResource.readBytes())
            logger.info("Wrote giga-quickhacks.js from patch resources")
        } else {
            logger.warning("giga-quickhacks.js not found in patch resources, skipping Quick Hacks UI")
        }

        // --- Step 2: Inject script tags into bundle.idx ---

        val bundleIdx = resourceFile("assets/bundle.idx")
        var html = bundleIdx.readText()

        // Inject globals before the first module script, and quickhacks after it
        val firstModuleScript = """<script type="module" crossorigin="" src="./common-"""
        if (html.contains(firstModuleScript)) {
            html = html.replace(
                firstModuleScript,
                """<script src="./giga-globals.js"></script>
	<script src="./giga-quickhacks.js" defer></script>
	<script type="module" crossorigin="" src="./common-"""
            )
            bundleIdx.writeText(html)
            logger.info("Injected script tags into bundle.idx")
        } else {
            logger.warning("Could not find module script insertion point in bundle.idx")
        }

        // --- Step 3: Apply inline JS modifications ---

        // Modify itemids (API layer) - SID/Version tracking
        applyJsReplacements("assets/itemids-BSym0T5E.js", logger, listOf(
            // Track SID and version in the GET request wrapper
            JsReplacement(
                anchor = """s = R.get();""",
                replacement = """s = R.get();
        //GIGA: Update SID and Version
        window.currentSID = s;
        window.currentVersion = window.CONTENT_VERSION;""",
                description = "SID/Version tracking"
            ),
            // Add quickhacksOpen to viewState
            JsReplacement(
                anchor = "quickhealOpen: !1,",
                replacement = "quickhealOpen: !1, quickhacksOpen: !1,",
                description = "quickhacksOpen viewState flag"
            ),
        ))

        // Modify touch-manager (map, movement)
        applyJsReplacements("assets/touch-manager-CPhBd-t0.js", logger, listOf(
            // Fast movement inside cities - replace speed denominator
            JsReplacement(
                anchor = "/ e.speed;",
                replacement = "/ (window.citiesRangeAndSpeed ? 20 : e.speed);",
                description = "Cities speed hack"
            ),
        ))

        // Modify common (battle system, UI)
        applyJsReplacements("assets/common-BNp8PKS7.js", logger, listOf(
            // Enable flee in every battle
            JsReplacement(
                anchor = "disabled: !e.battle.fleeEnabled,",
                replacement = "disabled: !(window.alwaysAllowFlee || e.battle.fleeEnabled),",
                description = "Always allow flee"
            ),
            // Track battle results
            JsReplacement(
                anchor = "this.result = t",
                replacement = "this.result = t;\n    //GIGA: Feed information of battle results\n    window.lastBattleResult = t",
                description = "Battle results tracking",
                // Only replace the first occurrence (in finish())
                replaceFirst = true
            ),
        ))

        // Modify avalon (overworld)
        applyJsReplacements("assets/avalon-C4zSlzPr.js", logger, listOf(
            // Teleport cheat - allow always-teleport override
            JsReplacement(
                anchor = """s ? this.forceLocation(i) : this.setDestination""",
                replacement = """(window.alwaysTeleport || s) ? this.forceLocation(i) : this.setDestination""",
                description = "Teleport cheat"
            ),
        ))

        logger.info("GigaAethric patch applied successfully")
    }
}

// --- Helpers ---

private data class JsReplacement(
    val anchor: String,
    val replacement: String,
    val description: String,
    val replaceFirst: Boolean = false,
)

private fun applyJsReplacements(path: String, logger: Logger, replacements: List<JsReplacement>) {
    val file = resourceFile(path)
    if (!file.exists()) {
        logger.warning("$path not found, skipping modifications")
        return
    }
    var content = file.readText()
    for (r in replacements) {
        if (content.contains(r.anchor)) {
            content = if (r.replaceFirst) {
                content.replaceFirst(r.anchor, r.replacement)
            } else {
                content.replace(r.anchor, r.replacement)
            }
            logger.info("Applied: ${r.description} in $path")
        } else {
            logger.warning("Anchor not found for '${r.description}' in $path")
        }
    }
    file.writeText(content)
}

// --- Inline JS content ---

private const val GIGA_GLOBALS_JS = """
// GigaAethric globals - mod state variables and helper functions
// Loaded before the game's ES modules, so window.* is available to all.

window.removeInteraction = true;
window.removeAnimations = true;
window.removeTurul = true;
window.removeFishing = true;
window.removeRenderingRange = true;
window.alwaysAllowFlee = true;
window.citiesRangeAndSpeed = true;

window.isMobileDevice = false;
window.shouldPartyBattle = false;
window.partyBattleType = 0;

window.activateAutoBattle = false;
window.autoGather = false;
window.autoBattle = false;
window.autoContinue = false;
window.autoRefresh = false;
window.autoWalk = 0;
window.autoRaid = true;
window.walkFrequency = 0;
window.allowWalk = false;
window.autoAttack = false;
window.autoArena = false;
window.hideMobs = false;
window.runOutOfMana = true;
window.alwaysTeleport = false;
window.forceExitBattle = false;
window.battleAttack = true;
window.showImmuneMobs = false;
window.autoExit = true;
window.updateActive = false;
window.onlyAttack = false;
window.refreshLastWalk = false;
window.onlyQuest = 0;
window.onlyBosses = 0;
window.totalExperience = 0;
window.totalGold = 0;
window.totalOrns = 0;
window.ignoreBerserk = true;
window.inBattle = false;
window.allowNextTarget = true;
window.currentUser = null;
window.battleUser = null;
window.battleEnemy = null;
window.lastBattleResult = null;
window.startBattleHpPercent = 0;
window.attackThisBattle = 0;
window.uneffectiveBattleAttempts = 0;
window.currentZoom = 1.0;
window.startPosition = null;
window.partyBattleMob = null;
window.raidsList = null;
window.currentSID = "";
window.currentVersion = "";
window.currentBotVersion = 2;
window.serverVersion = 1;
window.mouseTimer = null;
window.battleClicked = Date.now();
window.sessionStarted = Date.now();
window.lastWarning = Date.now();
window.lastWalk = Date.now();
window.lastBattle = Date.now();
window.lastUpdateAPI = 0;
window.battleInstanceTimestamp = Date.now();
window.lastAttackBattleInstance = window.battleInstanceTimestamp;
window.walkDelay = 10000;
window.attackOrder = ["Volley"];
window.spellToUse = ["summon chimera", "summon garm", "summon warg"];
window.availableSpells = null;
window.minBelow = 0;
window.maxAbove = 0;
window.battleToIgnore = [];
window.currentShopItems = [];
window.purchaseList = [];
window.codexMobList = ["Tower Guardian"];
window.blackMobList = [];
window.immuneMobs = [
    "Greater Demon", "Lost Pharaoh", "Lizarr Lord", "Ghost", "Gheist",
    "Spooky Ghost", "Ancient Mimic", "Orichalcum Golem", "Terrifying Ghost",
    "Knight Sirus", "Mighty Mimic", "Arisen Great Gazer"
];
window.mobsToIgnore = window.immuneMobs;
window.mouseUpEvent = document.createEvent("MouseEvents");
window.mouseUpEvent.initEvent("mouseup", true, true);
window.mouseDownEvent = document.createEvent("MouseEvents");
window.mouseDownEvent.initEvent("mousedown", true, true);
window.expBar = document.getElementById("expbar");

window.randomIntFromInterval = function(min, max) {
    return Math.floor(Math.random() * (max - min + 1) + min);
};

window.saveProfile = function() {
    localStorage.setItem('gigaConfig', JSON.stringify({
        alwaysTeleport: window.alwaysTeleport,
        removeInteraction: window.removeInteraction,
        removeAnimations: window.removeAnimations,
        removeTurul: window.removeTurul,
        removeFishing: window.removeFishing,
        removeRenderingRange: window.removeRenderingRange,
        citiesRangeAndSpeed: window.citiesRangeAndSpeed,
        autoExit: window.autoExit,
        runOutOfMana: window.runOutOfMana,
        maxAbove: window.maxAbove,
        minBelow: window.minBelow,
        showImmuneMobs: window.showImmuneMobs,
        ignoreBerserk: window.ignoreBerserk,
        onlyQuest: window.onlyQuest,
        onlyBosses: window.onlyBosses,
        alwaysAllowFlee: window.alwaysAllowFlee
    }));
};

window.loadProfile = function() {
    var config = localStorage.getItem('gigaConfig');
    if (config != null) {
        config = JSON.parse(config);
        window.alwaysTeleport = config.alwaysTeleport;
        window.removeInteraction = config.removeInteraction;
        window.removeAnimations = config.removeAnimations;
        window.removeTurul = config.removeTurul;
        window.removeFishing = config.removeFishing;
        window.removeRenderingRange = config.removeRenderingRange;
        window.citiesRangeAndSpeed = config.citiesRangeAndSpeed;
        window.autoExit = config.autoExit;
        window.runOutOfMana = config.runOutOfMana;
        window.maxAbove = config.maxAbove;
        window.minBelow = config.minBelow;
        window.showImmuneMobs = config.showImmuneMobs;
        window.ignoreBerserk = config.ignoreBerserk;
        window.onlyQuest = config.onlyQuest;
        window.onlyBosses = config.onlyBosses;
        window.alwaysAllowFlee = config.alwaysAllowFlee;
    }
};

window.purchaseCart = function() {
    var curPurchase = window.purchaseList.pop(0);
    if (curPurchase === undefined || curPurchase === null) return;
    if (curPurchase.buyItent != null) curPurchase.buyItent();
    else if (curPurchase.buyAll != null) curPurchase.buyAll();
    setTimeout(function(){ document.getElementsByClassName("buttons-flex")[0].children[1].click() }, 250);
    setTimeout(window.purchaseCart, window.randomIntFromInterval(1200, 2100));
};

window.loadProfile();
console.log("[GigaAethric] Globals loaded, profile restored");
"""
