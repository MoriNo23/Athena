package com.morino23.athena.core

import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/** Pure helpers shared by the native server-pull sync. */
object SyncRules {
    data class SyncStamp(val lastReadAt: Long?, val currentPage: Int)

    sealed interface SyncBasePayload {
        data object Omit : SyncBasePayload
        data object ExpectAbsent : SyncBasePayload
        data class Expect(val lastReadAt: String?, val currentPage: Int) : SyncBasePayload
    }

    /** Manual push omits the base (sender wins); auto-sync always conditions
     *  its write, including "the book was absent on the server" for new books. */
    fun syncBasePayload(automatic: Boolean, match: SyncStamp?): SyncBasePayload {
        if (!automatic) return SyncBasePayload.Omit
        if (match == null) return SyncBasePayload.ExpectAbsent
        return SyncBasePayload.Expect(formatServerDate(match.lastReadAt), match.currentPage)
    }

    fun isConflictStatus(code: Int): Boolean = code == 409

    /** Per-book auto-sync conflict rule: the most recently read side wins;
     *  on a timestamp tie the side further into the book wins. */
    fun localShouldPush(local: SyncStamp, server: SyncStamp): Boolean {
        val localAt = local.lastReadAt ?: 0L
        val serverAt = server.lastReadAt ?: 0L
        return if (localAt != serverAt) localAt > serverAt else local.currentPage > server.currentPage
    }

    /** Progress snapshot stored in the Book/Badge tables. */
    data class ProgressState(
        val currentPage: Int,
        val lastReadAt: Long?,
        val readCount: Int = 0,
        val finishedAt: Long? = null,
    )

    data class BadgeState(
        val id: String?,
        val tier: Int,
        val readings: Int,
        val earnedAt: Long?,
        val updatedAt: Long?,
    )

    data class MergedProgress(
        val usedLocal: Boolean,
        val currentPage: Int,
        val lastReadAt: Long?,
        val readCount: Int,
        val finishedAt: Long?,
        val badge: BadgeState?,
    )

    /**
     * The pulled server snapshot replaces the local progress only when its
     * reading stamp is strictly newer. On a tie the phone's side is kept, so
     * an older (or equal) snapshot never rolls back progress or the badge.
     */
    fun remoteProgressWins(local: ProgressState, remote: ProgressState): Boolean {
        val localAt = local.lastReadAt ?: 0L
        val remoteAt = remote.lastReadAt ?: 0L
        return if (localAt != remoteAt) remoteAt > localAt else remote.currentPage > local.currentPage
    }

    /**
     * Merge the progress bundle (page, lastReadAt, readCount, finishedAt and
     * badge) from the most recently read side. The winner's bundle travels
     * together so a stale server snapshot cannot regress any of those fields.
     */
    fun mergeProgress(
        local: ProgressState,
        remote: ProgressState,
        localBadge: BadgeState?,
        remoteBadge: BadgeState?,
    ): MergedProgress {
        return if (remoteProgressWins(local, remote)) {
            MergedProgress(
                usedLocal = false,
                currentPage = remote.currentPage,
                lastReadAt = remote.lastReadAt,
                readCount = remote.readCount,
                finishedAt = remote.finishedAt,
                badge = remoteBadge,
            )
        } else {
            MergedProgress(
                usedLocal = true,
                currentPage = local.currentPage,
                lastReadAt = local.lastReadAt,
                readCount = local.readCount,
                finishedAt = local.finishedAt,
                badge = localBadge,
            )
        }
    }

    data class SessionEntry(
        val pagesRead: Int,
        val minutes: Int,
        val date: Long,
    )

    data class MergedSession(
        val id: String,
        val pagesRead: Int,
        val minutes: Int,
        val date: Long,
        val day: String,
    )

    /**
     * Merge local and pulled server daily sessions without ever dropping a day.
     * Rows are bucketed by local calendar day and each metric takes the maximum
     * of either side (never the sum: the same day can arrive in both snapshots
     * and summing would double count). Days present only on one side are kept.
     * Every result uses the stable `local-<book>-<day>` id that
     * `AthenaDatabase.addReadingSession` already writes, so later local reading
     * accumulates on the same row instead of creating a duplicate day.
     */
    fun mergeSessions(
        bookId: String,
        local: List<SessionEntry>,
        remote: List<SessionEntry>,
        zone: TimeZone = TimeZone.getDefault(),
    ): List<MergedSession> {
        val localDays = local.groupBy { ReadingStats.dayKey(it.date, zone) }
        val remoteDays = remote.groupBy { ReadingStats.dayKey(it.date, zone) }
        val days = (localDays.keys + remoteDays.keys).sorted()
        return days.map { day ->
            val localRows = localDays[day].orEmpty()
            val remoteRows = remoteDays[day].orEmpty()
            val pages = maxOf(
                localRows.maxOfOrNull { it.pagesRead.coerceAtLeast(0) } ?: 0,
                remoteRows.maxOfOrNull { it.pagesRead.coerceAtLeast(0) } ?: 0,
            )
            val minutes = maxOf(
                localRows.maxOfOrNull { it.minutes.coerceAtLeast(0) } ?: 0,
                remoteRows.maxOfOrNull { it.minutes.coerceAtLeast(0) } ?: 0,
            )
            // Keep the local timestamp when the day already existed here; a
            // remote-only day keeps its server date.
            val date = localRows.maxOfOrNull { it.date }
                ?: remoteRows.maxOfOrNull { it.date }
                ?: 0L
            MergedSession(
                id = "local-$bookId-$day",
                pagesRead = pages,
                minutes = minutes,
                date = date,
                day = day,
            )
        }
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
        if (trimmed.contains("://") &&
            !trimmed.startsWith("http://", ignoreCase = true) &&
            !trimmed.startsWith("https://", ignoreCase = true)
        ) {
            return null
        }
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
            when {
                url.host.isNullOrBlank() -> null
                url.protocol != "http" && url.protocol != "https" -> null
                url.protocol == "http" && !isPrivateHost(url.host) -> null
                else -> normalized
            }
        }.getOrNull()
    }

    /** HTTP is only allowed for loopback, LAN hostnames and private IPs:
        a public cleartext base URL would expose the token and the library. */
    fun isPrivateHost(rawHost: String): Boolean {
        val host = rawHost.trim().lowercase().removePrefix("[").removeSuffix("]")
        if (host.isEmpty()) return false
        if (host == "localhost" || host == "::1" || host == "0:0:0:0:0:0:0:1") return true
        if (host.endsWith(".local")) return true
        val v4 = host.split('.')
        if (v4.size == 4) {
            val octets = v4.map { it.toIntOrNull()?.takeIf { n -> n in 0..255 } ?: return false }
            val a = octets[0]
            val b = octets[1]
            return a == 10 ||
                a == 127 ||
                (a == 172 && b in 16..31) ||
                (a == 192 && b == 168) ||
                (a == 169 && b == 254)
        }
        if (host.contains(':')) {
            return host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")
        }
        // Single-label LAN name (e.g. "athena", "desktop"): no dot/TLD.
        return !host.contains('.')
    }

    /**
     * Resolves an API/file/cover path against the configured base URL and
     * refuses absolute URLs on another origin. Auth headers must never leave
     * the origin the user configured.
     */
    fun resolveServerUrl(baseUrlRaw: String, path: String): String? {
        val base = normalizeBaseUrl(baseUrlRaw) ?: return null
        if (path.contains("://") &&
            !path.startsWith("http://", ignoreCase = true) &&
            !path.startsWith("https://", ignoreCase = true)
        ) {
            return null
        }
        if (path.startsWith("http://", ignoreCase = true) ||
            path.startsWith("https://", ignoreCase = true)
        ) {
            val baseUrl = runCatching { URL(base) }.getOrNull() ?: return null
            val target = runCatching { URL(path) }.getOrNull() ?: return null
            if (target.protocol != baseUrl.protocol ||
                !target.host.equals(baseUrl.host, ignoreCase = true) ||
                effectivePort(target) != effectivePort(baseUrl)
            ) {
                return null
            }
            return path
        }
        return when {
            path.startsWith("/") -> base + path
            else -> "$base/$path"
        }
    }

    private fun effectivePort(url: URL): Int =
        if (url.port > 0) url.port else if (url.protocol == "https") 443 else 80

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
