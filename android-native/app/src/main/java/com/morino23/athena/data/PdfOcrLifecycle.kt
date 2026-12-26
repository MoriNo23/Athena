package com.morino23.athena.data

/**
 * Tracks accepted OCR tasks so the ML Kit recognizer is closed only after the
 * last in-flight Task completes. Pure state machine, covered by JVM tests.
 */
internal class PdfOcrLifecycle {
    private val lock = Any()
    private var closed = false
    private var activeTasks = 0

    /** Registers a task; false when the extractor is already closed. */
    fun tryStart(): Boolean {
        synchronized(lock) {
            if (closed) return false
            activeTasks += 1
            return true
        }
    }

    /** Marks an accepted task finished; true when the recognizer can close now. */
    fun finish(): Boolean {
        synchronized(lock) {
            if (activeTasks > 0) activeTasks -= 1
            return closed && activeTasks == 0
        }
    }

    /** Marks the extractor closed; true when no task remains to wait for. */
    fun close(): Boolean {
        synchronized(lock) {
            if (closed) return false
            closed = true
            return activeTasks == 0
        }
    }
}
