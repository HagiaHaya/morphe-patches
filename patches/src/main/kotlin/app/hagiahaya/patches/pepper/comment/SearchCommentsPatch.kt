package app.hagiahaya.patches.pepper.comment

import app.hagiahaya.patches.pepper.api.pepperApiPatch
import app.hagiahaya.patches.pepper.deal.addDealMenuItem
import app.hagiahaya.patches.shared.Constants.COMPATIBILITY_PEPPER
import app.hagiahaya.patches.shared.requireExtensionMethods
import app.morphe.patcher.patch.document
import app.morphe.patcher.patch.patch

private const val EXTENSION_CLASS = "Lapp/hagiahaya/extension/pepper/CommentSearchPatch;"

private const val SEARCH_ACTIVITY = "app.hagiahaya.extension.pepper.CommentSearchActivity"

private val searchCommentsResourcePatch = patch {
    execute {
        document("AndroidManifest.xml").use { document ->
            document.getElementsByTagName("application").item(0).appendChild(
                document.createElement("activity").apply {
                    setAttribute("android:name", SEARCH_ACTIVITY)
                    setAttribute("android:exported", "false")
                }
            )
        }
    }
}

@Suppress("unused")
val searchCommentsPatch = patch(
    name = "Search comments",
    description = "Adds \"Search comments\" to the menu of a deal, which loads all its comments and replies, " +
        "and finds the ones with the words entered.",
    default = true
) {
    compatibleWith(COMPATIBILITY_PEPPER)

    dependsOn(pepperApiPatch, searchCommentsResourcePatch)

    extendWith("extensions/extension.mpe")

    execute {
        requireExtensionMethods(EXTENSION_CLASS, "addMenuItem", "onMenuItemSelected")

        addDealMenuItem(EXTENSION_CLASS)
    }
}
