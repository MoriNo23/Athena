package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AuthorSearchRulesTest {
    @Test
    fun `strips bracketed import noise after trying the full title`() {
        val full = "El hombre que calculaba (Malba Tahan [Tahan, Malba]) (z library.sk, z lib.sk)"
        val variants = AuthorSearchRules.titleVariants(full)
        assertEquals(full, variants.first())
        assertTrue(variants.contains("El hombre que calculaba"))
        assertEquals(listOf("Título limpio"), AuthorSearchRules.titleVariants("Título limpio"))
        assertEquals(emptyList<String>(), AuthorSearchRules.titleVariants("   "))
    }

    @Test
    fun `cleans and deduplicates author names case-insensitively`() {
        assertEquals(
            listOf("Ada de Mileto", "Otra Autora", "Tercer Autor"),
            AuthorSearchRules.uniqueAuthors(
                listOf("  Ada  de Mileto ", "Otra Autora", "ada de mileto", "Tercer Autor\n", "  "),
            ),
        )
        val many = (1..20).map { "Autor $it" }
        assertEquals(8, AuthorSearchRules.uniqueAuthors(many).size)
    }
}
