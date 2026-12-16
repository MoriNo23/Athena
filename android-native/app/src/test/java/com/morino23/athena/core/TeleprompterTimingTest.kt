package com.morino23.athena.core

import com.morino23.athena.core.TeleprompterTiming.TeleprompterBlock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TeleprompterTimingTest {
    private fun block(text: String, kind: BlockKind = BlockKind.P) = TeleprompterBlock(kind, text)

    @Test
    fun `each letter costs one unit and punctuation breathes in units`() {
        val stream = TeleprompterTiming.buildStream(listOf(block("sí, no.")))
        assertEquals(7, stream.steps.size)
        assertEquals(1.0, stream.steps[0].units, 0.001)
        // comma after 'sí' -> next char (' ') pays 4 extra units
        assertEquals(5.0, stream.steps[3].units, 0.001)
        // period after 'no.' -> no next char, pending is discarded
        assertEquals(1.0, stream.steps[5].units, 0.001)
    }

    @Test
    fun `speed conversion and heading cadence match the web engine`() {
        assertEquals(1000.0 / (2.5 * 6.0), TeleprompterTiming.msPerUnit(2.5), 0.0001)
        assertEquals(1600.0, TeleprompterTiming.headingHoldMs(2.5), 0.001)
        assertTrue(TeleprompterTiming.headingHoldMs(0.8) > 1600.0)
    }

    @Test
    fun `word ranges cover indexes including trailing whitespace`() {
        val ranges = TeleprompterTiming.wordRanges("hola mundo")
        assertEquals(2, ranges.size)
        assertEquals(TeleprompterTiming.WordRange(0, 5), ranges[0])
        assertEquals(TeleprompterTiming.WordRange(5, 10), ranges[1])
    }

    @Test
    fun `word sweep covers letters from first to last but not punctuation pause`() {
        val stream = TeleprompterTiming.buildStream(listOf(block("hola mundo.")))
        val ranges = TeleprompterTiming.wordRanges("hola mundo.")
        val sweep = TeleprompterTiming.wordSweepMs(stream.steps, ranges[0].start, ranges[0].end, 2.5)
        assertTrue(sweep in 199..201) // 3 letters after the first * 66.66 ms
    }

    @Test
    fun `image cards are one step with independent hold and reset paragraph pause`() {
        val stream = TeleprompterTiming.buildStream(
            listOf(TeleprompterBlock(BlockKind.IMG, "", "cover"), block("texto")),
            imagenHoldMs = 5000,
        )
        assertEquals(TeleprompterTiming.IMAGE_CHAR, stream.steps[0].char)
        assertEquals(5000L, stream.steps[0].holdMs)
        assertEquals("", stream.blocks[0].text)
        assertEquals(1, stream.blocks[0].length)
    }

    @Test
    fun `rewind walks back within page and crosses to previous page`() {
        assertEquals(
            TeleprompterTiming.Cursor(3, 4),
            TeleprompterTiming.rewind(TeleprompterTiming.Cursor(3, 5)),
        )
        assertEquals(
            TeleprompterTiming.Cursor(2, -1),
            TeleprompterTiming.rewind(TeleprompterTiming.Cursor(3, 0)),
        )
        assertEquals(null, TeleprompterTiming.rewind(TeleprompterTiming.Cursor(1, 0)))
    }

    @Test
    fun `headings ignore per-letter timing and pause before body`() {
        val stream = TeleprompterTiming.buildStream(
            listOf(block("Capítulo", BlockKind.H1), block("Cuerpo"))
        )
        val headingEnd = stream.blocks.first { it.heading }.let { it.start + it.length }
        assertEquals(0.0, stream.steps[stream.blocks.first().start + 1].units, 0.001)
        assertEquals(13.0, stream.steps[headingEnd].units, 0.001) // 1 + heading pause 12
    }

    @Test
    fun `ease-out starts at zero ends at one and decelerates`() {
        assertEquals(0.0, TeleprompterTiming.easeOut(0.0), 1e-9)
        assertEquals(1.0, TeleprompterTiming.easeOut(1.0), 1e-9)
        assertEquals(0.75, TeleprompterTiming.easeOut(0.5), 1e-9)
        assertTrue(TeleprompterTiming.easeOut(0.25) > 0.25)
        assertTrue(TeleprompterTiming.easeOut(-1.0) == 0.0)
        assertTrue(TeleprompterTiming.easeOut(2.0) == 1.0)
    }
}
