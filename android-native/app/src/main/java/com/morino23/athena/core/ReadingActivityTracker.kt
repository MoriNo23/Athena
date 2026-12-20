package com.morino23.athena.core

data class ReadingDelta(val pagesRead: Int, val minutes: Int)

/**
 * Native mirror of the web reading-session rules: a page only counts after
 * being visible for PAGE_READ_MIN_MS (navigation alone is not reading), pages
 * are idempotent per session, and elapsed time is flushed in whole minutes
 * while keeping the seconds remainder for the next flush.
 *
 * Teleprompter pages are marked explicitly when a page finishes.
 */
class ReadingActivityTracker(
    initialPage: Int,
    private val minPageMs: Long = PAGE_READ_MIN_MS,
) {
    private var currentPage = initialPage
    private var msOnPage = 0L
    private var pendingMs = 0L
    private var pendingPages = 0
    private val markedPages = mutableSetOf<Int>()

    fun onTick(elapsedMs: Long, page: Int, visible: Boolean): ReadingDelta? {
        if (!visible || elapsedMs <= 0L) return null
        pendingMs += elapsedMs
        if (page != currentPage) {
            currentPage = page
            msOnPage = 0L
        }
        msOnPage += elapsedMs
        if (msOnPage >= minPageMs && markedPages.add(page)) {
            pendingPages++
        }
        return drain()
    }

    fun markPageCompleted(page: Int) {
        if (markedPages.add(page)) pendingPages++
    }

    fun drain(): ReadingDelta? {
        val minutes = (pendingMs / 60_000L).toInt()
        if (pendingPages == 0 && minutes == 0) return null
        pendingMs -= minutes * 60_000L
        val pages = pendingPages
        pendingPages = 0
        return ReadingDelta(pagesRead = pages, minutes = minutes)
    }

    companion object {
        const val PAGE_READ_MIN_MS = 15_000L
    }
}
