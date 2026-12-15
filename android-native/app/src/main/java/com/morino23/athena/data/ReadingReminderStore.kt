package com.morino23.athena.data

import android.content.Context

/** Local preferences for the native reading-reminder setup (not synced yet). */
class ReadingReminderStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences("athena_reading_reminders", Context.MODE_PRIVATE)

    var reminderTime: String?
        get() = prefs.getString(KEY_TIME, null)
        set(value) {
            prefs.edit().apply {
                if (value == null) remove(KEY_TIME) else putString(KEY_TIME, value)
            }.apply()
        }

    var promptDismissed: Boolean
        get() = prefs.getBoolean(KEY_DISMISSED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_DISMISSED, value).apply()
        }

    private companion object {
        const val KEY_TIME = "reminder_time"
        const val KEY_DISMISSED = "prompt_dismissed"
    }
}
