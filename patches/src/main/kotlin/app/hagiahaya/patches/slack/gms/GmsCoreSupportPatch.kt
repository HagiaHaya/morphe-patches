/*
 * Based on the GmsCore support patch of Morphe Patches, changed for Slack.
 * https://github.com/MorpheApp/morphe-patches
 *
 * See the included NOTICE file for GPLv3 Section 7 terms that apply to this code.
 */

package app.hagiahaya.patches.slack.gms

import app.hagiahaya.patches.shared.Constants.COMPATIBILITY_SLACK
import app.hagiahaya.patches.shared.gms.FrameworkCredentialProviderAvailabilityFingerprint
import app.hagiahaya.patches.shared.gms.GooglePlayServicesAvailabilityFingerprint
import app.hagiahaya.patches.shared.gms.gmsCoreSupportResourcePatch
import app.hagiahaya.patches.shared.gms.resetPushRegistration
import app.hagiahaya.patches.shared.gms.spoofFirebaseCertificate
import app.hagiahaya.patches.shared.gms.useGmsCore
import app.hagiahaya.patches.shared.requireExtensionMethods
import app.morphe.patcher.extensions.InstructionExtensions.addInstruction
import app.morphe.patcher.extensions.InstructionExtensions.replaceInstruction
import app.morphe.patcher.patch.patch
import app.morphe.patcher.util.returnEarly
import com.android.tools.smali.dexlib2.iface.instruction.OneRegisterInstruction

/**
 * SHA-1 of the certificate the original app is signed with, the app signing key of Google Play.
 */
private const val ORIGINAL_SIGNATURE = "c2a4e59ef0ab8081c671b28d89a8586647b5bf3e"

private const val ANDROID_13_SDK_INT = 33

private const val EXTENSION_CLASS = "Lapp/hagiahaya/extension/slack/GmsCoreSupportPatch;"

@Suppress("unused")
val gmsCoreSupportPatch = patch(
    name = "GmsCore support",
    description = "Allows signing in with Google and receiving notifications " +
        "by using MicroG-RE instead of Google Play services.",
    default = true
) {
    compatibleWith(COMPATIBILITY_SLACK)

    dependsOn(gmsCoreSupportResourcePatch(COMPATIBILITY_SLACK.packageName!!, ORIGINAL_SIGNATURE))

    extendWith("extensions/extension.mpe")

    execute {
        requireExtensionMethods(EXTENSION_CLASS, "checkGmsCore", "resetPushRegistration")

        useGmsCore(GooglePlayServicesAvailabilityFingerprint)

        // Report the provider of the Android framework as unavailable, so Credential Manager
        // signs in with Google through its Google Play services provider, which GmsCore handles.
        FrameworkCredentialProviderAvailabilityFingerprint.method.returnEarly(false)

        // Read the response of GmsCore in the format of Android 13, which it answers with.
        HandleGetCredentialResponseFingerprint.let {
            val sdkInt = it.instructionMatches[1]
            val register = sdkInt.getInstruction<OneRegisterInstruction>().registerA

            it.method.replaceInstruction(sdkInt.index, "const/16 v$register, $ANDROID_13_SDK_INT")
        }

        spoofFirebaseCertificate(ORIGINAL_SIGNATURE)

        // Early builds of Slack patched without GmsCore support got their push token from Google Play services.
        resetPushRegistration(EXTENSION_CLASS)

        // Ask to install GmsCore if it is missing, on the first screen shown signed out or in.
        listOf(AppLandingActivityOnCreateFingerprint, MainActivityOnCreateFingerprint).forEach {
            it.method.addInstruction(
                0,
                "invoke-static/range { p0 .. p0 }, $EXTENSION_CLASS->checkGmsCore(Landroid/app/Activity;)V"
            )
        }
    }
}
