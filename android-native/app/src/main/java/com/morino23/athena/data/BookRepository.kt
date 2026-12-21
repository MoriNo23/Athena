package com.morino23.athena.data

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.provider.OpenableColumns
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.i18n.NativeStrings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.UUID

class BookRepository(context: Context) {
    private val appContext = context.applicationContext
    private val db = AthenaDatabase(appContext)
    private val booksDir = File(appContext.filesDir, "books").apply { mkdirs() }
    private val coversDir = File(appContext.filesDir, "covers").apply { mkdirs() }

    private fun tr(key: String, vararg args: Pair<String, Any?>): String =
        NativeStrings.t(AppSettingsStore(appContext).lang, key, *args)

    suspend fun listBooks(): List<Book> = withContext(Dispatchers.IO) { db.listBooks() }

    suspend fun listSessions(): List<SyncedSession> = withContext(Dispatchers.IO) { db.listSessions() }

    suspend fun updateAuthor(bookId: String, author: String) = withContext(Dispatchers.IO) {
        db.updateAuthor(bookId, author)
    }

    suspend fun finishBook(bookId: String): FinishResult = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val book = db.listBooks().firstOrNull { it.id == bookId }
            ?: return@withContext FinishResult(null, 0, "missing")
        if (book.title.isBlank() || book.author.isNullOrBlank()) {
            return@withContext FinishResult(null, book.readCount, "metadata")
        }
        if (book.finishedAt != null && now - book.finishedAt < 2 * 60 * 1000) {
            return@withContext FinishResult(book.badgeTier, book.badgeReadings, "recent")
        }
        val readings = book.readCount + 1
        val tier = ReadingStats.tierForReadings(readings)
        db.markBookFinished(bookId, readings, tier, now)
        FinishResult(tier, readings, null)
    }

    fun fileFor(book: Book): File = File(appContext.filesDir, book.filePath)

    fun coverFile(book: Book): File? = book.coverPath?.let { File(appContext.filesDir, it) }

    suspend fun loadEpub(book: Book): EpubDocument = withContext(Dispatchers.IO) {
        EpubParser.parse(fileFor(book))
    }

    suspend fun openPdf(book: Book): PdfPageRenderer {
        var opened: PdfPageRenderer? = null
        try {
            return withContext(Dispatchers.IO) {
                PdfPageRenderer.open(fileFor(book)).also { opened = it }
            }
        } catch (error: Throwable) {
            // withContext rethrows cancellation after the block finishes; make
            // sure a just-opened renderer is closed instead of leaked.
            opened?.close()
            throw error
        }
    }

    suspend fun saveProgress(bookId: String, currentPage: Int) = withContext(Dispatchers.IO) {
        db.updateProgress(bookId, currentPage, System.currentTimeMillis())
    }

    suspend fun recordReading(bookId: String, pagesRead: Int, minutes: Int) = withContext(Dispatchers.IO) {
        db.addReadingSession(bookId, pagesRead, minutes, System.currentTimeMillis())
    }

    suspend fun importBook(uri: Uri): Book = withContext(Dispatchers.IO) {
        val resolver = appContext.contentResolver
        val displayName = queryDisplayName(uri) ?: "libro"
        val mime = resolver.getType(uri)
        val format = detectFormat(displayName, mime)
            ?: throw IOException(tr("error.onlyPdfEpub"))
        val id = "b" + UUID.randomUUID().toString().replace("-", "").take(16)
        val extension = format
        val relativeFile = "books/$id.$extension"
        val destination = File(appContext.filesDir, relativeFile)
        destination.parentFile?.mkdirs()
        resolver.openInputStream(uri)?.use { input ->
            destination.outputStream().use { output -> input.copyTo(output) }
        } ?: throw IOException(tr("error.openFile"))

        var cover: File? = null
        try {
            val titleFromName = titleFromFileName(displayName)
            val imported = if (format == "epub") {
                val parsed = EpubParser.parse(destination)
                cover = saveCover(id, parsed.coverBytes)
                Triple(
                    parsed.title?.takeIf { it.isNotBlank() } ?: titleFromName,
                    parsed.author,
                    parsed.pages.size,
                )
            } else {
                val renderer = PdfPageRenderer.open(destination)
                try {
                    if (renderer.pageCount <= 0) throw IOException(tr("error.pdfNoPages"))
                    val coverBitmap = renderer.render(0, 360)
                    if (coverBitmap != null) {
                        cover = saveCoverBitmap(id, coverBitmap)
                        coverBitmap.recycle()
                    }
                    Triple(titleFromName, null, renderer.pageCount)
                } finally {
                    renderer.close()
                }
            }
            val now = System.currentTimeMillis()
            val book = Book(
                id = id,
                title = imported.first,
                author = imported.second,
                fileName = displayName,
                filePath = relativeFile,
                coverPath = cover?.let { "covers/${it.name}" },
                totalPages = imported.third.coerceAtLeast(1),
                currentPage = 1,
                createdAt = now,
                lastReadAt = null,
            )
            db.insertBook(book)
            book
        } catch (e: Exception) {
            destination.delete()
            cover?.delete()
            throw e
        }
    }

    private fun saveCover(id: String, bytes: ByteArray?): File? {
        if (bytes == null || bytes.isEmpty()) return null
        val bitmap = ImageDecode.decodeBytes(bytes, maxWidth = 640, maxHeight = 960) ?: return null
        return saveCoverBitmap(id, bitmap).also { bitmap.recycle() }
    }

    private fun saveCoverBitmap(id: String, bitmap: Bitmap): File? {
        val file = File(coversDir, "$id.jpg")
        return runCatching {
            file.outputStream().use { out ->
                if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 84, out)) error("cover compression failed")
            }
            file
        }.getOrNull()
    }

    private fun queryDisplayName(uri: Uri): String? {
        runCatching {
            appContext.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null, null, null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) return cursor.getString(idx)
                }
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() }
    }

    private fun detectFormat(name: String, mime: String?): String? {
        val lower = name.lowercase()
        return when {
            lower.endsWith(".pdf") -> "pdf"
            lower.endsWith(".epub") -> "epub"
            mime == "application/pdf" -> "pdf"
            mime == "application/epub+zip" -> "epub"
            else -> null
        }
    }

    private fun titleFromFileName(name: String): String {
        val withoutExt = name.replace(Regex("\\.(pdf|epub)$", RegexOption.IGNORE_CASE), "").trim()
        val clean = withoutExt.replace(Regex("[-_.]+"), " ").replace(Regex("\\s+"), " ").trim()
        return clean.ifEmpty { name }
    }
}

data class FinishResult(
    val tier: Int?,
    val readings: Int,
    val reason: String?,
)
