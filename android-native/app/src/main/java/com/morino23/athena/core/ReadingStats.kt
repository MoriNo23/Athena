package com.morino23.athena.core

import com.morino23.athena.i18n.NativeStrings
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

data class StatSession(
    val pagesRead: Int,
    val minutes: Int,
    val date: Long,
)

data class DayTotals(
    val pages: Int,
    val minutes: Int,
)

data class StreakState(
    val streak: Int,
    val rescoldos: Int,
    val frozenDays: Set<String>,
    val readDays: Set<String>,
)

data class LibraryStats(
    val streak: Int,
    val readToday: Boolean,
    val pagesToday: Int,
    val minutesToday: Int,
    val finished: Int,
    val streakState: StreakState,
)

/** Pure port of src/core/reading.ts: streak with embers, day map and stats. */
object ReadingStats {
    fun dayKey(dateMillis: Long, zone: TimeZone = TimeZone.getDefault()): String {
        val cal = Calendar.getInstance(zone).apply { timeInMillis = dateMillis }
        return String.format(
            Locale.US,
            "%04d-%02d-%02d",
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH),
        )
    }

    fun groupSessionsByDay(
        sessions: List<StatSession>,
        zone: TimeZone = TimeZone.getDefault(),
    ): Map<String, DayTotals> {
        val out = linkedMapOf<String, DayTotals>()
        for (session in sessions) {
            val key = dayKey(session.date, zone)
            val prev = out[key] ?: DayTotals(0, 0)
            out[key] = DayTotals(
                pages = prev.pages + session.pagesRead,
                minutes = prev.minutes + session.minutes,
            )
        }
        return out
    }

    fun computeStreakState(
        dayMap: Map<String, DayTotals>,
        todayMillis: Long,
        zone: TimeZone = TimeZone.getDefault(),
    ): StreakState {
        val readDays = dayMap.keys
        val frozenDays = linkedSetOf<String>()
        if (readDays.isEmpty()) {
            return StreakState(0, 0, frozenDays, readDays)
        }

        val first = readDays.minOrNull()!!.split("-").map { it.toInt() }
        val cursor = Calendar.getInstance(zone).apply {
            clear()
            set(first[0], first[1] - 1, first[2])
        }
        val todayCal = Calendar.getInstance(zone).apply { timeInMillis = todayMillis }
        val end = Calendar.getInstance(zone).apply {
            clear()
            set(todayCal.get(Calendar.YEAR), todayCal.get(Calendar.MONTH), todayCal.get(Calendar.DAY_OF_MONTH))
        }
        val todayKey = dayKey(todayMillis, zone)

        var streak = 0
        var rescoldos = 0
        while (cursor.timeInMillis <= end.timeInMillis) {
            val key = dayKey(cursor.timeInMillis, zone)
            if (readDays.contains(key)) {
                streak++
                if (streak % 7 == 0) rescoldos = minOf(2, rescoldos + 1)
            } else if (key != todayKey) {
                if (rescoldos > 0) {
                    rescoldos--
                    frozenDays.add(key)
                } else {
                    streak = 0
                }
            }
            cursor.add(Calendar.DAY_OF_YEAR, 1)
        }
        return StreakState(streak, rescoldos, frozenDays, readDays)
    }

    fun isBookFinished(finishedAt: Long?, badgeTier: Int?): Boolean =
        finishedAt != null || badgeTier != null

    fun tierForReadings(readings: Int): Int = readings.coerceIn(1, 4)

    fun tierLabel(tier: Int, lang: String = "es"): String = when (tier) {
        2 -> NativeStrings.t(lang, "badge.tierSilver")
        3 -> NativeStrings.t(lang, "badge.tierGold")
        4 -> NativeStrings.t(lang, "badge.tierDiamond")
        else -> NativeStrings.t(lang, "badge.tierBronze")
    }

    fun compute(
        sessions: List<StatSession>,
        finished: Int,
        todayMillis: Long,
        zone: TimeZone = TimeZone.getDefault(),
    ): LibraryStats {
        val dayMap = groupSessionsByDay(sessions, zone)
        val todayKey = dayKey(todayMillis, zone)
        val today = dayMap[todayKey] ?: DayTotals(0, 0)
        val state = computeStreakState(dayMap, todayMillis, zone)
        return LibraryStats(
            streak = state.streak,
            readToday = dayMap.containsKey(todayKey),
            pagesToday = today.pages,
            minutesToday = today.minutes,
            finished = finished,
            streakState = state,
        )
    }

    fun formatMinutes(minutes: Int): String {
        if (minutes < 60) return "$minutes min"
        val hours = minutes / 60
        val rest = minutes % 60
        return if (rest > 0) "$hours h $rest min" else "$hours h"
    }
}
