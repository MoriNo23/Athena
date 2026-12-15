package com.morino23.athena.data

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.Closeable
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class PdfOcrResult(
    val paragraphs: List<String>,
    val text: String,
)

/** On-device Latin OCR for rendered PDF pages using the bundled ML Kit model. */
class PdfOcrExtractor : Closeable {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun recognize(bitmap: Bitmap): PdfOcrResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)
        recognizer.process(image)
            .addOnSuccessListener { result ->
                val paragraphs = result.textBlocks.mapNotNull { block -> normalize(block.text) }
                val text = paragraphs.joinToString("\n\n")
                if (continuation.isActive) {
                    continuation.resume(PdfOcrResult(paragraphs, text))
                }
            }
            .addOnFailureListener { error ->
                if (continuation.isActive) {
                    continuation.resumeWithException(error)
                }
            }
    }

    private fun normalize(raw: String): String? =
        raw.replace(Regex("\\s+"), " ").trim().takeIf { it.isNotEmpty() }

    override fun close() {
        runCatching { recognizer.close() }
    }
}
