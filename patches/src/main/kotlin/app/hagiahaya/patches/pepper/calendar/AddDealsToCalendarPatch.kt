package app.hagiahaya.patches.pepper.calendar

import app.morphe.patcher.patch.bytecodePatch
import app.hagiahaya.patches.pepper.api.processApiResponseData
import app.hagiahaya.patches.pepper.deal.addDealMenuItem
import app.hagiahaya.patches.shared.Constants.COMPATIBILITY_PEPPER
import app.hagiahaya.patches.shared.requireExtensionMethods

private const val EXTENSION_CLASS = "Lapp/hagiahaya/extension/pepper/DealCalendarPatch;"

@Suppress("unused")
val addDealsToCalendarPatch = bytecodePatch(
    name = "Add deals to calendar",
    description = "Adds \"Add to calendar\" to the menu of a deal, which creates an event when the deal " +
        "starts, or before it expires.",
    default = true
) {
    compatibleWith(COMPATIBILITY_PEPPER)

    extendWith("extensions/extension.mpe")

    execute {
        requireExtensionMethods(EXTENSION_CLASS, "rememberDeal", "addMenuItem", "onMenuItemSelected")

        // Keep the details of the deals the app loads, as the screen of a deal only knows its ID.
        processApiResponseData("$EXTENSION_CLASS->rememberDeal")

        addDealMenuItem(EXTENSION_CLASS)
    }
}
