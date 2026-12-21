package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class ReadingReminderPlannerTest {
    private val utc = TimeZone.getTimeZone("UTC")

    private fun utcMillis(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long =
        Calendar.getInstance(utc).apply {
            set(year, month - 1, day, hour, minute, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis

    @Test
    fun `parses a valid time and rejects invalid values`() {
        assertEquals(20 to 0, ReadingReminderPlanner.parseTimeMinutes("20:00"))
        assertEquals(7 to 5, ReadingReminderPlanner.parseTimeMinutes("7:05"))
        assertNull(ReadingReminderPlanner.parseTimeMinutes(null))
        assertNull(ReadingReminderPlanner.parseTimeMinutes("24:00"))
        assertNull(ReadingReminderPlanner.parseTimeMinutes("12:60"))
        assertNull(ReadingReminderPlanner.parseTimeMinutes("mañana"))
    }

    @Test
    fun `next trigger is today when the time is still ahead and tomorrow otherwise`() {
        val morning = utcMillis(2026, 12, 15, 9, 0)
        val evening = utcMillis(2026, 12, 15, 21, 0)

        assertEquals(
            utcMillis(2026, 12, 15, 20, 0),
            ReadingReminderPlanner.nextTriggerAt("20:00", morning, utc),
        )
        assertEquals(
            utcMillis(2026, 12, 16, 20, 0),
            ReadingReminderPlanner.nextTriggerAt("20:00", evening, utc),
        )
        assertNull(ReadingReminderPlanner.nextTriggerAt(null, morning, utc))
    }

    @Test
    fun `follow-up moves away from a chosen midday reminder`() {
        assertEquals("13:00", ReadingReminderPlanner.followUpTimeFor(null))
        assertEquals("13:00", ReadingReminderPlanner.followUpTimeFor("20:00"))
        assertEquals("11:00", ReadingReminderPlanner.followUpTimeFor("13:00"))
    }

    @Test
    fun `reminders are only active with a valid saved time`() {
        assertTrue(ReadingReminderPlanner.remindersEnabled("20:00"))
        assertFalse(ReadingReminderPlanner.remindersEnabled(null))
        assertFalse(ReadingReminderPlanner.remindersEnabled(""))
        assertFalse(ReadingReminderPlanner.remindersEnabled("25:00"))
    }

    @Test
    fun `active books skip finished and unopened books and sort by last read`() {
        val books = listOf(
            ReminderBook("El mundo de Sofía", 314, 635, lastReadAt = 3_000L),
            ReminderBook("Lobos con piel de cordero", 92, 200, lastReadAt = 2_000L),
            ReminderBook("Libro terminado", 120, 120, lastReadAt = 4_000L),
            ReminderBook("Sin empezar", 1, 300, lastReadAt = null),
            ReminderBook("Recién abierto", 1, 100, lastReadAt = 1_000L),
        )
        assertEquals(
            listOf("El mundo de Sofía", "Lobos con piel de cordero", "Recién abierto"),
            ReadingReminderPlanner.activeBooks(books).map { it.title },
        )
        assertEquals(49, ReadingReminderPlanner.progressPercent(ReminderBook("x", 314, 635)))
    }

    @Test
    fun `follow-up text has one-book and multi-book forms`() {
        val single = ReadingReminderPlanner.buildFollowUp(
            listOf(ReminderBook("Lobos con piel de cordero", 92, 200, lastReadAt = 2_000L))
        )
        assertNotNull(single)
        assertTrue(single!!.title.contains("Lobos con piel de cordero"))
        assertTrue(single.body.contains("46%"))
        assertTrue(single.body.contains("108"))

        val many = ReadingReminderPlanner.buildFollowUp(
            listOf(
                ReminderBook("El mundo de Sofía", 314, 635, lastReadAt = 3_000L),
                ReminderBook("Lobos con piel de cordero", 92, 200, lastReadAt = 2_000L),
                ReminderBook("Confesiones de un chef", 66, 449, lastReadAt = 1_000L),
            )
        )
        assertEquals("Sigue con tus libros", many!!.title)
        assertTrue(many.body.contains("El mundo de Sofía"))
        assertTrue(many.body.contains("+1 más"))
        assertNull(ReadingReminderPlanner.buildFollowUp(emptyList()))
    }
}
