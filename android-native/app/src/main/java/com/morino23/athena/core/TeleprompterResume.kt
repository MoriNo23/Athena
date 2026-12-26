package com.morino23.athena.core

/**
 * Picks the page to open when resuming a book: a teleprompter position saved
 * before the app was killed wins over the persisted book page, but an older
 * position never yanks the reader backwards.
 */
object TeleprompterResume {
    fun page(savedPage: Int?, bookPage: Int, pageCount: Int): Int =
        maxOf(bookPage, savedPage ?: 1).coerceIn(1, pageCount.coerceAtLeast(1))
}
