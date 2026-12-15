package com.morino23.athena.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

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
        readableDatabase.query(
            "Book",
            arrayOf(
                "id", "title", "author", "fileName", "filePath", "coverPath",
                "totalPages", "currentPage", "createdAt", "lastReadAt",
            ),
            null, null, null, null,
            "CASE WHEN lastReadAt IS NULL THEN 1 ELSE 0 END, lastReadAt DESC, createdAt DESC",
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
}
