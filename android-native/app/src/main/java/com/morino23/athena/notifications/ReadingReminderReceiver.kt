package com.morino23.athena.notifications

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.morino23.athena.core.ReadingReminderPlanner as Planner
import com.morino23.athena.data.AthenaDatabase

/** Delivers one due reading notification and schedules the next day. */
class ReadingReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Planner.ACTION_READING_REMINDER) return
        val appContext = context.applicationContext
        val kind = intent.getStringExtra(Planner.EXTRA_KIND) ?: return
        val books = runCatching { AthenaDatabase(appContext).listBooks() }.getOrDefault(emptyList())
        when (kind) {
            Planner.KIND_REMINDER -> ReadingNotifications.showReminderNotification(appContext)
            Planner.KIND_FOLLOW_UP -> ReadingNotifications.showFollowUpNotification(appContext, books)
        }
        ReadingNotifications.sync(appContext, books)
    }
}

/** Restores both daily alarms after a reboot or app update. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            ReadingNotifications.syncFromDatabase(context.applicationContext)
        }
    }
}
