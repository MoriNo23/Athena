package com.morino23.athena.data

import android.content.Context
import com.morino23.athena.core.SyncRules
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Opt-in usage telemetry, stored on the user's own Athena server. Events are
 * anonymous counters/labels (screen names, durations, counts, error kinds) and
 * never include book titles, text, file paths or free-form content. The queue
 * stays local until a sync connection is available; turning the mode off
 * clears it.
 */
object Telemetry {
    private const val PREFS = "athena_telemetry"
    private const val KEY_QUEUE = "queue"
    private const val MAX_QUEUE = 250
    private const val MAX_BATCH = 80

    fun log(context: Context, event: String, props: Map<String, Any?> = emptyMap()) {
        val appContext = context.applicationContext
        if (!AppSettingsStore(appContext).telemetryEnabled) return
        synchronized(this) {
            val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val queue = readQueue(prefs)
            val trimmed = JSONArray()
            val drop = (queue.length() + 1 - MAX_QUEUE).coerceAtLeast(0)
            for (i in drop until queue.length()) trimmed.put(queue.get(i))
            trimmed.put(
                JSONObject().apply {
                    put("event", event)
                    put("at", System.currentTimeMillis())
                    if (props.isNotEmpty()) {
                        put("props", JSONObject().apply {
                            for ((key, value) in props) {
                                when (value) {
                                    null -> {}
                                    is String -> put(key, value.take(200))
                                    is Number -> put(key, value.toDouble())
                                    is Boolean -> put(key, value)
                                    else -> put(key, value.toString().take(200))
                                }
                            }
                        })
                    }
                }
            )
            prefs.edit().putString(KEY_QUEUE, trimmed.toString()).apply()
        }
    }

    fun clear(context: Context) {
        synchronized(this) {
            context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(KEY_QUEUE).apply()
        }
    }

    suspend fun pending(context: Context): Int = withContext(Dispatchers.IO) {
        val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        synchronized(this) { readQueue(prefs).length() }
    }

    /** Uploads the oldest queued events; returns how many left the device. */
    suspend fun flush(context: Context, baseUrlRaw: String, token: String): Int = withContext(Dispatchers.IO) {
        val appContext = context.applicationContext
        if (!AppSettingsStore(appContext).telemetryEnabled) return@withContext 0
        val baseUrl = SyncRules.normalizeBaseUrl(baseUrlRaw) ?: return@withContext 0
        val batch = synchronized(this) {
            val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val queue = readQueue(prefs)
            val take = minOf(queue.length(), MAX_BATCH)
            JSONArray().apply {
                for (i in 0 until take) put(queue.get(i))
            }
        }
        if (batch.length() == 0) return@withContext 0
        val payload = JSONObject().apply {
            put("app", "athena-android")
            put("version", versionName(appContext))
            put("platform", "android")
            put("events", batch)
        }
        val conn = (URL("$baseUrl/api/telemetry").openConnection() as HttpURLConnection).apply {
            connectTimeout = 5000
            readTimeout = 8000
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            if (token.isNotBlank()) setRequestProperty("X-Athena-Token", token)
        }
        try {
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            if (code !in 200..299) return@withContext 0
            synchronized(this) {
                val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val queue = readQueue(prefs)
                val remaining = JSONArray()
                for (i in batch.length() until queue.length()) remaining.put(queue.get(i))
                prefs.edit().putString(KEY_QUEUE, remaining.toString()).apply()
            }
            batch.length()
        } catch (_: Exception) {
            0
        } finally {
            conn.disconnect()
        }
    }

    private fun readQueue(prefs: android.content.SharedPreferences): JSONArray {
        val raw = prefs.getString(KEY_QUEUE, null) ?: return JSONArray()
        return runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
    }

    private fun versionName(context: Context): String = runCatching {
        val info = context.packageManager.getPackageInfo(context.packageName, 0)
        info.versionName?.takeIf { it.isNotBlank() } ?: "unknown"
    }.getOrDefault("unknown")
}
