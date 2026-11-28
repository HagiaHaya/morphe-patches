package app.hagiahaya.patches.pepper.tracking

import app.morphe.patcher.Fingerprint
import app.morphe.patcher.string

/**
 * Derives the device ID, which the app sends with each request and registers the device with:
 * `md5(Settings.Secure.ANDROID_ID ?: Build.SERIAL)`.
 */
internal object DeviceIdFingerprint : Fingerprint(
    returnType = "Ljava/lang/String;",
    parameters = listOf("Landroid/content/ContentResolver;"),
    filters = listOf(
        string("android_id"),
        string("MD5"),
    ),
)

/**
 * `ListenableWorker.Result.Success.toString()` of WorkManager, which R8 obfuscated.
 */
internal object WorkerResultSuccessToStringFingerprint : Fingerprint(
    name = "toString",
    strings = listOf("Success {mOutputData="),
)

/**
 * Sets the address of the Iterable API, which sends marketing events and messages.
 */
internal object IterableApiUrlFingerprint : Fingerprint(
    filters = listOf(string("https://api.iterable.com/api/")),
)

/**
 * `RealCall.execute()` and `RealCall.enqueue(Callback)`, which both check "Already Executed"
 * before starting the call, in the class [app.hagiahaya.patches.pepper.api.RealCallExecuteFingerprint]
 * already found. Not unique across the whole app, so always match it within that class, with
 * [matchAll].
 */
internal object RealCallStartFingerprint : Fingerprint(
    strings = listOf("Already Executed"),
)
