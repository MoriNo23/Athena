package com.morino23.athena.data

import android.content.Context
import android.graphics.BitmapFactory
import com.morino23.athena.core.SyncRules
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

data class SyncReport(
    val added: Int,
    val updated: Int,
    val filesDownloaded: Int,
    val vocabItems: Int,
)

/**
 * Manual pull from the desktop server ("el ordenador manda"): imports books,
 * files, covers, progress, sessions, badges and vocabulary. Local-only books
 * are never deleted. Mirror of the Capacitor traerDe bridge.
 */
class ServerSync(context: Context) {
    private val appContext = context.applicationContext
    private val db = AthenaDatabase(appContext)
    private val booksDir = File(appContext.filesDir, "books").apply { mkdirs() }
    private val coversDir = File(appContext.filesDir, "covers").apply { mkdirs() }

    suspend fun pull(baseUrlRaw: String, token: String): SyncReport = withContext(Dispatchers.IO) {
        val baseUrl = SyncRules.normalizeBaseUrl(baseUrlRaw)
            ?: throw IllegalArgumentException("Escribe la dirección del ordenador")
        val tokenValue = token.trim()

        val booksJson = requestText(baseUrl, "/api/books", tokenValue, 30_000)
        val booksArray = JSONObject(booksJson).optJSONArray("books") ?: JSONArray()
        val localBooks = db.listBooks().toMutableList()
        val identities = localBooks
            .map { SyncRules.BookIdentity(it.id, it.fileName, it.totalPages) }
            .toMutableList()

        var added = 0
        var updated = 0
        var filesDownloaded = 0

        for (index in 0 until booksArray.length()) {
            val obj = booksArray.optJSONObject(index) ?: continue
            val title = obj.stringOrNull("title")?.trim()
            if (title.isNullOrEmpty()) continue
            val fileName = obj.stringOrNull("fileName")?.trim()
            if (fileName.isNullOrEmpty()) continue
            val totalPages = obj.optInt("totalPages", 0)
            if (totalPages < 1) continue

            val incomingId = obj.stringOrNull("id")
            val matched = SyncRules.matchBook(incomingId, fileName, totalPages, identities)
            val usedIds = identities.map { it.id }.toSet()
            val bookId = matched?.id
                ?: SyncRules.idAceptable(incomingId, usedIds)
                ?: "b" + UUID.randomUUID().toString().replace("-", "").take(16)
            val existingBook = localBooks.firstOrNull { it.id == bookId }
            val isNew = existingBook == null

            val extension = SyncRules.safeExtension(fileName)
                ?: SyncRules.safeExtension(obj.stringOrNull("filePath"))
                ?: SyncRules.safeExtension(obj.stringOrNull("archivoUrl"))
                ?: "pdf"
            val expectedFilePath = "books/$bookId.$extension"
            val localFilePath = existingBook?.filePath?.takeIf {
                File(appContext.filesDir, it).exists()
            } ?: expectedFilePath
            val localFile = File(appContext.filesDir, localFilePath)
            var fileMissingAt = obj.dateOrNull("fileMissingAt")
            var downloadedFile = false

            if (!localFile.exists()) {
                val fileUrl = obj.stringOrNull("archivoUrl") ?: "/api/books/$bookId/file"
                downloadedFile = downloadFile(baseUrl, fileUrl, tokenValue, localFile)
                if (downloadedFile) {
                    filesDownloaded++
                    fileMissingAt = null
                } else if (fileMissingAt == null) {
                    fileMissingAt = System.currentTimeMillis()
                }
            }

            var coverPath = existingBook?.coverPath?.takeIf {
                File(appContext.filesDir, it).exists()
            }
            val coverUrl = obj.stringOrNull("coverUrl")
            if (coverUrl != null) {
                val coverBytes = runCatching {
                    requestBytes(baseUrl, coverUrl, tokenValue, 30_000)
                }.getOrNull()
                if (coverBytes != null && coverBytes.isNotEmpty()) {
                    val bitmap = runCatching {
                        BitmapFactory.decodeByteArray(coverBytes, 0, coverBytes.size)
                    }.getOrNull()
                    if (bitmap != null) {
                        val coverFile = File(coversDir, "$bookId.jpg")
                        val saved = runCatching {
                            coverFile.outputStream().use { out ->
                                bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 84, out)
                            }
                        }.getOrDefault(false)
                        bitmap.recycle()
                        if (saved) coverPath = "covers/$bookId.jpg"
                    }
                }
            }

            val sessions = parseSessions(obj.optJSONArray("sessions"))
            val badge = parseBadge(obj.optJSONObject("badge"))
            val extras = when (val raw = obj.opt("extras")) {
                null, JSONObject.NULL -> null
                is JSONObject, is JSONArray -> raw.toString()
                else -> null
            }
            val now = System.currentTimeMillis()
            val row = SyncedBook(
                id = bookId,
                title = title,
                author = obj.stringOrNull("author"),
                fileName = fileName,
                filePath = localFilePath,
                coverPath = coverPath,
                totalPages = totalPages,
                currentPage = obj.optInt("currentPage", 1).coerceIn(1, totalPages),
                milestones = obj.intOrNull("milestones"),
                dailyGoal = obj.intOrNull("dailyGoal"),
                extras = extras,
                finishedAt = obj.dateOrNull("finishedAt"),
                readCount = obj.optInt("readCount", 0),
                createdAt = obj.dateOrNull("createdAt") ?: now,
                lastReadAt = obj.dateOrNull("lastReadAt"),
                origin = obj.stringOrNull("origin") ?: "subido",
                fileHash = obj.stringOrNull("fileHash"),
                fileBytes = obj.numberOrNull("fileBytes"),
                fileMtime = obj.doubleOrNull("fileMtime"),
                fileMissingAt = fileMissingAt,
                sessions = sessions,
                badge = badge,
            )
            db.upsertSyncedBook(row)

            if (isNew) {
                added++
                identities += SyncRules.BookIdentity(bookId, fileName, totalPages)
                localBooks += Book(
                    id = bookId,
                    title = title,
                    author = row.author,
                    fileName = fileName,
                    filePath = localFilePath,
                    coverPath = coverPath,
                    totalPages = totalPages,
                    currentPage = row.currentPage,
                    createdAt = row.createdAt,
                    lastReadAt = row.lastReadAt,
                )
            } else {
                updated++
                val idx = identities.indexOfFirst { it.id == bookId }
                if (idx >= 0) identities[idx] = SyncRules.BookIdentity(bookId, fileName, totalPages)
                val oldIdx = localBooks.indexOfFirst { it.id == bookId }
                if (oldIdx >= 0) {
                    localBooks[oldIdx] = localBooks[oldIdx].copy(
                        title = title,
                        author = row.author,
                        fileName = fileName,
                        filePath = localFilePath,
                        coverPath = coverPath,
                        totalPages = totalPages,
                        currentPage = row.currentPage,
                        lastReadAt = row.lastReadAt,
                    )
                }
            }
        }

        var vocabItems = 0
        val vocabJson = runCatching { requestText(baseUrl, "/api/vocab", tokenValue, 30_000) }.getOrNull()
        if (vocabJson != null) {
            val vocabArray = runCatching {
                JSONObject(vocabJson).optJSONArray("vocabulary")
            }.getOrNull() ?: JSONArray()
            val entries = mutableListOf<SyncedVocab>()
            for (i in 0 until vocabArray.length()) {
                val v = vocabArray.optJSONObject(i) ?: continue
                val word = v.stringOrNull("word") ?: continue
                val lang = v.stringOrNull("lang") ?: continue
                entries += SyncedVocab(
                    id = v.stringOrNull("id") ?: "v" + UUID.randomUUID().toString().replace("-", "").take(16),
                    word = word,
                    lang = lang,
                    short = v.stringOrNull("short") ?: word,
                    bookId = v.stringOrNull("bookId"),
                    bookTitle = v.stringOrNull("bookTitle") ?: "",
                    page = v.optInt("page", 1),
                    createdAt = v.dateOrNull("createdAt") ?: System.currentTimeMillis(),
                )
            }
            if (entries.isNotEmpty()) {
                db.upsertSyncedVocab(entries)
                vocabItems = entries.size
            }
        }

        SyncReport(
            added = added,
            updated = updated,
            filesDownloaded = filesDownloaded,
            vocabItems = vocabItems,
        )
    }

    private fun parseSessions(array: JSONArray?): List<SyncedSession> {
        if (array == null) return emptyList()
        val out = mutableListOf<SyncedSession>()
        for (i in 0 until array.length()) {
            val s = array.optJSONObject(i) ?: continue
            val date = s.dateOrNull("date") ?: continue
            val pages = s.optInt("pagesRead", 0).coerceAtLeast(0)
            val minutes = s.optInt("minutes", 0).coerceAtLeast(0)
            if (pages == 0 && minutes == 0) continue
            out += SyncedSession(pagesRead = pages, minutes = minutes, date = date)
        }
        return out
    }

    private fun parseBadge(obj: JSONObject?): SyncedBadge? {
        if (obj == null) return null
        return SyncedBadge(
            id = obj.stringOrNull("id"),
            tier = obj.optInt("tier", 1).coerceAtLeast(1),
            readings = obj.optInt("readings", 1).coerceAtLeast(1),
            earnedAt = obj.dateOrNull("earnedAt"),
            updatedAt = obj.dateOrNull("updatedAt"),
        )
    }

    private fun requestText(
        baseUrl: String,
        path: String,
        token: String,
        readTimeoutMs: Int,
    ): String {
        val conn = open(baseUrl, path, token, readTimeoutMs, "application/json")
        return try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val apiError = runCatching { JSONObject(text).optString("error") }.getOrNull()
                throw IOException(apiError?.takeIf { it.isNotBlank() } ?: "El ordenador respondió $code")
            }
            text
        } finally {
            conn.disconnect()
        }
    }

    private fun requestBytes(
        baseUrl: String,
        path: String,
        token: String,
        readTimeoutMs: Int,
    ): ByteArray? {
        val conn = open(baseUrl, path, token, readTimeoutMs, "*/*")
        return try {
            if (conn.responseCode !in 200..299) return null
            conn.inputStream.use { it.readBytes() }
        } finally {
            conn.disconnect()
        }
    }

    private fun downloadFile(
        baseUrl: String,
        path: String,
        token: String,
        destination: File,
    ): Boolean {
        val conn = open(baseUrl, path, token, 180_000, "*/*")
        return try {
            if (conn.responseCode !in 200..299) return false
            destination.parentFile?.mkdirs()
            conn.inputStream.use { input ->
                destination.outputStream().use { output -> input.copyTo(output) }
            }
            true
        } catch (_: Exception) {
            destination.delete()
            false
        } finally {
            conn.disconnect()
        }
    }

    private fun open(
        baseUrl: String,
        path: String,
        token: String,
        readTimeoutMs: Int,
        accept: String,
    ): HttpURLConnection {
        val absolute = when {
            path.startsWith("http://") || path.startsWith("https://") -> path
            path.startsWith("/") -> baseUrl + path
            else -> "$baseUrl/$path"
        }
        val conn = URL(absolute).openConnection() as HttpURLConnection
        conn.requestMethod = "GET"
        conn.connectTimeout = 15_000
        conn.readTimeout = readTimeoutMs
        conn.setRequestProperty("Accept", accept)
        if (token.isNotBlank()) conn.setRequestProperty("X-Athena-Token", token)
        return conn
    }

    private fun JSONObject.stringOrNull(key: String): String? =
        if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotBlank() }

    private fun JSONObject.intOrNull(key: String): Int? =
        if (!has(key) || isNull(key)) null else optInt(key)

    private fun JSONObject.numberOrNull(key: String): Long? =
        if (!has(key) || isNull(key)) null else optLong(key)

    private fun JSONObject.doubleOrNull(key: String): Double? =
        if (!has(key) || isNull(key)) null else optDouble(key).takeIf { !it.isNaN() }

    private fun JSONObject.dateOrNull(key: String): Long? =
        stringOrNull(key)?.let { SyncRules.parseServerDate(it) }
}
