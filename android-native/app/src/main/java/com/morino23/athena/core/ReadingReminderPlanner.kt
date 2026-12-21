package com.morino23.athena.core

import com.morino23.athena.i18n.NativeStrings
import java.util.Calendar
import java.util.TimeZone
import kotlin.math.roundToInt

/** Minimal book shape needed to plan the automatic progress follow-up. */
data class ReminderBook(
    val title: String,
    val currentPage: Int,
    val totalPages: Int,
    val lastReadAt: Long? = null,
)

data class ReminderText(
    val title: String,
    val body: String,
)

/**
 * Pure rules for the native reading notifications. Kept free of Android
 * classes so the exact same logic is covered by JVM unit tests.
 */
object ReadingReminderPlanner {
    const val DEFAULT_REMINDER_TIME = "20:00"
    const val FOLLOW_UP_TIME = "13:00"
    const val CHANNEL_ID = "athena_reading"

    const val REMINDER_NOTIFICATION_ID = 20261212
    const val FOLLOW_UP_NOTIFICATION_ID = 20261213
    const val REMINDER_ALARM_REQUEST = 20261212
    const val FOLLOW_UP_ALARM_REQUEST = 20261213

    const val ACTION_READING_REMINDER = "com.morino23.athena.action.READING_REMINDER"
    const val EXTRA_KIND = "kind"
    const val KIND_REMINDER = "reminder"
    const val KIND_FOLLOW_UP = "follow_up"

    fun parseTimeMinutes(time: String?): Pair<Int, Int>? {
        if (time == null) return null
        val match = Regex("^(\\d{1,2}):(\\d{2})$").matchEntire(time) ?: return null
        val hour = match.groupValues[1].toIntOrNull() ?: return null
        val minute = match.groupValues[2].toIntOrNull() ?: return null
        if (hour !in 0..23 || minute !in 0..59) return null
        return hour to minute
    }

    /** Aviso activo = hay una hora válida guardada. Sin hora no se programa
        ni el recordatorio diario ni el seguimiento de progreso. */
    fun remindersEnabled(reminderTime: String?): Boolean =
        parseTimeMinutes(reminderTime) != null

    /** Avoid scheduling the automatic follow-up at the exact same minute. */
    fun followUpTimeFor(reminderTime: String?): String =
        if (reminderTime == FOLLOW_UP_TIME) "11:00" else FOLLOW_UP_TIME

    fun nextTriggerAt(
        hour: Int,
        minute: Int,
        nowMillis: Long,
        timeZone: TimeZone = TimeZone.getDefault(),
    ): Long {
        val calendar = Calendar.getInstance(timeZone)
        calendar.timeInMillis = nowMillis
        calendar.set(Calendar.HOUR_OF_DAY, hour)
        calendar.set(Calendar.MINUTE, minute)
        calendar.set(Calendar.SECOND, 0)
        calendar.set(Calendar.MILLISECOND, 0)
        if (calendar.timeInMillis <= nowMillis) {
            calendar.add(Calendar.DAY_OF_YEAR, 1)
        }
        return calendar.timeInMillis
    }

    fun nextTriggerAt(
        time: String?,
        nowMillis: Long,
        timeZone: TimeZone = TimeZone.getDefault(),
    ): Long? {
        val parsed = parseTimeMinutes(time) ?: return null
        return nextTriggerAt(parsed.first, parsed.second, nowMillis, timeZone)
    }

    /** Started, unfinished books, most recently read first. */
    fun activeBooks(books: List<ReminderBook>): List<ReminderBook> = books
        .filter { book ->
            book.totalPages > 0 &&
                book.currentPage < book.totalPages &&
                (book.currentPage > 1 || book.lastReadAt != null)
        }
        .sortedWith(
            compareByDescending<ReminderBook> { it.lastReadAt ?: Long.MIN_VALUE }
                .thenByDescending { it.currentPage }
                .thenBy { it.title }
        )

    fun progressPercent(book: ReminderBook): Int {
        if (book.totalPages <= 0) return 0
        if (book.currentPage >= book.totalPages) return 100
        return ((book.currentPage - 1) * 100.0 / book.totalPages).roundToInt().coerceIn(0, 100)
    }

    private fun shortTitle(title: String, max: Int = 34): String {
        val clean = title.replace(Regex("\\s+"), " ").trim()
        return if (clean.length > max) clean.take(max - 1).trimEnd() + "…" else clean
    }

    fun reminderText(lang: String = "es"): ReminderText = ReminderText(
        title = NativeStrings.t(lang, "reminder.startTitle"),
        body = NativeStrings.t(lang, "reminder.startBody"),
    )

    fun buildFollowUp(books: List<ReminderBook>, lang: String = "es"): ReminderText? {
        val active = activeBooks(books)
        if (active.isEmpty()) return null

        if (active.size == 1) {
            val book = active.first()
            val left = (book.totalPages - book.currentPage).coerceAtLeast(0)
            return ReminderText(
                title = NativeStrings.t(
                    lang,
                    "followup.titleOne",
                    "title" to shortTitle(book.title, 40),
                ),
                body = NativeStrings.t(
                    lang,
                    "followup.bodyOne",
                    "pct" to progressPercent(book),
                    "left" to left,
                ),
            )
        }

        val shown = active.take(2).joinToString(" · ") { book ->
            "${shortTitle(book.title)} · ${progressPercent(book)}%"
        }
        val extra = active.size - 2
        val body = if (extra > 0) {
            shown + " · " + NativeStrings.t(lang, "followup.extra", "n" to extra)
        } else {
            shown
        }
        return ReminderText(title = NativeStrings.t(lang, "followup.titleMany"), body = body)
    }
}
