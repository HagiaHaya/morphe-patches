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
 * not applying the app's custom map style: the style is never reloaded, so the freed-layer path is
 * never reached. The map keeps MicroG-RE's default style; nothing else about the map changes. The
 * app sets the style through a single Maps-library proxy method, so skipping that method covers
 * every map in the app.
 */
@Suppress("unused")
val fixMapCrashPatch = patch(
    name = "Fix map crash",
    description = "Stops the app from applying its own map style, which crashes the MicroG-RE map " +
        "renderer when a map that also has a tile overlay reloads its style, such as the map shown " +
        "when opening Schedules. The map then keeps MicroG-RE's default style. Only the look of the " +
        "map changes, and it is needed only because the maps are drawn by MicroG-RE.",
    default = true
) {
    compatibleWith(COMPATIBILITY_JAKDOJADE)

    // The crash is in MicroG-RE's renderer, which only draws the maps once the GmsCore support patch
    // routes the Google Maps SDK to it.
    dependsOn(gmsCoreSupportPatch)

    execute {
        SetMapStyleFingerprint.method.returnEarly()
    }
}
