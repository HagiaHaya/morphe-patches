package app.hagiahaya.patches.wykop.gms

import app.morphe.patcher.Fingerprint
import app.morphe.patcher.patch.classDefBy

private const val MAIN_ACTIVITY_CLASS = "Lpl/wykop/droid/MainActivity;"

/**
 * The main activity is a Flutter activity that does not override onCreate(),
 * so the onCreate() of the Flutter activity it extends, whose name is obfuscated, is patched instead.
 */
internal object FlutterActivityOnCreateFingerprint : Fingerprint(
    definingClass = { classDefBy(MAIN_ACTIVITY_CLASS).superclass!! },
    name = "onCreate",
    returnType = "V",
    parameters = listOf("Landroid/os/Bundle;"),
)
