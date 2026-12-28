package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SyncRulesTest {
    private val utc = java.util.TimeZone.getTimeZone("UTC")

    private fun utcMillis(year: Int, month: Int, day: Int, hour: Int = 12): Long =
        java.util.Calendar.getInstance(utc).apply {
            set(year, month - 1, day, hour, 0, 0)
            set(java.util.Calendar.MILLISECOND, 0)
        }.timeInMillis

    @Test
    fun `normalizes a base URL and rejects garbage`() {
        assertEquals("http://10.42.1.1:3000", SyncRules.normalizeBaseUrl(" 10.42.1.1:3000/ "))
        assertEquals("https://athena.local:3443", SyncRules.normalizeBaseUrl("https://athena.local:3443///"))
        assertNull(SyncRules.normalizeBaseUrl(""))
        assertNull(SyncRules.normalizeBaseUrl("no es una url"))
        assertNull(SyncRules.normalizeBaseUrl("http://example.com:3000"))
        assertNull(SyncRules.normalizeBaseUrl("ftp://10.0.0.2/athena"))
        assertEquals("http://192.168.1.20:3000", SyncRules.normalizeBaseUrl("http://192.168.1.20:3000/"))
        assertEquals("https://example.com", SyncRules.normalizeBaseUrl("https://example.com/"))
    }

    @Test
    fun `absolute asset urls must stay on the configured origin`() {
        val base = "http://192.168.1.20:3000"
        assertEquals("$base/api/books", SyncRules.resolveServerUrl(base, "/api/books"))
        assertEquals("$base/uploads/a.jpg", SyncRules.resolveServerUrl(base, "uploads/a.jpg"))
        assertEquals("$base/uploads/a.jpg", SyncRules.resolveServerUrl(base, "$base/uploads/a.jpg"))
        assertNull(SyncRules.resolveServerUrl(base, "https://evil.example/steal"))
        assertNull(SyncRules.resolveServerUrl(base, "http://192.168.1.21:3000/file"))
        assertNull(SyncRules.resolveServerUrl(base, "file:///etc/passwd"))
        assertNull(SyncRules.resolveServerUrl("http://example.com", "/api/books"))
    }

    @Test
    fun `accepts only pdf and epub extensions`() {
        assertEquals("pdf", SyncRules.safeExtension("Libro.PDF"))
        assertEquals("epub", SyncRules.safeExtension("Cuentos.epub"))
        assertNull(SyncRules.safeExtension("notas.txt"))
        assertNull(SyncRules.safeExtension(null))
    }

    @Test
    fun `matches identity by id first and then file name plus pages`() {
        val existing = listOf(
            SyncRules.BookIdentity("b12345678", "viejo.epub", 100),
            SyncRules.BookIdentity("b87654321", "lobos.epub", 200),
        )
        assertEquals("b12345678", SyncRules.matchBook("b12345678", "otro.epub", 50, existing)?.id)
        assertEquals("b87654321", SyncRules.matchBook(null, "lobos.epub", 200, existing)?.id)
        assertNull(SyncRules.matchBook("b99999999", "nuevo.epub", 50, existing))
    }

    @Test
    fun `incoming ids follow the house pattern and must be free`() {
        assertEquals("b12345678", SyncRules.idAceptable("b12345678", setOf("b00000000")))
        assertNull(SyncRules.idAceptable("x", emptySet()))
        assertNull(SyncRules.idAceptable("b12345678", setOf("b12345678")))
        assertNull(SyncRules.idAceptable(null, emptySet()))
    }

    @Test
    fun `parses server ISO dates`() {
        val expected = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC")).apply {
            set(2026, 11, 15, 2, 40, 0)
            set(java.util.Calendar.MILLISECOND, 0)
        }.timeInMillis
        assertEquals(expected, SyncRules.parseServerDate("2026-12-15T02:40:00.000Z"))
        assertTrue(SyncRules.parseServerDate("2026-11-07T12:00:00") != null)
        assertTrue(SyncRules.parseServerDate("2026-12-15T02:33:48.183Z") != null)
        assertNull(SyncRules.parseServerDate(""))
        assertNull(SyncRules.parseServerDate("mañana"))
        assertFalse(SyncRules.parseServerDate("2026-02-30") != null)
    }

    @Test
    fun `formats dates in the server ISO format`() {
        val millis = SyncRules.parseServerDate("2026-12-15T02:40:00.000Z")!!
        assertEquals("2026-12-15T02:40:00.000Z", SyncRules.formatServerDate(millis))
        assertNull(SyncRules.formatServerDate(null))
    }

    @Test
    fun `auto-sync prefers the most recently read side and breaks ties by page`() {
        val local = SyncRules.SyncStamp(lastReadAt = 2000L, currentPage = 10)
        val olderServer = SyncRules.SyncStamp(lastReadAt = 1000L, currentPage = 99)
        val newerServer = SyncRules.SyncStamp(lastReadAt = 3000L, currentPage = 10)
        assertTrue(SyncRules.localShouldPush(local, olderServer))
        assertFalse(SyncRules.localShouldPush(local, newerServer))
        assertTrue(SyncRules.localShouldPush(local, SyncRules.SyncStamp(2000L, 9)))
        assertFalse(SyncRules.localShouldPush(local, SyncRules.SyncStamp(2000L, 11)))
        assertTrue(SyncRules.localShouldPush(SyncRules.SyncStamp(null, 5), SyncRules.SyncStamp(null, 4)))
        assertFalse(SyncRules.localShouldPush(SyncRules.SyncStamp(null, 5), SyncRules.SyncStamp(null, 5)))
    }

    @Test
    fun `sync base payload distinguishes manual, absent auto-sync and matched auto-sync`() {
        assertEquals(
            SyncRules.SyncBasePayload.Omit,
            SyncRules.syncBasePayload(automatic = false, match = null),
        )
        assertEquals(
            SyncRules.SyncBasePayload.ExpectAbsent,
            SyncRules.syncBasePayload(automatic = true, match = null),
        )
        assertEquals(
            SyncRules.SyncBasePayload.Expect("2026-12-20T10:00:00.000Z", 20),
            SyncRules.syncBasePayload(
                automatic = true,
                match = SyncRules.SyncStamp(SyncRules.parseServerDate("2026-12-20T10:00:00.000Z"), 20),
            ),
        )
        assertEquals(
            SyncRules.SyncBasePayload.Expect(null, 5),
            SyncRules.syncBasePayload(automatic = true, match = SyncRules.SyncStamp(null, 5)),
        )
        assertTrue(SyncRules.isConflictStatus(409))
        assertFalse(SyncRules.isConflictStatus(404))
    }

    @Test
    fun `session merge takes the maximum of both sides for the same day without summing`() {
        val localDay = utcMillis(2026, 12, 15, 10)
        val remoteDay = utcMillis(2026, 12, 15, 12)
        val merged = SyncRules.mergeSessions(
            bookId = "b12345678",
            local = listOf(SyncRules.SessionEntry(pagesRead = 10, minutes = 5, date = localDay)),
            remote = listOf(SyncRules.SessionEntry(pagesRead = 7, minutes = 9, date = remoteDay)),
            zone = utc,
        )
        assertEquals(1, merged.size)
        assertEquals("local-b12345678-2026-12-15", merged.single().id)
        assertEquals(10, merged.single().pagesRead)
        assertEquals(9, merged.single().minutes)
        assertEquals(localDay, merged.single().date)
    }

    @Test
    fun `session merge keeps days that only exist on one side`() {
        val localOnly = utcMillis(2026, 12, 14, 10)
        val remoteOnly = utcMillis(2026, 12, 13, 12)
        val shared = utcMillis(2026, 12, 15, 10)
        val merged = SyncRules.mergeSessions(
            bookId = "b12345678",
            local = listOf(
                SyncRules.SessionEntry(pagesRead = 4, minutes = 2, date = localOnly),
                SyncRules.SessionEntry(pagesRead = 6, minutes = 3, date = shared),
            ),
            remote = listOf(
                SyncRules.SessionEntry(pagesRead = 2, minutes = 1, date = remoteOnly),
                SyncRules.SessionEntry(pagesRead = 5, minutes = 3, date = utcMillis(2026, 12, 15, 12)),
            ),
            zone = utc,
        )
        assertEquals(
            listOf("local-b12345678-2026-12-13", "local-b12345678-2026-12-14", "local-b12345678-2026-12-15"),
            merged.map { it.id },
        )
        assertEquals(listOf(2, 4, 6), merged.map { it.pagesRead })
        assertEquals(listOf(1, 2, 3), merged.map { it.minutes })
    }

    @Test
    fun `session merge collapses duplicate local rows for the same day to their maximum`() {
        val day = utcMillis(2026, 12, 15, 10)
        val merged = SyncRules.mergeSessions(
            bookId = "b12345678",
            local = listOf(
                SyncRules.SessionEntry(pagesRead = 10, minutes = 2, date = day),
                SyncRules.SessionEntry(pagesRead = 3, minutes = 7, date = day + 60 * 60 * 1000),
            ),
            remote = emptyList(),
            zone = utc,
        )
        assertEquals(1, merged.size)
        assertEquals(10, merged.single().pagesRead)
        assertEquals(7, merged.single().minutes)
    }

    @Test
    fun `progress merge never rolls back a newer local reading or badge`() {
        val local = SyncRules.ProgressState(
            currentPage = 120,
            lastReadAt = 2000L,
            readCount = 2,
            finishedAt = 1500L,
        )
        val remote = SyncRules.ProgressState(
            currentPage = 10,
            lastReadAt = 1000L,
            readCount = 0,
            finishedAt = null,
        )
        val localBadge = SyncRules.BadgeState("b12345678-badge", 3, 2, 1500L, 1500L)
        val merged = SyncRules.mergeProgress(local, remote, localBadge, null)
        assertTrue(merged.usedLocal)
        assertEquals(120, merged.currentPage)
        assertEquals(2000L, merged.lastReadAt)
        assertEquals(2, merged.readCount)
        assertEquals(1500L, merged.finishedAt)
        assertEquals(localBadge, merged.badge)
    }

    @Test
    fun `progress merge accepts the server snapshot when it is newer`() {
        val local = SyncRules.ProgressState(
            currentPage = 10,
            lastReadAt = 1000L,
            readCount = 0,
            finishedAt = null,
        )
        val remote = SyncRules.ProgressState(
            currentPage = 150,
            lastReadAt = 3000L,
            readCount = 3,
            finishedAt = 2500L,
        )
        val remoteBadge = SyncRules.BadgeState("b12345678-badge", 4, 3, 2500L, 2500L)
        val merged = SyncRules.mergeProgress(
            local,
            remote,
            localBadge = SyncRules.BadgeState("b12345678-badge", 1, 1, 500L, 500L),
            remoteBadge = remoteBadge,
        )
        assertFalse(merged.usedLocal)
        assertEquals(150, merged.currentPage)
        assertEquals(3000L, merged.lastReadAt)
        assertEquals(3, merged.readCount)
        assertEquals(2500L, merged.finishedAt)
        assertEquals(remoteBadge, merged.badge)
    }

    @Test
    fun `progress merge keeps the local side on an exact timestamp tie`() {
        val local = SyncRules.ProgressState(currentPage = 80, lastReadAt = 2000L)
        val furtherRemote = SyncRules.ProgressState(currentPage = 90, lastReadAt = 2000L)
        val behindRemote = SyncRules.ProgressState(currentPage = 70, lastReadAt = 2000L)
        val localBadge = SyncRules.BadgeState("b12345678-badge", 2, 1, 1000L, 1000L)
        assertFalse(
            SyncRules.mergeProgress(local, furtherRemote, localBadge, null).usedLocal,
        )
        val merged = SyncRules.mergeProgress(local, behindRemote, localBadge, null)
        assertTrue(merged.usedLocal)
        assertEquals(80, merged.currentPage)
        assertEquals(localBadge, merged.badge)
    }
}
