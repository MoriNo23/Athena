package com.morino23.athena.data

import com.morino23.athena.core.AuthorSearchRules
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** Google Books first, Open Library fallback; failures return an empty list. */
class AuthorLookup {
    suspend fun searchAuthors(title: String): List<String> = withContext(Dispatchers.IO) {
        for (variant in AuthorSearchRules.titleVariants(title)) {
            try {
                val google = googleAuthors(variant)
                if (google.isNotEmpty()) return@withContext google
            } catch (_: Exception) {
                // try Open Library and shorter variants
            }
            try {
                val openLibrary = openLibraryAuthors(variant)
                if (openLibrary.isNotEmpty()) return@withContext openLibrary
            } catch (_: Exception) {
                // keep searching shorter title variants
            }
        }
        emptyList()
    }

    private fun googleAuthors(title: String): List<String> {
        val query = URLEncoder.encode("intitle:$title", "UTF-8").replace("+", "%20")
        val json = getJson("https://www.googleapis.com/books/v1/volumes?q=$query&maxResults=10")
        val items = json.optJSONArray("items") ?: return emptyList()
        val names = mutableListOf<String>()
        for (i in 0 until items.length()) {
            val item = items.optJSONObject(i) ?: continue
            val volume = item.optJSONObject("volumeInfo") ?: continue
            val authors = volume.optJSONArray("authors") ?: continue
            for (j in 0 until authors.length()) {
                val value = authors.opt(j)
                if (value is String) names += value
            }
        }
        return AuthorSearchRules.uniqueAuthors(names)
    }

    private fun openLibraryAuthors(title: String): List<String> {
        val query = URLEncoder.encode(title, "UTF-8").replace("+", "%20")
        val json = getJson(
            "https://openlibrary.org/search.json?title=$query&limit=10&fields=key,title,author_name"
        )
        val docs = json.optJSONArray("docs") ?: return emptyList()
        val names = mutableListOf<String>()
        for (i in 0 until docs.length()) {
            val doc = docs.optJSONObject(i) ?: continue
            val authors = doc.optJSONArray("author_name") ?: continue
            for (j in 0 until authors.length()) {
                val value = authors.opt(j)
                if (value is String) names += value
            }
        }
        return AuthorSearchRules.uniqueAuthors(names)
    }

    private fun getJson(url: String): JSONObject {
        val connection = URL(url).openConnection() as HttpURLConnection
        connection.requestMethod = "GET"
        connection.connectTimeout = 9_000
        connection.readTimeout = 9_000
        connection.setRequestProperty("Accept", "application/json")
        return try {
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            connection.inputStream.bufferedReader().use { JSONObject(it.readText()) }
        } finally {
            connection.disconnect()
        }
    }
}
