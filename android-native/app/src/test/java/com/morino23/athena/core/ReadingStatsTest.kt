package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class ReadingStatsTest {
    private val utc = TimeZone.getTimeZone("UTC")
    private val today = Calendar.getInstance(utc).apply {
        clear()
        set(2026, Calendar.DECEMBER, 12, 12, 0)
    }.timeInMillis

    private fun offset(daysAgo: Int): Long = Calendar.getInstance(utc).apply {
        timeInMillis = today
        add(Calendar.DAY_OF_YEAR, -daysAgo)
        set(Calendar.HOUR_OF_DAY, 12)
    }.timeInMillis

    private fun mapOfDays(vararg offsets: Int): Map<String, DayTotals> {
        val out = linkedMapOf<String, DayTotals>()
        for (n in offsets) out[ReadingStats.dayKey(offset(n), utc)] = DayTotals(5, 10)
        return out
    }

    @Test
    fun `groups sessions by local day and sums pages and minutes`() {
        val sessions = listOf(
            StatSession(10, 4, offset(0)),
            StatSession(5, 3, offset(0)),
            StatSession(2, 1, offset(1)),
        )
        val grouped = ReadingStats.groupSessionsByDay(sessions, utc)
        assertEquals(2, grouped.size)
        assertEquals(DayTotals(15, 7), grouped[ReadingStats.dayKey(offset(0), utc)])
    }

    @Test
    fun `empty history is zero`() {
        val state = ReadingStats.computeStreakState(emptyMap(), today, utc)
        assertEquals(0, state.streak)
        assertEquals(0, state.rescoldos)
        assertTrue(state.frozenDays.isEmpty())
    }

    @Test
    fun `seven consecutive days earn one ember, fourteen cap at two`() {
        val seven = ReadingStats.computeStreakState(mapOfDays(6, 5, 4, 3, 2, 1, 0), today, utc)
        assertEquals(7, seven.streak)
        assertEquals(1, seven.rescoldos)

        val twentyOne = ReadingStats.computeStreakState(mapOfDays(*IntArray(21) { 20 - it }), today, utc)
        assertEquals(21, twentyOne.streak)
        assertEquals(2, twentyOne.rescoldos)
    }

    @Test
    fun `a missed day spends an ember and keeps the streak alive`() {
        val state = ReadingStats.computeStreakState(mapOfDays(8, 7, 6, 5, 4, 3, 2), today, utc)
        assertEquals(7, state.streak)
        assertEquals(0, state.rescoldos)
        assertEquals(1, state.frozenDays.size)
        assertTrue(state.frozenDays.contains(ReadingStats.dayKey(offset(1), utc)))
    }

    @Test
    fun `today not read yet does not spend or break the streak`() {
        val state = ReadingStats.computeStreakState(mapOfDays(7, 6, 5, 4, 3, 2, 1), today, utc)
        assertEquals(7, state.streak)
        assertEquals(1, state.rescoldos)
        assertTrue(state.frozenDays.isEmpty())
    }

    @Test
    fun `compute marks finished books with badge or finishedAt`() {
        val stats = ReadingStats.compute(
            sessions = listOf(StatSession(5, 10, offset(0))),
            finished = 2,
            todayMillis = today,
            zone = utc,
        )
        assertEquals(1, stats.streak)
        assertTrue(stats.readToday)
        assertEquals(5, stats.pagesToday)
        assertEquals(10, stats.minutesToday)
        assertEquals(2, stats.finished)
        assertTrue(ReadingStats.isBookFinished(null, 1))
        assertTrue(ReadingStats.isBookFinished(123L, null))
        assertFalse(ReadingStats.isBookFinished(null, null))
    }

    @Test
    fun `badge tiers and minute formatting`() {
        assertEquals(1, ReadingStats.tierForReadings(0))
        assertEquals(3, ReadingStats.tierForReadings(3))
        assertEquals(4, ReadingStats.tierForReadings(9))
        assertEquals("Bronce", ReadingStats.tierLabel(1))
        assertEquals("Diamante", ReadingStats.tierLabel(4))
        assertEquals("45 min", ReadingStats.formatMinutes(45))
        assertEquals("1 h", ReadingStats.formatMinutes(60))
        assertEquals("1 h 5 min", ReadingStats.formatMinutes(65))
    }
}
