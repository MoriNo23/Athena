package com.morino23.athena.data

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File

/**
 * Bitmap decoding with a destination bound. Covers, teleprompter backgrounds
 * and EPUB illustrations used to be decoded at full resolution (a phone photo
 * can easily be 12–48 MP and OOM the process); sampling keeps them bounded
 * without touching the original files.
 */
object ImageDecode {
    fun sampleSize(width: Int, height: Int, maxWidth: Int?, maxHeight: Int?): Int {
        if (width <= 0 || height <= 0) return 1
        var sample = 1
        while (
            (maxWidth != null && width / sample > maxWidth) ||
            (maxHeight != null && height / sample > maxHeight)
        ) {
            sample *= 2
        }
        return sample
    }

    fun decodeBytes(bytes: ByteArray, maxWidth: Int? = null, maxHeight: Int? = null): Bitmap? {
        if (bytes.isEmpty()) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxWidth, maxHeight)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) }.getOrNull()
    }

    fun decodeFile(file: File, maxWidth: Int? = null, maxHeight: Int? = null): Bitmap? {
        if (!file.exists() || file.length() <= 0L) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        runCatching { BitmapFactory.decodeFile(file.absolutePath, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxWidth, maxHeight)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return runCatching { BitmapFactory.decodeFile(file.absolutePath, options) }.getOrNull()
    }
}
