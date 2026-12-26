package com.morino23.athena.data

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import java.io.Closeable
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class PdfOcrResult(
    val paragraphs: List<String>,
    val text: String,
)

/** On-device Latin OCR for rendered PDF pages using the bundled ML Kit model. */
class PdfOcrExtractor : Closeable {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    private val lifecycle = PdfOcrLifecycle()
    private val taskGate = Mutex()
    private val recognizerClosed = AtomicBoolean(false)

    /**
     * Runs OCR on [bitmap], serializing ML Kit Tasks so the recognizer is never
     * driven concurrently. When [recycleWhenDone] is true the caller hands
     * ownership of [bitmap] to the extractor and it is recycled once the
     * underlying Task finishes (success, failure, cancellation or rejection).
     * Callers that keep the bitmap on screen (the PDF reader) pass false.
     */
    suspend fun recognize(bitmap: Bitmap, recycleWhenDone: Boolean = false): PdfOcrResult {
        val ownsBitmap = recycleWhenDone
        try {
            taskGate.lock()
        } catch (error: Throwable) {
            if (ownsBitmap) bitmap.recycleQuietly()
            throw error
        }

        var accepted = false
        var taskAttached = false
        val cleanupDone = AtomicBoolean(false)

        fun cleanupAfterTask() {
            if (!cleanupDone.compareAndSet(false, true)) return
            val closeRecognizer = if (accepted) lifecycle.finish() else false
            if (ownsBitmap) bitmap.recycleQuietly()
            taskGate.unlock()
            if (closeRecognizer) closeRecognizerOnce()
        }

        try {
            currentCoroutineContext().ensureActive()
            if (!lifecycle.tryStart()) {
                throw IllegalStateException("PdfOcrExtractor is closed")
            }
            accepted = true
            return suspendCancellableCoroutine { continuation ->
                val task = try {
                    recognizer.process(InputImage.fromBitmap(bitmap, 0))
                } catch (error: Throwable) {
                    cleanupAfterTask()
                    throw error
                }
                taskAttached = true
                task.addOnCompleteListener { completed ->
                    cleanupAfterTask()
                    if (!continuation.isActive) return@addOnCompleteListener
                    if (completed.isSuccessful) {
                        val recognized = completed.result
                        val paragraphs = recognized.textBlocks.mapNotNull { block -> normalize(block.text) }
                        continuation.resume(PdfOcrResult(paragraphs, paragraphs.joinToString("\n\n")))
                    } else {
                        continuation.resumeWithException(
                            completed.exception ?: IllegalStateException("OCR task failed")
                        )
                    }
                }
            }
        } catch (error: Throwable) {
            if (!taskAttached) cleanupAfterTask()
            throw error
        }
    }

    private fun normalize(raw: String): String? =
        raw.replace(Regex("\\s+"), " ").trim().takeIf { it.isNotEmpty() }

    override fun close() {
        if (lifecycle.close()) closeRecognizerOnce()
    }

    private fun closeRecognizerOnce() {
        if (recognizerClosed.compareAndSet(false, true)) {
            runCatching { recognizer.close() }
        }
    }

    private fun Bitmap.recycleQuietly() {
        runCatching { if (!isRecycled) recycle() }
    }
}
