package app.hagiahaya.patches.jakdojade.gms

import app.morphe.patcher.Fingerprint
import app.morphe.patcher.string

/**
 * onCreate() of the launcher activity, where the check that asks to install GmsCore is injected.
 * The activity is the MAIN/LAUNCHER entry of the app and keeps its name across releases.
 */
internal object SplashScreenActivityOnCreateFingerprint : Fingerprint(
    definingClass = "Lcom/citynav/jakdojade/pl/android/SplashScreenActivity;",
    name = "onCreate",
    returnType = "V",
    parameters = listOf("Landroid/os/Bundle;"),
)

/**
 * isGooglePlayServicesAvailable(Context, int) of the Google Play services library, which also verifies
 * that Google Play services is signed by Google. The app obfuscates the names of the library.
 */
internal object GooglePlayServicesAvailabilityFingerprint : Fingerprint(
    returnType = "I",
    parameters = listOf("Landroid/content/Context;", "I"),
    filters = listOf(
        string("MetadataValueReader"),
        string("This should never happen."),
    ),
)

/**
 * Initializes Firebase when the app starts, before the application is created.
 */
internal object FirebaseInitProviderOnCreateFingerprint : Fingerprint(
    definingClass = "Lcom/google/firebase/provider/FirebaseInitProvider;",
    name = "onCreate",
    returnType = "Z",
    parameters = listOf(),
)

/**
 * The methods of the Firebase libraries that name the header in which Firebase sends the SHA-1 of
 * the certificate of the app to Google. Used with matchAll(), as several libraries send it.
 */
internal object AndroidCertHeaderFingerprint : Fingerprint(
    filters = listOf(
        string(ANDROID_CERT_HEADER),
    ),
)

/**
 * getOriginalCertificateHash() of the extension, which the patch makes return the SHA-1 of the
 * certificate of the original app.
 */
internal object GetOriginalCertificateHashFingerprint : Fingerprint(
    definingClass = "Lapp/hagiahaya/extension/jakdojade/GmsCoreSupportPatch;",
    name = "getOriginalCertificateHash",
    returnType = "Ljava/lang/String;",
    parameters = listOf(),
)
