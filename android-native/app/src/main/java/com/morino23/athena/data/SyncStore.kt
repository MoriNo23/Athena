package com.morino23.athena.data

import android.content.Context

/** Remembers the last desktop address used by the manual pull sync. */
class SyncStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences("athena_sync", Context.MODE_PRIVATE)

    var baseUrl: String?
        get() = prefs.getString(KEY_URL, null)
        set(value) {
            prefs.edit().apply {
                if (value.isNullOrBlank()) remove(KEY_URL) else putString(KEY_URL, value)
            }.apply()
        }

    var token: String?
        get() = prefs.getString(KEY_TOKEN, null)
        set(value) {
            prefs.edit().apply {
                if (value.isNullOrBlank()) remove(KEY_TOKEN) else putString(KEY_TOKEN, value)
            }.apply()
        }

    private companion object {
        const val KEY_URL = "base_url"
        const val KEY_TOKEN = "token"
    }
}
