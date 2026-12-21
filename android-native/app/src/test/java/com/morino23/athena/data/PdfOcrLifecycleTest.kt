package com.morino23.athena.data

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PdfOcrLifecycleTest {
    @Test
    fun `close is deferred until every accepted task finishes`() {
        val lifecycle = PdfOcrLifecycle()
        assertTrue(lifecycle.tryStart())
        assertTrue(lifecycle.tryStart())
        assertFalse(lifecycle.close())
        assertFalse(lifecycle.close())
        assertFalse(lifecycle.tryStart())
        assertFalse(lifecycle.finish())
        assertTrue(lifecycle.finish())
    }

    @Test
    fun `close without tasks closes immediately and blocks new work`() {
        val lifecycle = PdfOcrLifecycle()
        assertTrue(lifecycle.close())
        assertFalse(lifecycle.close())
        assertFalse(lifecycle.tryStart())
    }

    @Test
    fun `finishing the last task before close does not request recognizer close`() {
        val lifecycle = PdfOcrLifecycle()
        assertTrue(lifecycle.tryStart())
        assertFalse(lifecycle.finish())
        assertTrue(lifecycle.close())
    }
}
