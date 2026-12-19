package app.hagiahaya.patches.aethric

import app.hagiahaya.patches.shared.Constants
import app.morphe.patcher.Fingerprint
import app.morphe.patcher.patch.listApkEntries
import app.morphe.patcher.patch.patch
import app.morphe.patcher.patch.resourceFile
import app.morphe.patcher.patch.resourceXml
import app.morphe.patcher.util.returnEarly
import java.util.logging.Logger

private const val SIGNATURE_CHECK_CLASS = "Lcom/pairip/SignatureCheck;"
private const val LICENSE_CLIENT_CLASS = "Lcom/pairip/licensecheck/LicenseClient;"
private const val PAIRIP_LIB_PATH = "lib/arm64-v8a/libpairipcore.so"

private object PairipBypassResources

/**
 * Compares the signature of the installed APK with the one of the original Play build and throws
 * when the APK was signed with another key.
 */
internal object SignatureCheckFingerprint : Fingerprint(
    definingClass = SIGNATURE_CHECK_CLASS,
    name = "verifyIntegrity",
    parameters = listOf("Landroid/content/Context;"),
    returnType = "V",
    isStatic = true,
)

/**
 * Connects to the Play licensing service and shows the PairIP license activity when the app was
 * not installed from Play.
 */
internal object LicenseCheckFingerprint : Fingerprint(
    definingClass = LICENSE_CLIENT_CLASS,
    name = "checkLicense",
    parameters = listOf("Landroid/content/Context;"),
    returnType = "V",
    isStatic = true,
)

/**
 * PairIP wraps the original Application, checks the APK signature and the Play license, and runs
 * some app methods from a native VM whose bytecode is stored in the APK assets.
 *
 * The signature and license checks are bypassed here while the VM is left intact, so the
 * virtualized methods keep running. The VM needs `libpairipcore.so`, which Play ships in the
 * arm64-v8a config split; it is added when the APK is patched without its split.
 */
@Suppress("unused")
val pairipBypassPatch = patch(
    name = "PairIP bypass",
    description = "Bypasses the PairIP signature and Play licensing checks so the modified APK " +
        "starts without a Play Store license.",
    default = true,
) {
    compatibleWith(Constants.COMPATIBILITY_AETHRIC)

    execute {
        val logger = Logger.getLogger("PairIPBypass")

        SignatureCheckFingerprint.method.returnEarly()
        logger.info("Bypassed the PairIP signature check")

        LicenseCheckFingerprint.method.returnEarly()
        logger.info("Bypassed the PairIP license check")

        if (PAIRIP_LIB_PATH !in listApkEntries("lib/arm64-v8a/")) {
            val resource = PairipBypassResources::class.java
                .getResourceAsStream("/aethric/libpairipcore.so")
                ?: error("Missing bundled libpairipcore.so")
            val lib = resourceFile(PAIRIP_LIB_PATH, copy = false)
            lib.parentFile.mkdirs()
            resource.use { lib.writeBytes(it.readBytes()) }
            // Added files are compressed. Let the installer extract the library, as the manifest
            // requires uncompressed page-aligned libraries otherwise.
            resourceXml("AndroidManifest.xml").use { xml ->
                xml.root.children("application").first()
                    .setAttribute("android:extractNativeLibs", "true")
            }
            logger.info("Added $PAIRIP_LIB_PATH")
        }
    }
}
