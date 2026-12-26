package com.morino23.athena.data

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.launch
import java.io.Closeable
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/** Thin native wrapper around PdfRenderer with synchronized page rendering. */
class PdfPageRenderer private constructor(
    private val descriptor: ParcelFileDescriptor,
    private val renderer: PdfRenderer,
) : Closeable {
    private val gate = PdfRenderGate()

    val pageCount: Int = renderer.pageCount
    val isClosed: Boolean get() = gate.isClosed

    fun render(pageIndex: Int, targetWidth: Int): Bitmap? = gate.whileOpen {
        if (pageIndex !in 0 until pageCount) return@whileOpen null
        val page = renderer.openPage(pageIndex)
        try {
            val safeWidth = max(1, targetWidth)
            val scale = safeWidth.toFloat() / page.width.toFloat()
            val height = max(1, (page.height * scale).roundToInt())
            val bitmap = Bitmap.createBitmap(safeWidth, height, Bitmap.Config.ARGB_8888)
            bitmap.eraseColor(Color.WHITE)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            return@whileOpen bitmap
        } finally {
            page.close()
        }
    }

    override fun close() {
        if (gate.markClosed()) {
            AppIoScope.scope.launch {
                gate.release {
                    runCatching { renderer.close() }
                    runCatching { descriptor.close() }
                }
            }
        }
    }

    companion object {
        fun open(file: File): PdfPageRenderer {
            val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            try {
                return PdfPageRenderer(descriptor, PdfRenderer(descriptor))
            } catch (e: Exception) {
                runCatching { descriptor.close() }
                throw e
            }
        }
    }
}
