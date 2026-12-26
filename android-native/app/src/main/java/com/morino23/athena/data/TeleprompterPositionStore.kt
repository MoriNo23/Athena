package com.morino23.athena.data

import android.content.Context
import com.morino23.athena.core.TeleprompterResume

/**
 * Remembers the teleprompter position per book: the page and the character
 * (stream step) inside it. Reopening the teleprompter resumes there instead
 * of restarting the page from the top.
 */
class TeleprompterPositionStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences("athena_tp_positions", Context.MODE_PRIVATE)

    data class Position(val page: Int, val cursor: Int)

    fun load(bookId: String): Position? {
        val raw = prefs.getString(bookId, null)?.trim().orEmpty()
        val parts = raw.split(':')
        if (parts.size != 2) return null
        val page = parts[0].toIntOrNull() ?: return null
        val cursor = parts[1].toIntOrNull() ?: return null
        if (page < 1 || cursor < 0) return null
        return Position(page, cursor)
    }

    fun resume(bookId: String, bookPage: Int, pageCount: Int): Int =
        TeleprompterResume.page(load(bookId)?.page, bookPage, pageCount)

    fun save(bookId: String, page: Int, cursor: Int) {
        prefs.edit().putString(bookId, "${page.coerceAtLeast(1)}:${cursor.coerceAtLeast(0)}").apply()
    }

    fun clear(bookId: String) {
        prefs.edit().remove(bookId).apply()
    }
}
