package app.hagiahaya.patches.slack.history

import app.hagiahaya.patches.shared.Constants.COMPATIBILITY_SLACK
import app.hagiahaya.patches.shared.requireExtensionMethods
import app.hagiahaya.patches.shared.wrapMethod
import app.hagiahaya.patches.slack.settings.addPatchedFeature
import app.hagiahaya.patches.slack.settings.settingsPatch
import app.hagiahaya.patches.slack.shared.SINGLE_CLASS
import app.hagiahaya.patches.slack.shared.SlackAppOnCreateFingerprint
import app.hagiahaya.patches.slack.shared.singleMethod
import app.morphe.patcher.StringComparisonType
import app.morphe.patcher.extensions.InstructionExtensions.addInstruction
import app.morphe.patcher.extensions.InstructionExtensions.getInstruction
import app.morphe.patcher.patch.PatchException
import app.morphe.patcher.patch.classDefBy
import app.morphe.patcher.patch.packageMetadata
import app.morphe.patcher.patch.patch
import app.morphe.patcher.patch.resourceFile
import app.morphe.patcher.patch.resourceXml
import app.morphe.patcher.string
import app.morphe.patcher.util.matchAllMethodIndicesForEach
import app.morphe.patcher.util.proxy.mutableTypes.MutableMethod
import com.android.tools.smali.dexlib2.AccessFlags
import com.android.tools.smali.dexlib2.Opcode
import com.android.tools.smali.dexlib2.iface.instruction.FiveRegisterInstruction
import com.android.tools.smali.dexlib2.iface.instruction.OneRegisterInstruction
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction
import com.android.tools.smali.dexlib2.iface.instruction.RegisterRangeInstruction
import com.android.tools.smali.dexlib2.iface.reference.MethodReference

private const val EXTENSION_CLASS = "Lapp/hagiahaya/extension/slack/KeepMessageHistoryPatch;"

private const val ARCHIVE_ACTIVITY = "app.hagiahaya.extension.slack.MessageArchiveActivity"

private const val ARCHIVE_SEARCH_ACTIVITY = "app.hagiahaya.extension.slack.MessageArchiveSearchActivity"

private const val JSON_INFLATER_CLASS = "Lslack/commons/json/JsonInflater;"

private const val SHORTCUT_BACKGROUND_COLOR = "hagiahaya_shortcut_background"

/**
 * How many instructions before loading the SQL of a statement the lambda binding it is looked for.
 */
private const val BINDER_SEARCH_DISTANCE = 10

private val messageArchiveShortcutPatch = patch {
    execute {
        resourceXml("res/values/colors.xml").use { colors ->
            colors.root.appendChild("color") {
                setAttribute("name", SHORTCUT_BACKGROUND_COLOR)
                text = "#4A154B"
            }
        }

        /**
         * Adds a screen of the extension and a shortcut to it to the app icon,
         * with an icon of Slack in white on the aubergine of the app icon.
         */
        fun addScreen(activity: String, id: String, label: String, slackIcon: String) {
            resourceXml("AndroidManifest.xml").use { manifest ->
                manifest.root.children("application").single().appendChild("activity") {
                    setAttribute("android:name", activity)
                    setAttribute("android:label", "@string/$id")
                    setAttribute("android:exported", "false")
                }
            }

            resourceXml("res/values/strings.xml").use { strings ->
                strings.root.appendChild("string") {
                    setAttribute("name", id)
                    text = label
                }
            }

            val icon = "${id}_shortcut"
            resourceFile("res/drawable/$slackIcon.xml").copyTo(resourceFile("res/drawable/${icon}_foreground.xml"), overwrite = true)
            resourceXml("res/drawable/${icon}_foreground.xml").use { foreground ->
                foreground.elements("path").forEach { it.setAttribute("android:fillColor", "#FFFFFF") }
            }
            resourceFile("res/drawable/$icon.xml").writeText(
                """
                <?xml version="1.0" encoding="utf-8"?>
                <adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
                    <background android:drawable="@color/$SHORTCUT_BACKGROUND_COLOR" />
                    <foreground>
                        <inset android:drawable="@drawable/${icon}_foreground" android:inset="34%" />
                    </foreground>
                </adaptive-icon>
                """.trimIndent()
            )

            // Long pressing the app icon offers the screen.
            resourceXml("res/xml/shortcut.xml").use { shortcuts ->
                shortcuts.root.appendChild("shortcut") {
                    setAttribute("android:shortcutId", id)
                    setAttribute("android:enabled", "true")
                    setAttribute("android:icon", "@drawable/$icon")
                    setAttribute("android:shortcutShortLabel", "@string/$id")
                    appendChild("intent") {
                        setAttribute("android:action", "android.intent.action.VIEW")
                        setAttribute("android:targetPackage", packageMetadata.packageName)
                        setAttribute("android:targetClass", activity)
                    }
                }
            }
        }

        addScreen(ARCHIVE_ACTIVITY, "hagiahaya_message_archive", "Message archive", "history")
        addScreen(ARCHIVE_SEARCH_ACTIVITY, "hagiahaya_message_archive_search", "Search archive", "search")
    }
}

/**
 * Calls the extension method [hookName] with the leading arguments of the lambda that binds
 * [statement], everywhere it is created.
 */
private fun hookCacheStatement(statement: CacheStatement, hookName: String) {
    val parameters = statement.binderParameters
    val registerCount = parameters.sumOf { if (it == "J" || it == "D") 2L else 1L }.toInt()
    // Classes of the app are passed as objects, which the extension cannot name.
    val hookParameters = parameters.joinToString("") {
        if (it.startsWith("L") && !it.startsWith("Ljava/")) "Ljava/lang/Object;" else it
    }

    // Every place the SQL of the statement is loaded, found across the whole app with a single
    // string filter, instead of a hand search of candidate classes and their methods.
    val sqlLoads = mutableListOf<Pair<MutableMethod, Int>>()
    string(statement.sqlPrefix, StringComparisonType.STARTS_WITH).matchAllMethodIndicesForEach(
        requireMatches = false
    ) { sqlIndex -> sqlLoads.add(this to sqlIndex) }

    var hooked = 0
    sqlLoads.groupBy({ it.first }, { it.second }).forEach { (method, sqlIndices) ->
        // The lambda is created a few instructions before the SQL is loaded. This is a short,
        // bounded scan for the one instruction matching a known constructor signature right
        // before an already found instruction, not a search for code to patch: the method and
        // the place to hook were already found above, by the SQL string.
        val binderIndices = sqlIndices.map { sqlIndex ->
            (sqlIndex - 1 downTo maxOf(0, sqlIndex - BINDER_SEARCH_DISTANCE)).firstOrNull { index ->
                val instruction = method.getInstruction(index)
                val constructor = (instruction as? ReferenceInstruction)?.reference as? MethodReference
                (instruction.opcode == Opcode.INVOKE_DIRECT || instruction.opcode == Opcode.INVOKE_DIRECT_RANGE) &&
                    constructor?.name == "<init>" &&
                    constructor.parameterTypes.take(parameters.size).map(CharSequence::toString) == parameters
            } ?: throw PatchException("Could not find the arguments of \"${statement.sqlPrefix}\" in $method")
        }

        // From the last, so the indices of the others stay valid.
        binderIndices.distinct().sortedDescending().forEach { index ->
            // The first register is the lambda being created.
            val invoke = when (val binder = method.getInstruction(index)) {
                is RegisterRangeInstruction -> {
                    val firstArgument = binder.startRegister + 1
                    "invoke-static/range { v$firstArgument .. v${firstArgument + registerCount - 1} }"
                }
                is FiveRegisterInstruction -> listOf(binder.registerD, binder.registerE, binder.registerF, binder.registerG)
                    .take(registerCount)
                    .joinToString(prefix = "invoke-static { ", postfix = " }") { "v$it" }
                else -> throw PatchException("Unexpected binder of \"${statement.sqlPrefix}\" in $method")
            }
            method.addInstruction(index, "$invoke, $EXTENSION_CLASS->$hookName($hookParameters)V")
            hooked++
        }
    }

    if (hooked == 0) throw PatchException("Could not find where \"${statement.sqlPrefix}\" is run")
}

/**
 * @return The field of [fieldType] of [classType], for a field this patch reads or writes that
 * the target method does not access itself, so there is no instruction to find it from. The
 * class itself is already known, so this is a lookup of one of its own fields, not a search
 * for code to patch.
 */
private fun fieldOfType(classType: String, fieldType: String) =
    classDefBy(classType).fields.singleOrNull { it.type == fieldType }
        ?: throw IllegalStateException("Could not find the $fieldType field of $classType")

@Suppress("unused")
val keepMessageHistoryPatch = patch(
    name = "Keep message history",
    description = "Keeps a copy of the messages Slack loads on the device, and shows the copies " +
        "where the server hides older messages, such as after 90 days on the free plan. " +
        "Only the messages loaded while the patched app is used are kept. " +
        "Long press the app icon and choose \"Search archive\" to search the copies, " +
        "or \"Message archive\" to turn it off, export or delete them.",
    default = true
) {
    compatibleWith(COMPATIBILITY_SLACK)

    dependsOn(messageArchiveShortcutPatch, settingsPatch)

    execute {
        requireExtensionMethods(
            EXTENSION_CLASS,
            "initialize",
            "onMessageInserted",
            "onMessageInsertedIfAbsent",
            "onMessageUpdated",
            "onThreadMessageInserted",
            "onThreadMessageUpdated",
            "onMessageDeleted",
            "getArchivedHistory",
            "getHistoryMapper",
            "addArchivedReplies",
        )
        addPatchedFeature("keepMessageHistory")

        SlackAppOnCreateFingerprint.method.addInstruction(
            0,
            "invoke-static/range { p0 .. p0 }, $EXTENSION_CLASS->initialize(Landroid/content/Context;)V"
        )

        // region Archive the messages Slack caches.

        // The arguments are passed on as they are, from local_id to message_json.
        hookCacheStatement(insertMessageStatement, "onMessageInserted")
        hookCacheStatement(insertOrIgnoreMessageStatement, "onMessageInsertedIfAbsent")
        // From ts to message_blob.
        hookCacheStatement(insertThreadMessageStatement, "onThreadMessageInserted")
        // From ts to local_id.
        hookCacheStatement(updateMessageStatement, "onMessageUpdated")
        // From message_blob to local_id.
        hookCacheStatement(updateThreadMessageBlobStatement, "onThreadMessageUpdated")

        RemoveMessageEventFingerprint.let { fingerprint ->
            val (getChannel, getDeletedTs) = fingerprint.instructionMatches
            fingerprint.method.apply {
                // The results are moved into registers right after the calls.
                val channelRegister = getInstruction<OneRegisterInstruction>(getChannel.index + 1).registerA
                val deletedTsIndex = getDeletedTs.index + 1
                val deletedTsRegister = getInstruction<OneRegisterInstruction>(deletedTsIndex).registerA

                addInstruction(
                    deletedTsIndex + 1,
                    "invoke-static { v$channelRegister, v$deletedTsRegister }, " +
                        "$EXTENSION_CLASS->onMessageDeleted(Ljava/lang/String;Ljava/lang/String;)V"
                )
            }
        }

        // endregion

        // region Show archived messages where the server hides them.

        ConversationHistoryFingerprint.let { fingerprint ->
            val method = fingerprint.method
            val jsonInflater = fieldOfType(method.definingClass, JSON_INFLATER_CLASS)
            val historyWithoutArchive = "historyWithoutArchive"

            // Registers: v0, v1, p0 (this), p1 (request), p2 (trace context), p3 (background).
            // A whole wrapper method, instead of a hook at this method's existing instructions,
            // is used here on purpose: a page already in the archive must be answered without
            // running the original request at all, and the message logger patch may already
            // have wrapped "history" too, so calling through to whatever it currently resolves
            // to and mapping its single Single result composes both patches correctly.
            fingerprint.classDef.wrapMethod(
                method,
                historyWithoutArchive,
                registerCount = 6,
                """
                    iget-object v0, p0, ${method.definingClass}->${jsonInflater.name}:$JSON_INFLATER_CLASS

                    # Answer the request for a page of the archive without sending it.
                    invoke-static { v0, p1 }, $EXTENSION_CLASS->getArchivedHistory($JSON_INFLATER_CLASS$CONVERSATION_REQUEST_CLASS)Lslack/services/api/conversations/MsgHistory;
                    move-result-object v1
                    if-eqz v1, :send
                    invoke-static { v1 }, ${singleMethod("just", "Ljava/lang/Object;")}
                    move-result-object v1
                    return-object v1

                    :send
                    invoke-virtual { p0, p1, p2, p3 }, ${method.definingClass}->$historyWithoutArchive(${CONVERSATION_REQUEST_CLASS}Lslack/telemetry/tracing/TraceContext;Z)$SINGLE_CLASS
                    move-result-object v1
                    invoke-static { v0, p1 }, $EXTENSION_CLASS->getHistoryMapper($JSON_INFLATER_CLASS$CONVERSATION_REQUEST_CLASS)Lio/reactivex/rxjava3/functions/Function;
                    move-result-object v0
                    invoke-virtual { v1, v0 }, ${singleMethod("map", "Lio/reactivex/rxjava3/functions/Function;")}
                    move-result-object v1
                    return-object v1
                """
            )
        }

        GetThreadInvokeSuspendFingerprint.let { fingerprint ->
            val method = fingerprint.method
            val coroutine = classDefBy(GET_THREAD_COROUTINE_CLASS)
            fun capturedField(name: String) = coroutine.fields.singleOrNull { it.name == name }
                ?: throw IllegalStateException("Could not find the $name field of $GET_THREAD_COROUTINE_CLASS")

            val repository = capturedField("this\$0")
            val jsonInflater = fieldOfType(repository.type, JSON_INFLATER_CLASS)
            val fields = listOf("\$channelId", "\$threadTs", "\$oldestTs", "\$latestTs").map(::capturedField)
            val inclusive = capturedField("\$inclusive")
            val invokeSuspendWithoutArchive = "invokeSuspendWithoutArchive"

            // Registers: v0 to v6, p0 (this), p1 (result of the previous step). A whole wrapper
            // method is used for the same reason as for ConversationHistoryFingerprint above:
            // invokeSuspend() is a coroutine state machine with several return points, and the
            // message logger patch may have wrapped it too, so this calls through to whatever
            // "invokeSuspend" currently resolves to and maps its single result.
            fingerprint.classDef.wrapMethod(
                method,
                invokeSuspendWithoutArchive,
                registerCount = 9,
                """
                    invoke-virtual { p0, p1 }, $GET_THREAD_COROUTINE_CLASS->$invokeSuspendWithoutArchive(Ljava/lang/Object;)Ljava/lang/Object;
                    move-result-object v0
                    iget-object v1, p0, $GET_THREAD_COROUTINE_CLASS->${repository.name}:${repository.type}
                    iget-object v1, v1, ${repository.type}->${jsonInflater.name}:$JSON_INFLATER_CLASS
                    ${fields.mapIndexed { i, field ->
                        "iget-object v${i + 2}, p0, $GET_THREAD_COROUTINE_CLASS->${field.name}:Ljava/lang/String;"
                    }.joinToString("\n")}
                    iget-boolean v6, p0, $GET_THREAD_COROUTINE_CLASS->${inclusive.name}:Z
                    invoke-static/range { v0 .. v6 }, $EXTENSION_CLASS->addArchivedReplies(Ljava/lang/Object;${JSON_INFLATER_CLASS}Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Z)Ljava/lang/Object;
                    move-result-object v0
                    return-object v0
                """
            )
        }

        // endregion
    }
}
