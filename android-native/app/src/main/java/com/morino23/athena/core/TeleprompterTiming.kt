package com.morino23.athena.core

import kotlin.math.max

/**
 * Pure teleprompter timing engine, ported from src/core/teleprompter.ts.
 * The timeline is measured in tempo units (one per base letter) and only
 * converted to milliseconds at scheduling time, so changing speed never
 * rebuilds the stream.
 */
object TeleprompterTiming {
    const val LETTERS_PER_WORD = 6.0
    const val COMMA_PAUSE_LETTERS = 4.0
    const val PERIOD_PAUSE_LETTERS = 9.0
    const val DASH_PAUSE_LETTERS = 3.0
    const val PAREN_PAUSE_LETTERS = 2.0
    const val QUOTE_PAUSE_LETTERS = 2.0
    const val OPEN_PAUSE_LETTERS = 2.0
    const val PARAGRAPH_PAUSE_LETTERS = 6.0
    const val HEADING_PAUSE_LETTERS = 12.0
    const val HEADING_ENTER_MS = 300.0
    /** Each letter pops into place and completes its colour over this window. */
    const val LETTER_POP_MS = 260.0
    const val LETTER_ENTER_MS = 140.0
    const val LETTER_RISE_EM = 0.22
    const val HEADING_FADE_MS = 900.0
    const val HEADING_SILENCE_MS = 400.0
    const val HEADING_FLOOR_MS = HEADING_ENTER_MS + HEADING_FADE_MS + HEADING_SILENCE_MS
    const val PAGE_TURN_MS = 2000L
    const val SENTENCE_CARD_WORDS = 45
    const val SENTENCE_CARD_CHARS = 360
    const val IMAGE_CHAR = "\uFFFC"

    private val strong = setOf(".", "!", "?", "…")
    private val weak = setOf(",", ";", ":")
    private val dashes = setOf("—", "–")
    private val parens = setOf("(", ")")
    private val quotes = setOf("«", "»", "“", "”", "\"")
    private val abbrev = Regex("\\b(?:sra?\\.|dra?\\.|uds?\\.|etc\\.|ej\\.|ee\\.|uu\\.)$", RegexOption.IGNORE_CASE)

    data class TeleprompterBlock(
        val kind: BlockKind,
        val text: String,
        val image: String? = null,
    )

    data class TeleprompterStep(
        val char: String,
        val units: Double,
        val holdMs: Long? = null,
    )

    data class TeleprompterStreamBlock(
        val kind: BlockKind,
        val text: String,
        val start: Int,
        val length: Int,
        val heading: Boolean,
        val image: String? = null,
    )

    data class TeleprompterStream(
        val steps: List<TeleprompterStep>,
        val blocks: List<TeleprompterStreamBlock>,
        val totalUnits: Double,
    )

    data class WordRange(val start: Int, val end: Int)

    data class Cursor(val page: Int, val lit: Int)

    fun charCount(blocks: List<TeleprompterBlock>): Int = blocks.sumOf { block ->
        if (block.image != null) 1
        else codePoints(block.text.replace(Regex("\\s+"), " ").trim()).size
    }

    fun msPerUnit(wps: Double): Double = 1000.0 / (wps * LETTERS_PER_WORD)

    fun headingHoldMs(wps: Double): Double = max(
        HEADING_FLOOR_MS,
        HEADING_PAUSE_LETTERS * msPerUnit(wps) + HEADING_SILENCE_MS,
    )

    fun headingFadeMs(wps: Double): Double = max(
        HEADING_FADE_MS,
        HEADING_PAUSE_LETTERS * msPerUnit(wps),
    )

    fun buildStream(
        blocks: List<TeleprompterBlock>,
        porFrase: Boolean = true,
        imagenHoldMs: Long = 5000,
    ): TeleprompterStream {
        val steps = mutableListOf<TeleprompterStep>()
        val out = mutableListOf<TeleprompterStreamBlock>()
        var pending = 0.0
        var prevBody = false

        for (block in blocks) {
            if (block.image != null) {
                val start = steps.size
                val hold = max(500L, imagenHoldMs)
                steps += TeleprompterStep(IMAGE_CHAR, 0.0, hold)
                pending = 0.0
                out += TeleprompterStreamBlock(block.kind, "", start, 1, false, block.image)
                prevBody = false
                continue
            }
            val text = block.text.replace(Regex("\\s+"), " ").trim()
            if (text.isEmpty()) continue
            val heading = block.kind in HEADING_KINDS
            val cards = if (heading || !porFrase) listOf(text) else cardsFromSentences(text)
            val paragraphPause = !heading && prevBody
            for ((cardIdx, card) in cards.withIndex()) {
                val chars = codePoints(card)
                val start = steps.size
                for (j in chars.indices) {
                    val ch = chars[j]
                    val paragraph = if (!heading && cardIdx == 0 && j == 0 && paragraphPause) {
                        PARAGRAPH_PAUSE_LETTERS
                    } else 0.0
                    var units = 1.0 + max(pending, paragraph) + pauseBefore(chars, j)
                    pending = 0.0
                    if (heading) {
                        units = if (j == 0) {
                            1.0 + max(pending, HEADING_PAUSE_LETTERS) + pauseBefore(chars, j)
                        } else {
                            0.0
                        }
                    }
                    steps += TeleprompterStep(ch, units)
                    if (heading) continue
                    pending = max(pending, pauseAfter(chars, j))
                }
                if (heading) pending = max(pending, HEADING_PAUSE_LETTERS)
                out += TeleprompterStreamBlock(block.kind, card, start, chars.size, heading)
            }
            prevBody = !heading
        }
        return TeleprompterStream(steps, out, steps.sumOf { it.units })
    }

    fun wordRanges(text: String): List<WordRange> {
        val chars = codePoints(text)
        if (chars.isEmpty()) return emptyList()
        val ranges = mutableListOf<WordRange>()
        var start = 0
        var i = 0
        while (i < chars.size && chars[i].isBlank()) i += 1
        if (i == chars.size) return listOf(WordRange(0, chars.size))
        while (i < chars.size) {
            while (i < chars.size && !chars[i].isBlank()) i += 1
            while (i < chars.size && chars[i].isBlank()) i += 1
            ranges += WordRange(start, i)
            start = i
        }
        return ranges
    }

    fun wordSweepMs(steps: List<TeleprompterStep>, start: Int, end: Int, wps: Double): Int {
        var last = end - 1
        while (last > start && steps.getOrNull(last)?.char?.isBlank() == true) last -= 1
        var ms = 0.0
        for (k in (start + 1)..last) {
            val step = steps.getOrNull(k) ?: continue
            ms += step.holdMs?.toDouble() ?: (step.units * msPerUnit(wps))
        }
        return max(1, Math.round(ms).toInt())
    }

    /**
     * Ease-out curve shared with the web choreography (`ease-out`): fast start,
     * gentle landing. Used by the heading rise/fade and the word sweep so the
     * native surface moves with the same feel as the desktop column.
     */
    fun easeOut(t: Double): Double {
        val x = t.coerceIn(0.0, 1.0)
        return 1.0 - (1.0 - x) * (1.0 - x)
    }

    fun rewind(cursor: Cursor): Cursor? {
        if (cursor.lit > 0) return Cursor(cursor.page, cursor.lit - 1)
        if (cursor.page > 1) return Cursor(cursor.page - 1, -1)
        return null
    }

    private fun codePoints(text: String): List<String> {
        val out = mutableListOf<String>()
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            out += String(Character.toChars(cp))
            i += Character.charCount(cp)
        }
        return out
    }

    private fun isNotSentencePunctuation(chars: List<String>, i: Int): Boolean {
        val ch = chars[i]
        if (ch == ",") {
            return i > 0 && i + 1 < chars.size &&
                chars[i - 1].firstOrNull()?.isDigit() == true &&
                chars[i + 1].firstOrNull()?.isDigit() == true
        }
        if (ch != ".") return false
        if (i > 0 && i + 1 < chars.size &&
            chars[i - 1].firstOrNull()?.isDigit() == true &&
            chars[i + 1].firstOrNull()?.isDigit() == true
        ) return true
        val next = chars.getOrNull(i + 1) ?: ""
        if (!(next.isEmpty() || next.isBlank())) return false
        val upToHere = chars.subList(max(0, i - 16), i + 1).joinToString("")
        if (abbrev.containsMatchIn(upToHere) || Regex("\\ba\\.\\s+c\\.$", RegexOption.IGNORE_CASE).containsMatchIn(upToHere)) return true
        val following = chars.subList(i + 1, minOf(chars.size, i + 6)).joinToString("").trimStart()
        return Regex("^(?:ej|c)\\.", RegexOption.IGNORE_CASE).containsMatchIn(following) &&
            Regex("\\b[pa]\\.$", RegexOption.IGNORE_CASE).containsMatchIn(upToHere)
    }

    private fun isOpeningDash(chars: List<String>, i: Int): Boolean {
        val ch = chars[i]
        if (ch != "—" && ch != "–") return false
        return i == 0 || Regex("[¿¡,;:(«\"“]").containsMatchIn(chars[i - 1])
    }

    private fun pauseBefore(chars: List<String>, i: Int): Double {
        val ch = chars[i]
        if (ch == "¿" || ch == "¡") return OPEN_PAUSE_LETTERS
        if (isOpeningDash(chars, i)) return DASH_PAUSE_LETTERS
        return 0.0
    }

    private fun pauseAfter(chars: List<String>, i: Int): Double {
        val ch = chars[i]
        if (ch in strong) return if (isNotSentencePunctuation(chars, i)) 0.0 else PERIOD_PAUSE_LETTERS
        if (ch in weak) return if (isNotSentencePunctuation(chars, i)) 0.0 else COMMA_PAUSE_LETTERS
        if (ch in dashes) return if (isOpeningDash(chars, i)) 0.0 else DASH_PAUSE_LETTERS
        if (ch in parens) return PAREN_PAUSE_LETTERS
        if (ch in quotes) return QUOTE_PAUSE_LETTERS
        return 0.0
    }

    private fun sentences(text: String): List<String> {
        val chars = codePoints(text)
        val out = mutableListOf<String>()
        var current = StringBuilder()
        var i = 0
        while (i < chars.size) {
            val ch = chars[i]
            current.append(ch)
            val closes = ch in strong
            if (closes && !isNotSentencePunctuation(chars, i)) {
                var j = i + 1
                while (j < chars.size && chars[j] in setOf("»", "”", "\"", "'", ")")) {
                    current.append(chars[j])
                    j += 1
                }
                i = j - 1
                out += current.toString().trim()
                current = StringBuilder()
            }
            i += 1
        }
        if (current.toString().trim().isNotEmpty()) out += current.toString().trim()
        return out.filter { it.isNotEmpty() }
    }

    private fun cardsFromSentences(text: String): List<String> {
        val sentences = sentences(text)
        if (sentences.size <= 1) return if (sentences.size == 1) sentences else listOf(text)
        val cards = mutableListOf<String>()
        var card = ""
        for (sentence in sentences) {
            val joined = if (card.isEmpty()) sentence else "$card $sentence"
            val words = joined.trim().split(Regex("\\s+")).count { it.isNotEmpty() }
            if (card.isNotEmpty() && (words > SENTENCE_CARD_WORDS || joined.length > SENTENCE_CARD_CHARS)) {
                cards += card.trim()
                card = sentence
            } else {
                card = joined
            }
        }
        if (card.trim().isNotEmpty()) cards += card.trim()
        return cards
    }

    /**
     * Suffix key for the teleprompter top bar after playback reaches the end of
     * a page: only the actual last page of the book says "end of book"; any
     * earlier page says "end of page". null while the page is still playing.
     */
    fun endLabelKey(finished: Boolean, atEndOfBook: Boolean): String? = when {
        !finished -> null
        atEndOfBook -> "tp.endOfBook"
        else -> "tp.endOfPage"
    }
}
