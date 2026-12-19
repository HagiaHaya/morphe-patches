package app.hagiahaya.patches.pixelart.premium

import app.hagiahaya.patches.shared.Constants.COMPATIBILITY_PIXEL_ART
import app.morphe.patcher.patch.PatchException
import app.morphe.patcher.patch.patch
import app.morphe.patcher.patch.resourceFile

private const val LIBIL2CPP_PATH = "lib/armeabi-v7a/libil2cpp.so"

/**
 * Prologue of IAPWrapper.get_Subscribed() in libil2cpp.so of Pixel Art 10.10.0 (il2cpp
 * metadata v39). Forty bytes: the function's push/frame-setup plus the unique "bl <lazy init>"
 * whose PC-relative displacement makes the sequence occur exactly once in the binary.
 *
 * The first eight bytes of this prologue are overwritten by SUBSCRIBED_RETURN_TRUE so the
 * function returns true before running any of its real body.
 */
private val SUBSCRIBED_PROLOGUE_SIGNATURE = intArrayOf(
    // push {r4, r5, r6, lr}
    0x70, 0x40, 0x2d, 0xe9,
    // ldr r5, [pc, #0xd0]
    0xd0, 0x50, 0x9f, 0xe5,
    // mov r4, r0
    0x00, 0x40, 0xa0, 0xe1,
    // add r5, pc, r5
    0x05, 0x50, 0x8f, 0xe0,
    // ldrb r0, [r5]
    0x00, 0x00, 0xd5, 0xe5,
    // cmp r0, #0
    0x00, 0x00, 0x50, 0xe3,
    // bne +0x10 (skip lazy init if already done)
    0x04, 0x00, 0x00, 0x1a,
    // ldr r0, [pc, #0xbc]
    0xbc, 0x00, 0x9f, 0xe5,
    // ldr r0, [pc, r0]
    0x00, 0x00, 0x9f, 0xe7,
    // bl <lazy init routine> (unique PC-relative displacement)
    0xa7, 0xad, 0xf7, 0xeb,
).map { it.toByte() }.toByteArray()

/**
 * ARM 32-bit return-true stub.
 *
 *   mov r0, #1    ; 01 00 a0 e3
 *   bx  lr        ; 1e ff 2f e1
 */
private val RETURN_TRUE_STUB = intArrayOf(
    0x01, 0x00, 0xa0, 0xe3,
    0x1e, 0xff, 0x2f, 0xe1,
).map { it.toByte() }.toByteArray()

/**
 * Pixel Art is a Unity il2cpp game whose paid features (removing ads, the premium pictures and
 * book pages, the no-watermark export and so on) are all gated behind one state in the game's
 * C# code: IAPWrapper.get_NoAds / IAPWrapper.get_Subscribed. get_NoAds is just a tail-call
 * trampoline to get_Subscribed, so patching get_Subscribed to always return true propagates
 * through every caller.
 *
 * Fingerprints only find methods of the bytecode, so the native C# body is found by its bytes,
 * and the patch fails if the signature is not present exactly once. The signature is 40 bytes of
 * the function's prologue, ending with the unique "bl <lazy-init>" whose PC-relative displacement
 * depends on the function's own position in the binary. Only the first 8 bytes are overwritten,
 * with "mov r0, #1 ; bx lr": the rest of the function body is left untouched (now dead code).
 *
 * The APK only ships lib/armeabi-v7a/libil2cpp.so, so the patch is 32-bit ARM only.
 */
@Suppress("unused")
val unlockPremiumPatch = patch(
    name = "Unlock premium",
    description = "Unlocks every premium feature of the game (premium pictures and books, " +
        "no-ads state, trial perks) by making IAPWrapper.get_Subscribed return true in " +
        "libil2cpp.so. 32-bit ARM builds only.",
    default = true
) {
    compatibleWith(COMPATIBILITY_PIXEL_ART)

    execute {
        val libil2cpp = resourceFile(LIBIL2CPP_PATH)
        if (!libil2cpp.exists()) {
            throw PatchException("$LIBIL2CPP_PATH not found. This patch supports armeabi-v7a builds only.")
        }

        val bytes = libil2cpp.readBytes()
        val index = bytes.indexOf(SUBSCRIBED_PROLOGUE_SIGNATURE)
        if (index == -1) {
            throw PatchException(
                "IAPWrapper.get_Subscribed prologue not found in $LIBIL2CPP_PATH. Unsupported app version."
            )
        }
        if (bytes.indexOf(SUBSCRIBED_PROLOGUE_SIGNATURE, index + 1) != -1) {
            throw PatchException("IAPWrapper.get_Subscribed prologue signature is not unique in $LIBIL2CPP_PATH.")
        }

        RETURN_TRUE_STUB.copyInto(bytes, index)
        libil2cpp.writeBytes(bytes)
    }
}

private fun ByteArray.indexOf(pattern: ByteArray, from: Int = 0): Int {
    outer@ for (i in from..size - pattern.size) {
        for (j in pattern.indices) {
            if (this[i + j] != pattern[j]) continue@outer
        }
        return i
    }
    return -1
}
