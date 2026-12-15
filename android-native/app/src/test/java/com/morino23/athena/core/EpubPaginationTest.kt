package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EpubPaginationTest {
    private fun text(words: Int, kind: BlockKind = BlockKind.P, prefix: String = "word"): EpubBlock {
        val body = (1..words).joinToString(" ") { "$prefix$it" }
        return EpubBlock(kind = kind, text = body, words = words)
    }

    @Test
    fun `a title does not start a new page and flows with the following text`() {
        val pages = paginateEpub(listOf(listOf(text(150, kind = BlockKind.H2, prefix = "h"), text(150))))
        assertEquals(1, pages.size)
        assertEquals(2, pages[0].blocks.size)
    }

    @Test
    fun `orphan heading moves to the next page instead of being left at the foot`() {
        val pages = paginateEpub(listOf(listOf(text(310), text(10, kind = BlockKind.H2, prefix = "h"), text(30))))
        assertEquals(2, pages.size)
        assertEquals(310, pages[0].words)
        assertEquals(BlockKind.H2, pages[1].blocks.first().kind)
        assertEquals(40, pages[1].words)
    }

    @Test
    fun `short chapter tail merges with the previous page when it fits`() {
        val pages = paginateEpub(listOf(listOf(text(300), text(100), text(10))))
        assertEquals(2, pages.size)
        assertEquals(110, pages[1].words)
    }

    @Test
    fun `long blocks split by sentence and keep their kind`() {
        val paragraph = (1..200).joinToString(" ") { "Frase numero $it." }
        val block = EpubBlock(BlockKind.P, paragraph, wordCount(paragraph))
        assertTrue(block.words > EpubLimits.SPLIT_BLOCK_WORDS)
        val split = splitLongTextBlocks(listOf(block))
        assertTrue(split.size >= 2)
        assertTrue(split.all { it.kind == BlockKind.P && it.words <= EpubLimits.WORDS_PER_PAGE + 6 })
    }

    @Test
    fun `images cost 90 words for pagination`() {
        val img = EpubBlock(BlockKind.IMG, words = EpubLimits.IMAGE_WORDS)
        assertEquals(90, img.words)
        val pages = paginateEpub(listOf(listOf(text(250), img, text(20))))
        assertEquals(2, pages.size)
        assertFalse(pages[1].blocks.isEmpty())
    }
}
