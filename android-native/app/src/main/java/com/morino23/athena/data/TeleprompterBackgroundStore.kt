package com.morino23.athena.data

import android.content.Context
import android.net.Uri
import android.util.Base64
import java.io.File
import java.io.IOException

/** Local cache and import for the custom teleprompter background image. */
class TeleprompterBackgroundStore(context: Context) {
    private val appContext = context.applicationContext
    private val dir = File(appContext.filesDir, "teleprompter").apply { mkdirs() }

    fun file(path: String?): File? = path?.takeIf { it.isNotBlank() }?.let { File(it) }

    fun import(uri: Uri): String {
        val resolver = appContext.contentResolver
        val mime = resolver.getType(uri).orEmpty()
        val ext = when (mime) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            "image/avif" -> "avif"
            else -> "jpg"
        }
        val out = File(dir, "tp-fondo-${System.currentTimeMillis()}.$ext")
        resolver.openInputStream(uri)?.use { input ->
            out.outputStream().use { output -> input.copyTo(output) }
        } ?: throw IOException("cannot open image")
        if (out.length() > MAX_BYTES) {
            out.delete()
            throw IOException("image too large")
        }
        return out.absolutePath
    }

    fun saveBytes(bytes: ByteArray): String? {
        if (bytes.isEmpty() || bytes.size > MAX_BYTES) return null
        val out = File(dir, "tp-fondo-${System.currentTimeMillis()}.jpg")
        return runCatching {
            out.outputStream().use { it.write(bytes) }
            out.absolutePath
        }.getOrNull()
    }

    fun saveDataUrl(dataUrl: String): String? {
        val comma = dataUrl.indexOf(',')
        if (!dataUrl.startsWith("data:image/") || comma <= 0) return null
        val header = dataUrl.substring(0, comma)
        val ext = when {
            header.contains("image/png") -> "png"
            header.contains("image/webp") -> "webp"
            header.contains("image/avif") -> "avif"
            else -> "jpg"
        }
        val bytes = runCatching {
            Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
        }.getOrNull() ?: return null
        if (bytes.size > MAX_BYTES) return null
        val out = File(dir, "tp-fondo-${System.currentTimeMillis()}.$ext")
        return runCatching {
            out.outputStream().use { it.write(bytes) }
            out.absolutePath
        }.getOrNull()
    }

    fun delete(path: String?) {
        file(path)?.let { runCatching { it.delete() } }
    }

    private companion object {
        const val MAX_BYTES = 8 * 1024 * 1024L
    }
}
