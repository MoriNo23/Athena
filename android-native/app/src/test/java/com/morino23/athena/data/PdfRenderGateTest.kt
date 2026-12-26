package com.morino23.athena.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

class PdfRenderGateTest {
    @Test
    fun `closed gate rejects later renders immediately`() {
        val gate = PdfRenderGate()
        assertEquals("page", gate.whileOpen { "page" })
        assertTrue(gate.markClosed())
        assertFalse(gate.markClosed())
        assertTrue(gate.isClosed)
        assertNull(gate.whileOpen { error("render must not run after close") })
    }

    @Test
    fun `release is idempotent and waits for an in-flight render`() {
        val gate = PdfRenderGate()
        val renderStarted = CountDownLatch(1)
        val allowRenderFinish = CountDownLatch(1)
        val renderResult = AtomicReference<String?>()
        val renderThread = Thread {
            renderResult.set(
                gate.whileOpen {
                    renderStarted.countDown()
                    allowRenderFinish.await(5, TimeUnit.SECONDS)
                    "rendered"
                }
            )
        }
        renderThread.start()
        assertTrue(renderStarted.await(5, TimeUnit.SECONDS))

        assertTrue(gate.markClosed())
        val releaseStarted = CountDownLatch(1)
        val releaseFinished = CountDownLatch(1)
        val releases = AtomicInteger(0)
        val releaseThread = Thread {
            releaseStarted.countDown()
            gate.release {
                releases.incrementAndGet()
                releaseFinished.countDown()
            }
        }
        releaseThread.start()
        assertTrue(releaseStarted.await(5, TimeUnit.SECONDS))
        // While the render is blocked the native release must not run.
        assertFalse(releaseFinished.await(100, TimeUnit.MILLISECONDS))

        allowRenderFinish.countDown()
        renderThread.join(5000)
        releaseThread.join(5000)
        assertTrue(releaseFinished.await(5, TimeUnit.SECONDS))
        assertEquals("rendered", renderResult.get())
        assertEquals(1, releases.get())

        // Calling release again must not free the native resource twice.
        gate.release { releases.incrementAndGet() }
        assertEquals(1, releases.get())
    }
}
