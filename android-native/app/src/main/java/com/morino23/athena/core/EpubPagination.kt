package com.morino23.athena.core

/**
 * Pure EPUB pagination rules, ported from src/core/epub.ts so the native
 * reader counts pages the same way as the web app (320-word virtual pages).
 */
object EpubLimits {
    const val WORDS_PER_PAGE = 320
    const val PAGE_HARD_CAP = 520
    const val IMAGE_WORDS = 90
    const val MIN_TAIL_WORDS = 25
    const val SPLIT_BLOCK_WORDS = 450
    const val MAX_IMAGE_BYTES = 4 * 1024 * 1024
    const val IMAGE_BUDGET_BYTES = 32 * 1024 * 1024
}

enum class BlockKind { H1, H2, H3, H4, P, QUOTE, LI, IMG }

val HEADING_KINDS = setOf(BlockKind.H1, BlockKind.H2, BlockKind.H3, BlockKind.H4)

data class EpubBlock(
    val kind: BlockKind,
    val text: String = "",
    val words: Int = wordCount(text),
    val imageBytes: ByteArray? = null,
    val imageExtension: String? = null,
    val alt: String = "",
)

data class EpubPage(
    val blocks: List<EpubBlock>,
    val words: Int,
    val chapter: Int,
)

fun wordCount(text: String): Int =
    text.trim().split(Regex("\\s+")).count { it.isNotEmpty() }

private fun headingAtTail(block: EpubBlock): Boolean =
    block.kind != BlockKind.IMG && block.kind in HEADING_KINDS

/** Groups each chapter's blocks into ~320-word virtual pages. */
fun paginateEpub(chapters: List<List<EpubBlock>>): List<EpubPage> {
    val pages = mutableListOf<EpubPage>()

    fun flush(current: List<EpubBlock>, chapter: Int) {
        if (current.isEmpty()) return
        val words = current.sumOf { it.words }
        val prev = pages.lastOrNull()
        val last = current.last()
        if (prev != null &&
            prev.chapter == chapter &&
            words < EpubLimits.MIN_TAIL_WORDS &&
            !headingAtTail(last) &&
            prev.words + words <= EpubLimits.PAGE_HARD_CAP
        ) {
            pages[pages.lastIndex] = prev.copy(blocks = prev.blocks + current, words = prev.words + words)
            return
        }
        pages += EpubPage(current.toList(), words, chapter)
    }

    for ((chapterIdx, chapter) in chapters.withIndex()) {
        var current = mutableListOf<EpubBlock>()
        var words = 0
        for (block in chapter) {
            if (current.isNotEmpty() && words + block.words > EpubLimits.WORDS_PER_PAGE) {
                val last = current.last()
                val moves = headingAtTail(last)
                if (moves) {
                    current.removeAt(current.lastIndex)
                    words -= last.words
                }
                flush(current, chapterIdx)
                current = mutableListOf()
                words = 0
                if (moves) {
                    current += last
                    words += last.words
                }
            }
            current += block
            words += block.words
        }
        flush(current, chapterIdx)
    }
    return pages
}

/** Splits giant paragraphs into ~page-sized sentence groups before pagination. */
fun splitLongTextBlocks(blocks: List<EpubBlock>): List<EpubBlock> {
    val out = mutableListOf<EpubBlock>()
    for (block in blocks) {
        if (block.kind == BlockKind.IMG || block.words <= EpubLimits.SPLIT_BLOCK_WORDS) {
            out += block
            continue
        }
        val sentences = block.text.split(Regex("(?<=[.!?…])\\s+")).filter { it.isNotBlank() }
        var buffer = ""
        var bufferWords = 0
        fun push() {
            val clean = buffer.replace(Regex("\\s+"), " ").trim()
            if (clean.isNotEmpty()) {
                out += EpubBlock(kind = block.kind, text = clean, words = bufferWords)
            }
            buffer = ""
            bufferWords = 0
        }
        for (sentence in sentences) {
            val sentenceWords = wordCount(sentence)
            if (bufferWords > 0 && bufferWords + sentenceWords > EpubLimits.WORDS_PER_PAGE) push()
            buffer += (if (buffer.isEmpty()) "" else " ") + sentence
            bufferWords += sentenceWords
        }
        push()
    }
    return out
}
