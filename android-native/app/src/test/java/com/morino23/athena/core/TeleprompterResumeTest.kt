package com.morino23.athena.core

import org.junit.Assert.assertEquals
import org.junit.Test

class TeleprompterResumeTest {
    @Test
    fun `saved teleprompter page wins after the app was killed`() {
        assertEquals(10, TeleprompterResume.page(savedPage = 10, bookPage = 5, pageCount = 20))
    }

    @Test
    fun `stale position never yanks the reader backwards`() {
        assertEquals(20, TeleprompterResume.page(savedPage = 10, bookPage = 20, pageCount = 30))
        assertEquals(5, TeleprompterResume.page(savedPage = null, bookPage = 5, pageCount = 30))
    }

    @Test
    fun `same page keeps the book progress and clamps to page count`() {
        assertEquals(10, TeleprompterResume.page(savedPage = 10, bookPage = 10, pageCount = 20))
        assertEquals(20, TeleprompterResume.page(savedPage = 99, bookPage = 5, pageCount = 20))
    }
}
