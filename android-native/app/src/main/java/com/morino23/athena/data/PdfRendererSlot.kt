package com.morino23.athena.data

import java.io.Closeable

/**
 * Keeps the renderer opened by a screen in a plain reference, so disposal can
 * close it even if composition leaves before the new state is recomposed.
 */
internal class PdfRendererSlot : Closeable {
    private var current: PdfPageRenderer? = null

    fun replace(renderer: PdfPageRenderer) {
        val previous = current
        current = renderer
        previous?.close()
    }

    override fun close() {
        val renderer = current
        current = null
        renderer?.close()
    }
}
