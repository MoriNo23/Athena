package com.morino23.athena.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.core.SyncRules

/** Book row exposed to the UI. Paths are relative to app filesDir. */
data class Book(
    val id: String,
    val title: String,
    val author: String?,
    val fileName: String,
    val filePath: String,
    val coverPath: String?,
    val totalPages: Int,
    val currentPage: Int,
    val createdAt: Long,
    val lastReadAt: Long?,
    val finishedAt: Long? = null,
    val readCount: Int = 0,
    val badgeTier: Int? = null,
    val badgeReadings: Int = 0,
) {
    val progress: Float
        get() = if (totalPages <= 0) 0f else (currentPage - 1).toFloat() / totalPages.toFloat()
}

/**
 * Local SQLite store with the same table/column names as src/lib/db.ts.
 * Keeping the schema aligned makes the future hand-copy sync with the
 * desktop server a direct mapping instead of a second data model.
 */
class AthenaDatabase(context: Context) : SQLiteOpenHelper(context, "athena.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS "Book" (
                "id" TEXT NOT NULL PRIMARY KEY,
                "title" TEXT NOT NULL,
                "author" TEXT,
                "fileName" TEXT NOT NULL,
                "filePath" TEXT NOT NULL,
                "coverPath" TEXT,
                "totalPages" INTEGER NOT NULL,
                "currentPage" INTEGER NOT NULL DEFAULT 1,
                "milestones" INTEGER,
                "dailyGoal" INTEGER,
                "companionPath" TEXT,
                "companionPages" INTEGER,
                "extras" TEXT,
                "finishedAt" INTEGER,
                "readCount" INTEGER NOT NULL DEFAULT 0,
                "createdAt" INTEGER NOT NULL,
                "lastReadAt" INTEGER,
                "origin" TEXT NOT NULL DEFAULT 'subido',
                "fileHash" TEXT,
                "fileBytes" INTEGER,
                "fileMtime" REAL,
                "fileMissingAt" INTEGER
            )""".trimIndent()
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS "ReadingSession" (
                "id" TEXT NOT NULL PRIMARY KEY,
                "bookId" TEXT NOT NULL,
                "pagesRead" INTEGER NOT NULL DEFAULT 0,
                "minutes" INTEGER NOT NULL DEFAULT 0,
                "date" INTEGER NOT NULL
            )""".trimIndent()
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS "Badge" (
                "id" TEXT NOT NULL PRIMARY KEY,
                "bookId" TEXT NOT NULL,
                "tier" INTEGER NOT NULL DEFAULT 1,
                "readings" INTEGER NOT NULL DEFAULT 1,
                "earnedAt" INTEGER NOT NULL,
                "updatedAt" INTEGER NOT NULL
            )""".trimIndent()
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS "Vocab" (
                "id" TEXT NOT NULL PRIMARY KEY,
                "word" TEXT NOT NULL,
                "lang" TEXT NOT NULL,
                "short" TEXT NOT NULL,
                "bookId" TEXT,
                "bookTitle" TEXT NOT NULL,
                "page" INTEGER NOT NULL DEFAULT 1,
                "createdAt" INTEGER NOT NULL
            )""".trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // First native schema version: no migrations yet. Future versions mirror
        // the web schema through an explicit migration, never by dropping data.
    }

    fun listBooks(): List<Book> {
        val out = mutableListOf<Book>()
        readableDatabase.rawQuery(
            """SELECT b.id, b.title, b.author, b.fileName, b.filePath, b.coverPath,
                b.totalPages, b.currentPage, b.createdAt, b.lastReadAt, b.finishedAt,
                b.readCount,
                (SELECT tier FROM Badge WHERE Badge.bookId = b.id LIMIT 1),
                (SELECT readings FROM Badge WHERE Badge.bookId = b.id LIMIT 1)
             FROM Book b
             ORDER BY CASE WHEN b.lastReadAt IS NULL THEN 1 ELSE 0 END,
                      b.lastReadAt DESC, b.createdAt DESC""".trimIndent(),
            null,
        ).use { c ->
            while (c.moveToNext()) {
                out += Book(
                    id = c.getString(0),
                    title = c.getString(1),
                    author = if (c.isNull(2)) null else c.getString(2),
                    fileName = c.getString(3),
                    filePath = c.getString(4),
                    coverPath = if (c.isNull(5)) null else c.getString(5),
                    totalPages = c.getInt(6),
                    currentPage = c.getInt(7),
                    createdAt = c.getLong(8),
                    lastReadAt = if (c.isNull(9)) null else c.getLong(9),
                    finishedAt = if (c.isNull(10)) null else c.getLong(10),
                    readCount = c.getInt(11),
                    badgeTier = if (c.isNull(12)) null else c.getInt(12),
                    badgeReadings = if (c.isNull(13)) 0 else c.getInt(13),
                )
            }
        }
        return out
    }

    fun insertBook(book: Book) {
        val values = ContentValues().apply {
            put("id", book.id)
            put("title", book.title)
            put("author", book.author)
            put("fileName", book.fileName)
            put("filePath", book.filePath)
            put("coverPath", book.coverPath)
            put("totalPages", book.totalPages)
            put("currentPage", book.currentPage)
            put("createdAt", book.createdAt)
            put("lastReadAt", book.lastReadAt)
            put("origin", "subido")
        }
        writableDatabase.insertOrThrow("Book", null, values)
    }

    fun updateProgress(bookId: String, currentPage: Int, now: Long) {
        val values = ContentValues().apply {
            put("currentPage", currentPage)
            put("lastReadAt", now)
        }
        writableDatabase.update("Book", values, "id = ?", arrayOf(bookId))
    }

    /**
     * Adds pages/minutes to a local daily reading row for this book. New native
     * sessions use a `local-<book>-<day>` id so they survive sync like any other
     * ReadingSession row and count toward streak, daily goal and reading time.
     */
    fun addReadingSession(bookId: String, pagesRead: Int, minutes: Int, now: Long) {
        val pages = pagesRead.coerceAtLeast(0)
        val mins = minutes.coerceAtLeast(0)
        if (pages == 0 && mins == 0) return
        val db = writableDatabase
        val day = ReadingStats.dayKey(now)
        val id = "local-$bookId-$day"
        db.beginTransaction()
        try {
            val previous = db.rawQuery(
                "SELECT pagesRead, minutes FROM ReadingSession WHERE id = ? LIMIT 1",
                arrayOf(id),
            ).use { c ->
                if (c.moveToFirst()) c.getInt(0) to c.getInt(1) else null
            }
            val values = ContentValues().apply {
                put("bookId", bookId)
                put("pagesRead", (previous?.first ?: 0) + pages)
                put("minutes", (previous?.second ?: 0) + mins)
                put("date", now)
            }
            if (previous == null) {
                values.put("id", id)
                db.insertWithOnConflict("ReadingSession", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            } else {
                db.update("ReadingSession", values, "id = ?", arrayOf(id))
            }
            val bookValues = ContentValues().apply { put("lastReadAt", now) }
            db.update("Book", bookValues, "id = ?", arrayOf(bookId))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun updateAuthor(bookId: String, author: String) {
        val values = ContentValues().apply { put("author", author) }
        writableDatabase.update("Book", values, "id = ?", arrayOf(bookId))
    }

    fun listSessions(): List<SyncedSession> {
        val out = mutableListOf<SyncedSession>()
        readableDatabase.rawQuery(
            "SELECT pagesRead, minutes, date FROM ReadingSession ORDER BY date ASC",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                out += SyncedSession(
                    pagesRead = c.getInt(0),
                    minutes = c.getInt(1),
                    date = c.getLong(2),
                )
            }
        }
        return out
    }

    fun markBookFinished(bookId: String, readings: Int, tier: Int, now: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val bookValues = ContentValues().apply {
                put("readCount", readings)
                put("finishedAt", now)
                put("lastReadAt", now)
            }
            db.update("Book", bookValues, "id = ?", arrayOf(bookId))

            val existingBadgeId = db.rawQuery(
                "SELECT id FROM Badge WHERE bookId = ? LIMIT 1",
                arrayOf(bookId),
            ).use { c -> if (c.moveToFirst()) c.getString(0) else null }
            val badgeValues = ContentValues().apply {
                put("bookId", bookId)
                put("tier", tier)
                put("readings", readings)
                put("updatedAt", now)
            }
            if (existingBadgeId != null) {
                db.update("Badge", badgeValues, "id = ?", arrayOf(existingBadgeId))
            } else {
                badgeValues.put("id", "$bookId-badge")
                badgeValues.put("earnedAt", now)
                db.insertWithOnConflict("Badge", null, badgeValues, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    /**
     * Merge one pulled book with the local row atomically. Sessions are never
     * wiped: both sides are merged per day keeping the maximum pages/minutes
     * (see SyncRules.mergeSessions), so days that exist only locally survive a
     * pull that brings fewer sessions. An older server snapshot cannot roll
     * back newer local progress or badge (see SyncRules.mergeProgress).
     */
    fun upsertSyncedBook(book: SyncedBook) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val local = readLocalSyncState(db, book.id)
            val remoteProgress = SyncRules.ProgressState(
                currentPage = book.currentPage,
                lastReadAt = book.lastReadAt,
                readCount = book.readCount,
                finishedAt = book.finishedAt,
            )
            val remoteBadge = book.badge?.let { badge ->
                SyncRules.BadgeState(
                    id = badge.id,
                    tier = badge.tier,
                    readings = badge.readings,
                    earnedAt = badge.earnedAt,
                    updatedAt = badge.updatedAt,
                )
            }
            val progress = local?.let {
                SyncRules.mergeProgress(it.progress, remoteProgress, it.badge, remoteBadge)
            } ?: SyncRules.MergedProgress(
                usedLocal = false,
                currentPage = remoteProgress.currentPage,
                lastReadAt = remoteProgress.lastReadAt,
                readCount = remoteProgress.readCount,
                finishedAt = remoteProgress.finishedAt,
                badge = remoteBadge,
            )

            val values = ContentValues().apply {
                put("id", book.id)
                put("title", book.title)
                if (book.author == null) putNull("author") else put("author", book.author)
                put("fileName", book.fileName)
                put("filePath", book.filePath)
                if (book.coverPath == null) putNull("coverPath") else put("coverPath", book.coverPath)
                put("totalPages", book.totalPages)
                put("currentPage", progress.currentPage)
                if (book.milestones == null) putNull("milestones") else put("milestones", book.milestones)
                if (book.dailyGoal == null) putNull("dailyGoal") else put("dailyGoal", book.dailyGoal)
                if (book.extras == null) putNull("extras") else put("extras", book.extras)
                if (progress.finishedAt == null) putNull("finishedAt") else put("finishedAt", progress.finishedAt)
                put("readCount", progress.readCount)
                put("createdAt", book.createdAt)
                if (progress.lastReadAt == null) putNull("lastReadAt") else put("lastReadAt", progress.lastReadAt)
                put("origin", book.origin)
                if (book.fileHash == null) putNull("fileHash") else put("fileHash", book.fileHash)
                if (book.fileBytes == null) putNull("fileBytes") else put("fileBytes", book.fileBytes)
                if (book.fileMtime == null) putNull("fileMtime") else put("fileMtime", book.fileMtime)
                if (book.fileMissingAt == null) putNull("fileMissingAt") else put("fileMissingAt", book.fileMissingAt)
            }
            db.insertWithOnConflict("Book", null, values, SQLiteDatabase.CONFLICT_REPLACE)

            val localSessions = mutableListOf<SyncRules.SessionEntry>()
            val localSessionIds = mutableListOf<String>()
            db.rawQuery(
                "SELECT id, pagesRead, minutes, date FROM ReadingSession WHERE bookId = ? ORDER BY date ASC",
                arrayOf(book.id),
            ).use { c ->
                while (c.moveToNext()) {
                    localSessionIds += c.getString(0)
                    localSessions += SyncRules.SessionEntry(
                        pagesRead = c.getInt(1),
                        minutes = c.getInt(2),
                        date = c.getLong(3),
                    )
                }
            }
            val remoteSessions = book.sessions.map { session ->
                SyncRules.SessionEntry(
                    pagesRead = session.pagesRead,
                    minutes = session.minutes,
                    date = session.date,
                )
            }
            val mergedSessions = SyncRules.mergeSessions(book.id, localSessions, remoteSessions)
            mergedSessions.forEach { session ->
                val sessionValues = ContentValues().apply {
                    put("id", session.id)
                    put("bookId", book.id)
                    put("pagesRead", session.pagesRead)
                    put("minutes", session.minutes)
                    put("date", session.date)
                }
                db.insertWithOnConflict("ReadingSession", null, sessionValues, SQLiteDatabase.CONFLICT_REPLACE)
            }
            val keptSessionIds = mergedSessions.map { it.id }.toSet()
            localSessionIds.filterNot { it in keptSessionIds }.forEach { staleId ->
                db.delete("ReadingSession", "id = ? AND bookId = ?", arrayOf(staleId, book.id))
            }

            db.delete("Badge", "bookId = ?", arrayOf(book.id))
            progress.badge?.let { badge ->
                val badgeValues = ContentValues().apply {
                    put("id", badge.id?.takeIf { it.isNotBlank() } ?: "${book.id}-badge")
                    put("bookId", book.id)
                    put("tier", badge.tier)
                    put("readings", badge.readings)
                    put("earnedAt", badge.earnedAt ?: 0L)
                    put("updatedAt", badge.updatedAt ?: badge.earnedAt ?: System.currentTimeMillis())
                }
                db.insertWithOnConflict("Badge", null, badgeValues, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private data class LocalSyncState(
        val progress: SyncRules.ProgressState,
        val badge: SyncRules.BadgeState?,
    )

    private fun readLocalSyncState(db: SQLiteDatabase, bookId: String): LocalSyncState? {
        var progress: SyncRules.ProgressState? = null
        db.rawQuery(
            "SELECT currentPage, lastReadAt, readCount, finishedAt FROM Book WHERE id = ? LIMIT 1",
            arrayOf(bookId),
        ).use { c ->
            if (c.moveToFirst()) {
                progress = SyncRules.ProgressState(
                    currentPage = c.getInt(0),
                    lastReadAt = if (c.isNull(1)) null else c.getLong(1),
                    readCount = c.getInt(2),
                    finishedAt = if (c.isNull(3)) null else c.getLong(3),
                )
            }
        }
        val current = progress ?: return null
        val badge = db.rawQuery(
            "SELECT id, tier, readings, earnedAt, updatedAt FROM Badge WHERE bookId = ? LIMIT 1",
            arrayOf(bookId),
        ).use { c ->
            if (!c.moveToFirst()) {
                null
            } else {
                SyncRules.BadgeState(
                    id = if (c.isNull(0)) null else c.getString(0),
                    tier = c.getInt(1),
                    readings = c.getInt(2),
                    earnedAt = if (c.isNull(3)) null else c.getLong(3),
                    updatedAt = if (c.isNull(4)) null else c.getLong(4),
                )
            }
        }
        return LocalSyncState(current, badge)
    }

    fun upsertSyncedVocab(entries: List<SyncedVocab>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            entries.forEach { entry ->
                val values = ContentValues().apply {
                    put("id", entry.id)
                    put("word", entry.word)
                    put("lang", entry.lang)
                    put("short", entry.short)
                    if (entry.bookId == null) putNull("bookId") else put("bookId", entry.bookId)
                    put("bookTitle", entry.bookTitle)
                    put("page", entry.page)
                    put("createdAt", entry.createdAt)
                }
                db.insertWithOnConflict("Vocab", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    /** Full book rows (with sessions and badge) for the manual push sync. */
    fun exportBooks(): List<SyncedBook> {
        val out = mutableListOf<SyncedBook>()
        val columns = arrayOf(
            "id", "title", "author", "fileName", "filePath", "coverPath",
            "totalPages", "currentPage", "milestones", "dailyGoal", "extras",
            "finishedAt", "readCount", "createdAt", "lastReadAt", "origin",
            "fileHash", "fileBytes", "fileMtime", "fileMissingAt",
        )
        readableDatabase.query("Book", columns, null, null, null, null, "createdAt ASC").use { c ->
            while (c.moveToNext()) {
                val id = c.getString(0)
                val sessions = mutableListOf<SyncedSession>()
                readableDatabase.rawQuery(
                    "SELECT pagesRead, minutes, date FROM ReadingSession WHERE bookId = ? ORDER BY date ASC",
                    arrayOf(id),
                ).use { sc ->
                    while (sc.moveToNext()) {
                        sessions += SyncedSession(
                            pagesRead = sc.getInt(0),
                            minutes = sc.getInt(1),
                            date = sc.getLong(2),
                        )
                    }
                }
                val badge = readableDatabase.rawQuery(
                    "SELECT id, tier, readings, earnedAt, updatedAt FROM Badge WHERE bookId = ? LIMIT 1",
                    arrayOf(id),
                ).use { bc ->
                    if (bc.moveToFirst()) {
                        SyncedBadge(
                            id = if (bc.isNull(0)) null else bc.getString(0),
                            tier = bc.getInt(1),
                            readings = bc.getInt(2),
                            earnedAt = if (bc.isNull(3)) null else bc.getLong(3),
                            updatedAt = if (bc.isNull(4)) null else bc.getLong(4),
                        )
                    } else {
                        null
                    }
                }
                out += SyncedBook(
                    id = id,
                    title = c.getString(1),
                    author = if (c.isNull(2)) null else c.getString(2),
                    fileName = c.getString(3),
                    filePath = c.getString(4),
                    coverPath = if (c.isNull(5)) null else c.getString(5),
                    totalPages = c.getInt(6),
                    currentPage = c.getInt(7),
                    milestones = if (c.isNull(8)) null else c.getInt(8),
                    dailyGoal = if (c.isNull(9)) null else c.getInt(9),
                    extras = if (c.isNull(10)) null else c.getString(10),
                    finishedAt = if (c.isNull(11)) null else c.getLong(11),
                    readCount = c.getInt(12),
                    createdAt = c.getLong(13),
                    lastReadAt = if (c.isNull(14)) null else c.getLong(14),
                    origin = c.getString(15) ?: "subido",
                    fileHash = if (c.isNull(16)) null else c.getString(16),
                    fileBytes = if (c.isNull(17)) null else c.getLong(17),
                    fileMtime = if (c.isNull(18)) null else c.getDouble(18),
                    fileMissingAt = if (c.isNull(19)) null else c.getLong(19),
                    sessions = sessions,
                    badge = badge,
                )
            }
        }
        return out
    }

    fun exportVocab(): List<SyncedVocab> {
        val out = mutableListOf<SyncedVocab>()
        readableDatabase.rawQuery(
            "SELECT id, word, lang, short, bookId, bookTitle, page, createdAt FROM Vocab ORDER BY createdAt ASC",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                out += SyncedVocab(
                    id = c.getString(0),
                    word = c.getString(1),
                    lang = c.getString(2),
                    short = c.getString(3),
                    bookId = if (c.isNull(4)) null else c.getString(4),
                    bookTitle = c.getString(5) ?: "",
                    page = c.getInt(6),
                    createdAt = c.getLong(7),
                )
            }
        }
        return out
    }
}
