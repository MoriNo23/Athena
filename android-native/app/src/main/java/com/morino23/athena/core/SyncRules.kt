package com.morino23.athena.core

import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/** Pure helpers shared by the native server-pull sync. */
object SyncRules {
    data class SyncStamp(val lastReadAt: Long?, val currentPage: Int)

    /** Per-book auto-sync conflict rule: the most recently read side wins;
     *  on a timestamp tie the side further into the book wins. */
    fun localShouldPush(local: SyncStamp, server: SyncStamp): Boolean {
        val localAt = local.lastReadAt ?: 0L
        val serverAt = server.lastReadAt ?: 0L
        return if (localAt != serverAt) localAt > serverAt else local.currentPage > server.currentPage
    }

    data class BookIdentity(
        val id: String,
        val fileName: String,
        val totalPages: Int,
    )

    private val ID_PATTERN = Regex("^[a-z0-9][a-z0-9_-]{7,63}$", RegexOption.IGNORE_CASE)
    private val DATE_FORMATS = listOf(
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX",
        "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
        "yyyy-MM-dd'T'HH:mm:ss'Z'",
        "yyyy-MM-dd'T'HH:mm:ss.SSS",
        "yyyy-MM-dd'T'HH:mm:ss",
        "yyyy-MM-dd",
    )

    /** Trim, add http:// when missing and drop trailing slashes. */
    fun normalizeBaseUrl(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val withScheme = if (trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true)
        ) {
            trimmed
        } else {
            "http://$trimmed"
        }
        val normalized = withScheme.trimEnd('/')
        return runCatching {
            val url = URL(normalized)
            if (url.host.isNullOrBlank()) null else normalized
        }.getOrNull()
    }

    fun safeExtension(fileName: String?): String? {
        val lower = fileName?.trim()?.lowercase() ?: return null
        return when {
            lower.endsWith(".pdf") -> "pdf"
            lower.endsWith(".epub") -> "epub"
            else -> null
        }
    }

    /** Incoming id must match the house pattern and be free. */
    fun idAceptable(id: String?, used: Set<String>): String? {
        if (id == null || !ID_PATTERN.matches(id) || used.contains(id)) return null
        return id
    }

    /** Identity convention: id first, then fileName + totalPages. */
    fun matchBook(
        incomingId: String?,
        fileName: String,
        totalPages: Int,
        existing: List<BookIdentity>,
    ): BookIdentity? {
        if (incomingId != null) {
            existing.firstOrNull { it.id == incomingId }?.let { return it }
        }
        return existing.firstOrNull {
            it.fileName == fileName && it.totalPages == totalPages
        }
    }

    fun parseServerDate(raw: String?): Long? {
        val text = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        for (pattern in DATE_FORMATS) {
            try {
                val format = SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                    isLenient = false
                }
                return format.parse(text)?.time ?: continue
            } catch (_: Exception) {
                // try the next accepted server format
            }
        }
        return null
    }

    fun formatServerDate(millis: Long?): String? {
        val value = millis ?: return null
        val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        return format.format(java.util.Date(value))
    }
}
