package com.morino23.athena.data

import android.content.Context

/** Remembers the last local day whose daily reading goal was celebrated. */
class ReadingCelebrationStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences("athena_reading_celebrations", Context.MODE_PRIVATE)

    fun shouldCelebrate(dayKey: String): Boolean = prefs.getString(KEY_LAST_DAY, "") != dayKey

    fun markCelebrated(dayKey: String) {
        prefs.edit().putString(KEY_LAST_DAY, dayKey).apply()
    }

    private companion object {
        const val KEY_LAST_DAY = "last_daily_goal_day"
    }
}
