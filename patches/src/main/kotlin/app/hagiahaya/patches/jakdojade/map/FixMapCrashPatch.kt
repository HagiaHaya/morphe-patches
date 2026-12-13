package app.hagiahaya.patches.jakdojade.map

import app.hagiahaya.patches.jakdojade.gms.gmsCoreSupportPatch
import app.hagiahaya.patches.shared.Constants.COMPATIBILITY_JAKDOJADE
import app.morphe.patcher.patch.patch
import app.morphe.patcher.util.returnEarly

/**
 * MicroG-RE draws the maps of the patched app (the Google Maps SDK is routed to it by the GmsCore
 * support patch). Its MapLibre-based renderer has a use-after-free: when a map that also has a tile
 * overlay reloads its style, GoogleMapImpl.reorderTileOverlays() reads the id of an annotation
 * layer whose native peer the style reload already freed, which crashes the whole app with a native
 * SIGSEGV in libmapbox-gl. The app triggers it by applying its own map style on the Schedules map,
 * which has a tile overlay, so opening Schedules crashes the app.
 *
 * No app patch can change MicroG-RE's renderer, so this works around the crash from the app side by
 * not reloading the map style after the map has content: it skips both of the app's calls that make
 * MicroG-RE reload the style, setMapStyle(options) and setMapType(type). MicroG-RE draws its normal
 * base style either way (map type NONE and NORMAL use the same style), so the map still works; only
 * a custom style or a non-default map type no longer takes effect. The app sends both through single
 * Maps-library proxy methods, so returning from them early covers every map in the app.
 */
@Suppress("unused")
val fixMapCrashPatch = patch(
    name = "Fix map crash",
    description = "Stops the app from changing the map style or the map type, which makes the " +
        "MicroG-RE map renderer reload the style and crash when the map also has a tile overlay, " +
        "such as the map shown when opening Schedules. The map then keeps MicroG-RE's normal style. " +
        "Only the look of the map changes, and it is needed only because the maps are drawn by " +
        "MicroG-RE.",
    default = true
) {
    compatibleWith(COMPATIBILITY_JAKDOJADE)

    // The crash is in MicroG-RE's renderer, which only draws the maps once the GmsCore support patch
    // routes the Google Maps SDK to it.
    dependsOn(gmsCoreSupportPatch)

    execute {
        // Both setMapStyle and setMapType make MicroG-RE reload the map style; once the map has
        // annotations the reload frees their native layers and the reorderTileOverlays() that runs
        // after it reads a freed layer, crashing the app (opening Schedules does this). Skipping both
        // means the style is never reloaded, so the freed-layer path is never reached.
        SetMapStyleFingerprint.method.returnEarly()
        SetMapTypeFingerprint.method.returnEarly()
    }
}
