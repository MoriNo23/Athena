package com.morino23.athena.ui.reader

import com.morino23.athena.data.SyncedSession
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.TimeZone

class DailyGoalCelebrationTest {
    private val utc = TimeZone.getTimeZone("UTC")
    private val now = 1_800_000_000_000L

    @Test
    fun `no celebration below the daily goal`() {
        val sessions = listOf(SyncedSession(pagesRead = 19, minutes = 25, date = now))
        assertNull(dailyCelebrationFor(sessions, dailyGoal = 20, now = now, zone = utc))
    }

    @Test
    fun `celebration reports pages goal minutes and streak when goal lands`() {
        val sessions = listOf(
            SyncedSession(pagesRead = 12, minutes = 20, date = now),
            SyncedSession(pagesRead = 9, minutes = 15, date = now + 1_000L),
            SyncedSession(pagesRead = 5, minutes = 10, date = now - 86_400_000L),
        )
        val hit = dailyCelebrationFor(sessions, dailyGoal = 20, now = now, zone = utc)
        assertEquals(DailyCelebration(pagesToday = 21, goal = 20, minutesToday = 35, streak = 2), hit)
    }
}
