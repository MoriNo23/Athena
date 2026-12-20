package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReadingActivityTrackerTest {
    @Test
    fun `navigation alone does not count pages`() {
        val tracker = ReadingActivityTracker(initialPage = 1)
        assertNull(tracker.onTick(2_000L, 1, visible = true))
        assertNull(tracker.onTick(2_000L, 2, visible = true))
        assertNull(tracker.onTick(5_000L, 3, visible = true))
        assertNull(tracker.drain())
    }

    @Test
    fun `a page counts after the minimum dwell and only once`() {
        val tracker = ReadingActivityTracker(initialPage = 4, minPageMs = 15_000L)
        val first = tracker.onTick(15_000L, 4, visible = true)
        assertEquals(ReadingDelta(pagesRead = 1, minutes = 0), first)
        assertNull(tracker.onTick(15_000L, 4, visible = true))
        val afterMinute = tracker.onTick(45_000L, 4, visible = true)
        assertEquals(ReadingDelta(pagesRead = 0, minutes = 1), afterMinute)
    }

    @Test
    fun `hidden time neither marks pages nor counts minutes`() {
        val tracker = ReadingActivityTracker(initialPage = 7, minPageMs = 15_000L)
        assertNull(tracker.onTick(60_000L, 7, visible = false))
        assertNull(tracker.drain())
        assertEquals(ReadingDelta(1, 0), tracker.onTick(15_000L, 7, visible = true))
    }

    @Test
    fun `teleprompter page completion marks the page explicitly once`() {
        val tracker = ReadingActivityTracker(initialPage = 2)
        tracker.markPageCompleted(2)
        tracker.markPageCompleted(2)
        tracker.markPageCompleted(3)
        assertEquals(ReadingDelta(pagesRead = 2, minutes = 0), tracker.drain())
        assertNull(tracker.drain())
    }

    @Test
    fun `changing page resets dwell so a quick skip does not count`() {
        val tracker = ReadingActivityTracker(initialPage = 10, minPageMs = 15_000L)
        assertNull(tracker.onTick(10_000L, 10, visible = true))
        assertNull(tracker.onTick(5_000L, 11, visible = true))
        assertNull(tracker.onTick(5_000L, 11, visible = true))
        assertEquals(ReadingDelta(1, 0), tracker.onTick(5_000L, 11, visible = true))
    }
}
