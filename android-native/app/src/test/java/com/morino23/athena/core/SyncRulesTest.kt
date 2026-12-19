package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SyncRulesTest {
    @Test
    fun `normalizes a base URL and rejects garbage`() {
        assertEquals("http://10.42.1.1:3000", SyncRules.normalizeBaseUrl(" 10.42.1.1:3000/ "))
        assertEquals("https://athena.local:3443", SyncRules.normalizeBaseUrl("https://athena.local:3443///"))
        assertNull(SyncRules.normalizeBaseUrl(""))
        assertNull(SyncRules.normalizeBaseUrl("no es una url"))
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
}
