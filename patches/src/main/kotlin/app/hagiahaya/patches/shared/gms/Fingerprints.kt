package app.hagiahaya.patches.shared.gms

import app.morphe.patcher.Fingerprint
import app.morphe.patcher.fieldAccess
import app.morphe.patcher.string

/**
 * isGooglePlayServicesAvailable(Context, int) of the Google Play services library, which also
 * verifies that Google Play services is signed by Google, in apps that obfuscate the library,
 * such as Slack, Wykop.pl and Jakdojade.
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
 * The same method in apps that keep the class names of the library, such as Pepper and Happy Color,
 * whose version of the library has none of the strings above in it.
 */
internal object GooglePlayServicesUtilLightAvailabilityFingerprint : Fingerprint(
    definingClass = "Lcom/google/android/gms/common/GooglePlayServicesUtilLight;",
    name = "isGooglePlayServicesAvailable",
    returnType = "I",
    parameters = listOf("Landroid/content/Context;", "I"),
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
    definingClass = EXTENSION_CLASS,
    name = "getOriginalCertificateHash",
    returnType = "Ljava/lang/String;",
    parameters = listOf(),
)

/**
 * isAvailableOnDevice() of the Credential Manager provider of the Android framework.
 *
 * Apps that sign in with Google through Credential Manager use this provider on
 * Android 14 and newer. It hands the request to the credential service of the system,
 * which asks Google Play services directly instead of going through the Google Play services
 * library of the app, so GmsCore never gets the request. The method name is kept, as
 * Credential Manager loads its providers by reflection.
 */
internal object FrameworkCredentialProviderAvailabilityFingerprint : Fingerprint(
    name = "isAvailableOnDevice",
    returnType = "Z",
    parameters = listOf(),
    filters = listOf(
        fieldAccess(definingClass = "this", type = "Landroid/credentials/CredentialManager;"),
    )
)
