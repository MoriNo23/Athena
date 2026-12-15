package com.morino23.athena.core

/** Pure title clean-up and author de-duplication for the native lookup. */
object AuthorSearchRules {
    fun clean(value: String): String = value.replace(Regex("\\s+"), " ").trim()

    /** Full title first, then one without bracketed import noise. */
    fun titleVariants(title: String): List<String> {
        val full = clean(title)
        if (full.isEmpty()) return emptyList()
        val stripped = clean(
            full
                .replace(Regex("\\[[^\\]]*\\]"), " ")
                .replace(Regex("\\([^)]*\\)"), " ")
                .replace(Regex("\\{[^}]*\\}"), " ")
        )
        return if (stripped.isNotEmpty() && stripped != full) listOf(full, stripped) else listOf(full)
    }

    fun uniqueAuthors(values: List<String>, limit: Int = 8): List<String> {
        val seen = mutableSetOf<String>()
        val out = mutableListOf<String>()
        for (value in values) {
            val name = clean(value)
            if (name.isEmpty()) continue
            val key = name.lowercase()
            if (!seen.add(key)) continue
            out += name
            if (out.size >= limit) break
        }
        return out
    }
}
