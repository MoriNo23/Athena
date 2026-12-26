package com.morino23.athena.data

import java.util.concurrent.atomic.AtomicBoolean

/**
 * Lifetime guard for a native resource that renders on a worker thread.
 *
 * Closing is split into two steps: [markClosed] rejects new work immediately
 * without taking the render lock (so the main thread never waits for a native
 * render), and [release] waits for any in-flight render before disposing the
 * native handle. Release is idempotent and safe to schedule on an IO scope.
 */
internal class PdfRenderGate {
    private val closed = AtomicBoolean(false)
    private val releaseScheduled = AtomicBoolean(false)
    private val renderLock = Any()
    private var released = false

    val isClosed: Boolean get() = closed.get()

    /** Runs [block] unless the gate is closed, serialized with other renders. */
    fun <T> whileOpen(block: () -> T): T? = synchronized(renderLock) {
        if (closed.get()) null else block()
    }

    /** Rejects later renders immediately; true only for the first caller. */
    fun markClosed(): Boolean {
        closed.set(true)
        return releaseScheduled.compareAndSet(false, true)
    }

    /** Releases the native resource after the current render finishes. */
    fun release(block: () -> Unit) {
        synchronized(renderLock) {
            if (released) return
            released = true
            block()
        }
    }
}
