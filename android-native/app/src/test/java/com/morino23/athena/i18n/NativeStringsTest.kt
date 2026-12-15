package com.morino23.athena.i18n

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeStringsTest {
    @Test
    fun `every language has the same keys`() {
        val es = NativeStrings.allKeys("es")
        assertTrue(es.size > 50)
        assertEquals(es, NativeStrings.allKeys("en"))
        assertEquals(es, NativeStrings.allKeys("pt"))
    }

    @Test
    fun `translates and replaces placeholders`() {
        assertEquals("Your library", NativeStrings.t("en", "library.title"))
        assertEquals("Página 7 de 20", NativeStrings.t("es", "library.pageOf", "page" to 7, "total" to 20))
        assertEquals("Page 7 of 20", NativeStrings.t("en", "library.pageOf", "page" to 7, "total" to 20))
        assertEquals("A sua biblioteca", NativeStrings.t("pt", "library.title"))
        assertEquals("es", NativeStrings.normalizeLang("fr"))
    }
}
