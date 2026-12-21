package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TeleprompterEndLabelTest {
    @Test
    fun `mid-book page finish never says end of book`() {
        assertEquals("tp.endOfPage", TeleprompterTiming.endLabelKey(finished = true, atEndOfBook = false))
        assertNull(TeleprompterTiming.endLabelKey(finished = false, atEndOfBook = false))
    }

    @Test
    fun `only the real last page says end of book`() {
        assertEquals("tp.endOfBook", TeleprompterTiming.endLabelKey(finished = true, atEndOfBook = true))
        assertNull(TeleprompterTiming.endLabelKey(finished = false, atEndOfBook = true))
    }
}
