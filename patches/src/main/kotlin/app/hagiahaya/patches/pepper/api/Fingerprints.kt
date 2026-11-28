package app.hagiahaya.patches.pepper.api

import app.morphe.patcher.Fingerprint

/**
 * `RealCall.execute()` of OkHttp, which R8 obfuscated, except for the names of the methods of
 * `okhttp3.Call`. RealCall is created with `RealCall(client, originalRequest, forWebSocket)`.
 */
internal object RealCallExecuteFingerprint : Fingerprint(
    name = "execute",
    parameters = listOf(),
    strings = listOf("Already Executed"),
)

/**
 * `RealCall(client, originalRequest, forWebSocket)`. Not unique across the whole app, so always
 * match it within the class [RealCallExecuteFingerprint] already found, with [match].
 */
internal object RealCallConstructorFingerprint : Fingerprint(
    name = "<init>",
    parameters = listOf("L", "L", "Z"),
)

/**
 * Constructor kotlinx.serialization creates the responses of the REST API with:
 * `ApiSuccessRepresentation(seenFields, data, additionalData, messages, marker)`.
 */
internal object ApiSuccessDeserializationConstructorFingerprint : Fingerprint(
    definingClass = "Lcom/pepper/network/apirepresentation/ApiSuccessRepresentation;",
    name = "<init>",
    custom = { method, _ -> method.parameterTypes.firstOrNull() == "I" },
)
