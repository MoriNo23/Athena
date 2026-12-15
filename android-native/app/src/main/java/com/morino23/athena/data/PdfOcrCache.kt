package com.morino23.athena.data

import android.content.Context
import java.io.File

/** Per-book, per-page OCR cache stored as plain UTF-8 text. */
class PdfOcrCache(context: Context) {
    private val root = File(context.applicationContext.filesDir, "ocr").apply { mkdirs() }

    private fun fileFor(bookId: String, page: Int): File =
        File(File(root, bookId), "$page.txt")

    fun read(bookId: String, page: Int): String? = runCatching {
        fileFor(bookId, page).takeIf { it.exists() && it.isFile }
            ?.readText()
            ?.takeIf { it.isNotBlank() }
    }.getOrNull()

    fun write(bookId: String, page: Int, text: String) {
        if (text.isBlank()) return
        runCatching {
            val file = fileFor(bookId, page)
            file.parentFile?.mkdirs()
            file.writeText(text)
        }
    }
}
