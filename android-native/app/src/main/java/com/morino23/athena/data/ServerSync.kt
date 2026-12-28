package com.morino23.athena.data

import android.content.Context
import android.util.Base64
import com.morino23.athena.core.ReadingReminderPlanner
import com.morino23.athena.core.SyncRules
import com.morino23.athena.i18n.NativeStrings
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

data class SyncReport(
    val added: Int,
    val updated: Int,
    val filesDownloaded: Int,
    val vocabItems: Int,
)

data class PushReport(
    val sentBooks: Int,
    val vocabItems: Int,
)

data class AutoSyncReport(
    val pushed: Int,
    val added: Int,
    val updated: Int,
    val filesDownloaded: Int,
    val vocabItems: Int,
)

private class SyncConflictException(message: String) : IOException(message)

/**
 * House copy sync with the desktop server: imports and pushes books, files,
 * covers, progress, sessions, badges and vocabulary. Local-only books are
 * never deleted. Server rules mirror `src/core/sync.ts` and `server/api.ts`.
 */
class ServerSync(context: Context) {
    private val appContext = context.applicationContext
    private val db = AthenaDatabase(appContext)
    private val booksDir = File(appContext.filesDir, "books").apply { mkdirs() }
    private val coversDir = File(appContext.filesDir, "covers").apply { mkdirs() }
    private val backgroundStore = TeleprompterBackgroundStore(appContext)

    suspend fun pull(
        baseUrlRaw: String,
        token: String,
        includeMeta: Boolean = true,
    ): SyncReport = withContext(Dispatchers.IO) {
        val baseUrl = SyncRules.normalizeBaseUrl(baseUrlRaw)
            ?: throw IllegalArgumentException(tr("sync.urlError"))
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
                val coverBytes = attempt {
                    requestBytes(baseUrl, coverUrl, tokenValue, 30_000)
                }.getOrNull()
                if (coverBytes != null && coverBytes.isNotEmpty()) {
                    val bitmap = attempt {
                        ImageDecode.decodeBytes(coverBytes, maxWidth = 640, maxHeight = 960)
                    }.getOrNull()
                    if (bitmap != null) {
                        val coverFile = File(coversDir, "$bookId.jpg")
                        val saved = attempt {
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
        if (includeMeta) {
            val vocabJson = attempt { requestText(baseUrl, "/api/vocab", tokenValue, 30_000) }.getOrNull()
            if (vocabJson != null) {
                val vocabArray = attempt {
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

            pullSettings(baseUrl, tokenValue)
        }

        SyncReport(
            added = added,
            updated = updated,
            filesDownloaded = filesDownloaded,
            vocabItems = vocabItems,
        )
    }

    /**
     * Continuous sync for a LAN connection: each book is pushed only when the
     * phone has the most recent reading (or the server lacks it), then the
     * server state is pulled so books from the computer also land here. Meta
     * (settings/vocabulary) keeps the explicit Pull/Push buttons.
     */
    suspend fun autoSync(baseUrlRaw: String, token: String): AutoSyncReport = withContext(Dispatchers.IO) {
        val baseUrl = SyncRules.normalizeBaseUrl(baseUrlRaw)
            ?: throw IllegalArgumentException(tr("sync.urlError"))
        val tokenValue = token.trim()
        // A failed or malformed /api/books must abort before any push: treating
        // it as an empty library would overwrite the server with every local
        // book (walking back newer desktop progress).
        val booksJson = requestText(baseUrl, "/api/books", tokenValue, 30_000)
        val remoteArray = JSONObject(booksJson).optJSONArray("books")
            ?: throw IOException(tr("library.loadError"))
        val remote = mutableListOf<RemoteBook>()
        for (i in 0 until remoteArray.length()) {
            val obj = remoteArray.optJSONObject(i) ?: continue
            remote += RemoteBook(
                id = obj.stringOrNull("id"),
                fileName = obj.stringOrNull("fileName"),
                totalPages = obj.optInt("totalPages", 0),
                lastReadAt = obj.dateOrNull("lastReadAt"),
                currentPage = obj.optInt("currentPage", 1),
                hasFile = obj.stringOrNull("filePath") != null && obj.dateOrNull("fileMissingAt") == null,
                hasCover = obj.stringOrNull("coverPath") != null,
            )
        }
        var pushed = 0
        for (book in db.exportBooks()) {
            val match = remote.firstOrNull { it.id == book.id }
                ?: remote.firstOrNull { it.fileName == book.fileName && it.totalPages == book.totalPages }
            val shouldPush = match == null || SyncRules.localShouldPush(
                SyncRules.SyncStamp(book.lastReadAt, book.currentPage),
                SyncRules.SyncStamp(match.lastReadAt, match.currentPage),
            )
            if (!shouldPush) continue
            val file = if (match == null || !match.hasFile) {
                File(appContext.filesDir, book.filePath).takeIf {
                    it.exists() && it.isFile && it.length() > 0
                }
            } else {
                null
            }
            val coverBytes = if (match == null || !match.hasCover) {
                book.coverPath?.let { relative ->
                    File(appContext.filesDir, relative).takeIf { it.exists() && it.isFile }?.readBytes()
                }
            } else {
                null
            }
            try {
                val stamp = match?.let { SyncRules.SyncStamp(it.lastReadAt, it.currentPage) }
                postBook(
                    baseUrl,
                    tokenValue,
                    bookJson(book, stamp, automatic = true),
                    file,
                    book.fileName,
                    coverBytes,
                )
                pushed++
            } catch (_: SyncConflictException) {
                // The server moved after our snapshot; pull below merges its newer state.
            }
        }
        val report = pull(baseUrl, tokenValue, includeMeta = false)
        AutoSyncReport(
            pushed = pushed,
            added = report.added,
            updated = report.updated,
            filesDownloaded = report.filesDownloaded,
            vocabItems = report.vocabItems,
        )
    }

    private data class RemoteBook(
        val id: String?,
        val fileName: String?,
        val totalPages: Int,
        val lastReadAt: Long?,
        val currentPage: Int,
        val hasFile: Boolean,
        val hasCover: Boolean,
    )

    /** The phone wins: send every local book (file + cover) and then meta. */
    suspend fun push(baseUrlRaw: String, token: String): PushReport = withContext(Dispatchers.IO) {
        val baseUrl = SyncRules.normalizeBaseUrl(baseUrlRaw)
            ?: throw IllegalArgumentException(tr("sync.urlError"))
        val tokenValue = token.trim()
        val books = db.exportBooks()
        for (book in books) {
            val file = File(appContext.filesDir, book.filePath).takeIf {
                it.exists() && it.isFile && it.length() > 0
            }
            val coverBytes = book.coverPath?.let { relative ->
                File(appContext.filesDir, relative).takeIf { it.exists() && it.isFile }?.readBytes()
            }
            postBook(baseUrl, tokenValue, bookJson(book), file, book.fileName, coverBytes)
        }
        val vocab = db.exportVocab()
        postMeta(baseUrl, tokenValue, vocab)
        PushReport(sentBooks = books.size, vocabItems = if (vocab.isNotEmpty()) vocab.size else 0)
    }

    private fun bookJson(
        book: SyncedBook,
        syncMatch: SyncRules.SyncStamp? = null,
        automatic: Boolean = false,
    ): String {
        val json = JSONObject()
        json.put("id", book.id)
        json.put("title", book.title)
        json.put("author", book.author ?: JSONObject.NULL)
        json.put("fileName", book.fileName)
        json.put("totalPages", book.totalPages)
        json.put("currentPage", book.currentPage)
        json.put("milestones", book.milestones ?: JSONObject.NULL)
        json.put("dailyGoal", book.dailyGoal ?: JSONObject.NULL)
        json.put("extras", extrasJson(book.extras) ?: JSONObject.NULL)
        json.put("finishedAt", SyncRules.formatServerDate(book.finishedAt) ?: JSONObject.NULL)
        json.put("readCount", book.readCount)
        json.put("lastReadAt", SyncRules.formatServerDate(book.lastReadAt) ?: JSONObject.NULL)
        json.put("createdAt", SyncRules.formatServerDate(book.createdAt) ?: JSONObject.NULL)
        val badge = book.badge?.let { b ->
            JSONObject().apply {
                put("tier", b.tier)
                put("readings", b.readings)
                put("earnedAt", SyncRules.formatServerDate(b.earnedAt) ?: JSONObject.NULL)
                put("updatedAt", SyncRules.formatServerDate(b.updatedAt) ?: JSONObject.NULL)
            }
        }
        json.put("badge", badge ?: JSONObject.NULL)
        val sessions = JSONArray()
        book.sessions.forEach { session ->
            sessions.put(
                JSONObject().apply {
                    put("pagesRead", session.pagesRead)
                    put("minutes", session.minutes)
                    put("date", SyncRules.formatServerDate(session.date) ?: JSONObject.NULL)
                }
            )
        }
        json.put("sessions", sessions)
        when (val base = SyncRules.syncBasePayload(automatic, syncMatch)) {
            SyncRules.SyncBasePayload.Omit -> {}
            SyncRules.SyncBasePayload.ExpectAbsent -> json.put("syncBase", JSONObject.NULL)
            is SyncRules.SyncBasePayload.Expect -> json.put(
                "syncBase",
                JSONObject().apply {
                    put("lastReadAt", base.lastReadAt ?: JSONObject.NULL)
                    put("currentPage", base.currentPage)
                },
            )
        }
        return json.toString()
    }

    private fun extrasJson(raw: String?): Any? {
        if (raw.isNullOrBlank()) return null
        return attempt { JSONObject(raw) }.getOrNull()
            ?: attempt { JSONArray(raw) }.getOrNull()
    }

    private fun postBook(
        baseUrl: String,
        token: String,
        bookJson: String,
        file: File?,
        fileName: String,
        coverBytes: ByteArray?,
    ) {
        val boundary = "----AthenaSync" + UUID.randomUUID().toString().replace("-", "")
        val crlf = "\r\n".toByteArray(Charsets.UTF_8)
        val jsonBytes = bookJson.toByteArray(Charsets.UTF_8)
        val bookHeader = ("--$boundary\r\n" +
            "Content-Disposition: form-data; name=\"book\"\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n\r\n").toByteArray(Charsets.UTF_8)
        val safeName = fileName.replace("\"", "_").ifBlank { file?.name ?: "libro.pdf" }
        val fileHeader = if (file != null) {
            val mime = if (safeName.lowercase().endsWith(".epub")) "application/epub+zip" else "application/pdf"
            ("--$boundary\r\n" +
                "Content-Disposition: form-data; name=\"file\"; filename=\"$safeName\"\r\n" +
                "Content-Type: $mime\r\n\r\n").toByteArray(Charsets.UTF_8)
        } else {
            null
        }
        val coverData = coverBytes?.let {
            "data:image/jpeg;base64," + Base64.encodeToString(it, Base64.NO_WRAP)
        }
        val coverHeader = coverData?.let {
            ("--$boundary\r\n" +
                "Content-Disposition: form-data; name=\"cover\"\r\n\r\n").toByteArray(Charsets.UTF_8)
        }
        val coverPayload = coverData?.toByteArray(Charsets.UTF_8)
        val closing = "--$boundary--\r\n".toByteArray(Charsets.UTF_8)

        var total = bookHeader.size.toLong() + jsonBytes.size + crlf.size
        if (file != null && fileHeader != null) total += fileHeader.size + file.length() + crlf.size
        if (coverHeader != null && coverPayload != null) total += coverHeader.size + coverPayload.size + crlf.size
        total += closing.size

        val conn = (URL("$baseUrl/api/sync/book").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 15_000
            readTimeout = 180_000
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            if (token.isNotBlank()) setRequestProperty("X-Athena-Token", token)
            setFixedLengthStreamingMode(total)
        }
        try {
            conn.outputStream.use { out ->
                out.write(bookHeader)
                out.write(jsonBytes)
                out.write(crlf)
                if (file != null && fileHeader != null) {
                    out.write(fileHeader)
                    FileInputStream(file).use { input -> input.copyTo(out) }
                    out.write(crlf)
                }
                if (coverHeader != null && coverPayload != null) {
                    out.write(coverHeader)
                    out.write(coverPayload)
                    out.write(crlf)
                }
                out.write(closing)
            }
            readResponse(conn, "sync.bookUploadError")
        } finally {
            conn.disconnect()
        }
    }

    private fun postMeta(baseUrl: String, token: String, vocab: List<SyncedVocab>) {
        val settings = fetchSettings(baseUrl, token)
        val appSettings = AppSettingsStore(appContext)
        val reminderStore = ReadingReminderStore(appContext)
        val reading = settings.optJSONObject("reading") ?: JSONObject().also { settings.put("reading", it) }
        reading.put("streakReminderTime", reminderStore.reminderTime ?: JSONObject.NULL)
        reading.put("dailyGoal", appSettings.dailyGoal)
        reading.put("font", appSettings.readerFont)
        reading.put("epubContinuous", appSettings.epubContinuous)
        settings.put("lang", appSettings.lang)
        val rail = settings.optJSONObject("rail") ?: JSONObject().also { settings.put("rail", it) }
        rail.put("segments", appSettings.railSegments)
        rail.put("theme", appSettings.railTheme)
        rail.put("position", appSettings.railPosition)
        rail.put("showLabels", appSettings.railShowLabels)
        rail.put("celebrate", appSettings.railCelebrate)
        val teleprompter = settings.optJSONObject("teleprompter") ?: JSONObject().also {
            settings.put("teleprompter", it)
        }
        teleprompter.put("wps", appSettings.teleprompterWps.toDouble())
        teleprompter.put("fontScale", appSettings.teleprompterFontScale.toDouble())
        teleprompter.put("auto", appSettings.teleprompterAuto)
        teleprompter.put("sound", appSettings.teleprompterSound)
        teleprompter.put("tarjetasPorFrase", appSettings.teleprompterCardsBySentence)
        teleprompter.put("instante", appSettings.teleprompterInstant)
        teleprompter.put("guideStyle", appSettings.teleprompterGuide)
        teleprompter.put("headingStyle", appSettings.teleprompterHeadingStyle)
        teleprompter.put("descansoMin", appSettings.teleprompterDescansoMin)
        val background = appSettings.teleprompterBackground
        if (background == "imagen") {
            val local = backgroundStore.file(appSettings.teleprompterBackgroundPath)
                ?.takeIf { it.exists() && it.isFile }
            var remote = appSettings.teleprompterBackgroundRemote
            if (local != null && (remote.isBlank() || remote.startsWith("data:"))) {
                val uploaded = uploadBackground(baseUrl, token, local)
                remote = uploaded
                appSettings.teleprompterBackgroundRemote = uploaded
            }
            if (remote.startsWith("/uploads/")) {
                teleprompter.put("fondo", "imagen")
                teleprompter.put("fondoRuta", remote)
                teleprompter.put("fondoFiltro", appSettings.teleprompterBackgroundFilter)
            }
        } else {
            teleprompter.put("fondo", background)
            teleprompter.put("fondoFiltro", appSettings.teleprompterBackgroundFilter)
        }

        val bodyJson = JSONObject().apply { put("settings", settings) }
        if (vocab.isNotEmpty()) {
            val array = JSONArray()
            vocab.forEach { entry ->
                array.put(
                    JSONObject().apply {
                        put("word", entry.word)
                        put("lang", entry.lang)
                        put("short", entry.short)
                        put("bookId", entry.bookId ?: JSONObject.NULL)
                        put("bookTitle", entry.bookTitle)
                        put("page", entry.page)
                        put("createdAt", SyncRules.formatServerDate(entry.createdAt) ?: JSONObject.NULL)
                    }
                )
            }
            bodyJson.put("vocab", array)
        }
        val body = bodyJson.toString().toByteArray(Charsets.UTF_8)
        val conn = (URL("$baseUrl/api/sync/meta").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 15_000
            readTimeout = 60_000
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            if (token.isNotBlank()) setRequestProperty("X-Athena-Token", token)
            setFixedLengthStreamingMode(body.size)
        }
        try {
            conn.outputStream.use { out -> out.write(body) }
            readResponse(conn, "sync.metaUploadError")
        } finally {
            conn.disconnect()
        }
    }

    private fun readResponse(conn: HttpURLConnection, fallbackErrorKey: String) {
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        if (code !in 200..299) {
            // El servidor habla español fijo; la app traduce su propio error
            // en lugar de pintar el texto crudo en otra lengua.
            val message = tr(fallbackErrorKey)
            if (SyncRules.isConflictStatus(code)) throw SyncConflictException(message)
            throw IOException(message)
        }
    }

    private fun fetchSettings(baseUrl: String, token: String): JSONObject {
        val text = requestText(baseUrl, "/api/settings", token, 30_000)
        return JSONObject(text).optJSONObject("settings") ?: JSONObject()
    }

    private fun uploadBackground(baseUrl: String, token: String, file: File): String {
        val boundary = "----AthenaBg" + UUID.randomUUID().toString().replace("-", "")
        val mime = when (file.extension.lowercase()) {
            "png" -> "image/png"
            "webp" -> "image/webp"
            "avif" -> "image/avif"
            else -> "image/jpeg"
        }
        val safeName = "tp-fondo.${file.extension.ifBlank { "jpg" }}"
        val header = ("--$boundary\r\n" +
            "Content-Disposition: form-data; name=\"file\"; filename=\"$safeName\"\r\n" +
            "Content-Type: $mime\r\n\r\n").toByteArray(Charsets.UTF_8)
        val crlf = "\r\n".toByteArray(Charsets.UTF_8)
        val closing = "--$boundary--\r\n".toByteArray(Charsets.UTF_8)
        val total = header.size.toLong() + file.length() + crlf.size + closing.size
        val conn = (URL("$baseUrl/api/teleprompter/fondo").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 15_000
            readTimeout = 60_000
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            if (token.isNotBlank()) setRequestProperty("X-Athena-Token", token)
            setFixedLengthStreamingMode(total)
        }
        try {
            conn.outputStream.use { out ->
                out.write(header)
                FileInputStream(file).use { input -> input.copyTo(out) }
                out.write(crlf)
                out.write(closing)
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                throw IOException(tr("sync.backgroundUploadError"))
            }
            val ruta = JSONObject(text).optString("ruta")
            if (!ruta.startsWith("/uploads/")) throw IOException(tr("sync.backgroundUploadError"))
            return ruta
        } finally {
            conn.disconnect()
        }
    }

    private fun pullSettings(baseUrl: String, token: String) {
        val settings = attempt { fetchSettings(baseUrl, token) }.getOrNull() ?: return
        val appSettings = AppSettingsStore(appContext)
        val lang = settings.optString("lang")
        if (lang in NativeStrings.LANGS) appSettings.lang = lang
        settings.optJSONObject("rail")?.let { rail ->
            if (rail.has("segments") && !rail.isNull("segments")) {
                appSettings.railSegments = rail.optInt("segments", 10).coerceIn(4, 24)
            }
            if (rail.has("theme")) {
                val theme = rail.optString("theme")
                if (theme in AppSettingsStore.RAIL_THEMES) appSettings.railTheme = theme
            }
            if (rail.has("position")) {
                val position = rail.optString("position")
                if (position in AppSettingsStore.RAIL_POSITIONS) appSettings.railPosition = position
            }
            if (rail.has("showLabels")) appSettings.railShowLabels = rail.optBoolean("showLabels", true)
            if (rail.has("celebrate")) appSettings.railCelebrate = rail.optBoolean("celebrate", true)
        }
        settings.optJSONObject("teleprompter")?.let { tp ->
            if (tp.has("wps") && !tp.isNull("wps")) {
                val wps = tp.optDouble("wps")
                if (!wps.isNaN()) appSettings.teleprompterWps = wps.toFloat()
            }
            if (tp.has("fontScale") && !tp.isNull("fontScale")) {
                val fontScale = tp.optDouble("fontScale")
                if (!fontScale.isNaN()) appSettings.teleprompterFontScale = fontScale.toFloat()
            }
            if (tp.has("auto")) appSettings.teleprompterAuto = tp.optBoolean("auto", false)
            if (tp.has("sound")) appSettings.teleprompterSound = tp.optBoolean("sound", true)
            if (tp.has("tarjetasPorFrase")) {
                appSettings.teleprompterCardsBySentence = tp.optBoolean("tarjetasPorFrase", true)
            }
            if (tp.has("instante")) appSettings.teleprompterInstant = tp.optBoolean("instante", false)
            if (tp.has("guideStyle")) {
                val guide = tp.optString("guideStyle")
                if (guide == "foco" || guide == "barrido") appSettings.teleprompterGuide = guide
            }
            if (tp.has("headingStyle")) {
                val style = tp.optString("headingStyle")
                if (style == "texto" || style == "coreografiados") appSettings.teleprompterHeadingStyle = style
            }
            if (tp.has("descansoMin") && !tp.isNull("descansoMin")) {
                appSettings.teleprompterDescansoMin = tp.optInt("descansoMin", 0)
            }
            if (tp.has("fondo")) {
                val fondo = tp.optString("fondo")
                val ruta = tp.optString("fondoRuta")
                if (fondo == "imagen" && ruta.isNotBlank()) {
                    val oldPath = appSettings.teleprompterBackgroundPath
                    val localPath = when {
                        ruta.startsWith("data:image/") -> backgroundStore.saveDataUrl(ruta)
                        ruta.startsWith("/uploads/") -> attempt {
                            val encoded = URLEncoder.encode(ruta, "UTF-8")
                            val bytes = requestBytes(
                                baseUrl,
                                "/api/teleprompter/fondo?ruta=$encoded",
                                token,
                                30_000,
                            )
                            bytes?.let { backgroundStore.saveBytes(it) }
                        }.getOrNull()
                        else -> null
                    }
                    if (localPath != null) {
                        if (oldPath.isNotBlank() && oldPath != localPath) backgroundStore.delete(oldPath)
                        appSettings.teleprompterBackgroundPath = localPath
                        appSettings.teleprompterBackgroundRemote = if (ruta.startsWith("/uploads/")) ruta else ""
                        appSettings.teleprompterBackground = "imagen"
                    } else if (oldPath.isNotBlank() && File(oldPath).exists()) {
                        appSettings.teleprompterBackgroundRemote = if (ruta.startsWith("/uploads/")) ruta else ""
                        appSettings.teleprompterBackground = "imagen"
                    } else {
                        appSettings.teleprompterBackgroundRemote = if (ruta.startsWith("/uploads/")) ruta else ""
                        appSettings.teleprompterBackground = "tema"
                    }
                } else if (fondo == "tema" || fondo == "portada") {
                    appSettings.teleprompterBackground = fondo
                }
            }
            if (tp.has("fondoFiltro") && !tp.isNull("fondoFiltro")) {
                appSettings.teleprompterBackgroundFilter = tp.optInt("fondoFiltro", 55).coerceIn(0, 100)
            }
        }
        val reading = settings.optJSONObject("reading")
        if (reading != null && reading.has("dailyGoal") && !reading.isNull("dailyGoal")) {
            val goal = reading.optInt("dailyGoal", AppSettingsStore.DEFAULT_DAILY_GOAL)
            if (goal in 1..500) appSettings.dailyGoal = goal
        }
        if (reading != null && reading.has("font")) {
            val font = reading.optString("font")
            if (font == "literata" || font == "garamond" || font == "atkinson") {
                appSettings.readerFont = font
            }
        }
        if (reading != null && reading.has("epubContinuous")) {
            appSettings.epubContinuous = reading.optBoolean("epubContinuous", false)
        }
        val rawTime = if (reading == null || !reading.has("streakReminderTime") || reading.isNull("streakReminderTime")) {
            null
        } else {
            reading.optString("streakReminderTime")
        }
        val validTime = if (ReadingReminderPlanner.parseTimeMinutes(rawTime) != null) rawTime else null
        val reminderStore = ReadingReminderStore(appContext)
        reminderStore.reminderTime = validTime
        if (validTime != null) reminderStore.promptDismissed = true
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
                throw IOException(tr("sync.serverError", "code" to code))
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
        maxBytes: Int = 8 * 1024 * 1024,
    ): ByteArray? {
        val conn = open(baseUrl, path, token, readTimeoutMs, "*/*")
        return try {
            if (conn.responseCode !in 200..299) return null
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            var total = 0
            conn.inputStream.use { input ->
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    total += read
                    if (total > maxBytes) return null
                    out.write(buffer, 0, read)
                }
            }
            out.toByteArray()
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
        val absolute = SyncRules.resolveServerUrl(baseUrl, path)
            ?: throw IOException(tr("sync.urlError"))
        val conn = URL(absolute).openConnection() as HttpURLConnection
        conn.requestMethod = "GET"
        // Never carry the auth token across a cross-origin redirect.
        conn.instanceFollowRedirects = false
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

    private fun tr(key: String, vararg args: Pair<String, Any?>): String =
        NativeStrings.t(AppSettingsStore(appContext).lang, key, *args)

    /** runCatching that never swallows coroutine cancellation. */
    private inline fun <T> attempt(block: () -> T): Result<T> {
        return try {
            Result.success(block())
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (failure: Throwable) {
            Result.failure(failure)
        }
    }
}
