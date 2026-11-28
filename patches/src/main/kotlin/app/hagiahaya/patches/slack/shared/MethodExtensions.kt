package app.hagiahaya.patches.slack.shared

import app.morphe.patcher.Fingerprint

internal const val SINGLE_CLASS = "Lio/reactivex/rxjava3/core/Single;"

/**
 * @return The reference to a method of the Single class of RxJava, with its real return type.
 * R8 changed the return types of its operators to the classes of the operators, which differ
 * between app versions, so the method is found by its declared name and parameter instead.
 */
internal fun singleMethod(name: String, parameterType: String): String {
    val method = Fingerprint(
        definingClass = SINGLE_CLASS,
        name = name,
        parameters = listOf(parameterType),
    ).originalMethod
    return "$SINGLE_CLASS->$name($parameterType)${method.returnType}"
}
