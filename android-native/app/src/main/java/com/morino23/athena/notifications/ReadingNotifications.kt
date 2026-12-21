package com.morino23.athena.notifications

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.morino23.athena.MainActivity
import com.morino23.athena.R
import com.morino23.athena.core.ReadingReminderPlanner as Planner
import com.morino23.athena.core.ReminderBook
import com.morino23.athena.core.ReminderText
import com.morino23.athena.data.AthenaDatabase
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.Book
import com.morino23.athena.data.ReadingReminderStore
import com.morino23.athena.i18n.NativeStrings

/** Schedules and posts the native daily reminder and book follow-up. */
object ReadingNotifications {
    fun notificationsAllowed(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val lang = AppSettingsStore(context).lang
        val channel = NotificationChannel(
            Planner.CHANNEL_ID,
            NativeStrings.t(lang, "notif.channelName"),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = NativeStrings.t(lang, "notif.channelDesc")
        }
        manager.createNotificationChannel(channel)
    }

    /**
     * Reconcile both daily alarms with preferences, permission and the
     * current books. Called on app load, after reading, and on boot.
     */
    fun sync(context: Context, books: List<Book>) {
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        cancelAlarm(context, manager, Planner.REMINDER_ALARM_REQUEST, Planner.KIND_REMINDER)
        cancelAlarm(context, manager, Planner.FOLLOW_UP_ALARM_REQUEST, Planner.KIND_FOLLOW_UP)

        if (!notificationsAllowed(context)) return
        ensureChannel(context)

        val now = System.currentTimeMillis()
        val reminderTime = ReadingReminderStore(context).reminderTime
        Planner.nextTriggerAt(reminderTime, now)?.let { at ->
            scheduleAlarm(context, manager, Planner.REMINDER_ALARM_REQUEST, Planner.KIND_REMINDER, at)
        }

        val reminderBooks = books.map { book ->
            ReminderBook(
                title = book.title,
                currentPage = book.currentPage,
                totalPages = book.totalPages,
                lastReadAt = book.lastReadAt,
            )
        }
        val lang = AppSettingsStore(context).lang
        if (Planner.remindersEnabled(reminderTime) && Planner.buildFollowUp(reminderBooks, lang) != null) {
            Planner.nextTriggerAt(Planner.followUpTimeFor(reminderTime), now)?.let { at ->
                scheduleAlarm(context, manager, Planner.FOLLOW_UP_ALARM_REQUEST, Planner.KIND_FOLLOW_UP, at)
            }
        }
    }

    fun syncFromDatabase(context: Context) {
        val appContext = context.applicationContext
        val books = runCatching { AthenaDatabase(appContext).listBooks() }.getOrDefault(emptyList())
        sync(appContext, books)
    }

    fun showReminderNotification(context: Context) {
        if (!notificationsAllowed(context)) return
        ensureChannel(context)
        notify(
            context,
            Planner.REMINDER_NOTIFICATION_ID,
            Planner.reminderText(AppSettingsStore(context).lang),
        )
    }

    fun showFollowUpNotification(context: Context, books: List<Book>) {
        if (!notificationsAllowed(context)) return
        val reminderBooks = books.map { book ->
            ReminderBook(book.title, book.currentPage, book.totalPages, book.lastReadAt)
        }
        val text = Planner.buildFollowUp(reminderBooks, AppSettingsStore(context).lang) ?: return
        ensureChannel(context)
        notify(context, Planner.FOLLOW_UP_NOTIFICATION_ID, text)
    }

    private fun notify(context: Context, id: Int, text: ReminderText) {
        val openApp = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            context,
            id,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, Planner.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(text.title)
            .setContentText(text.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text.body))
            .setContentIntent(contentIntent)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        runCatching {
            NotificationManagerCompat.from(context).notify(id, notification)
        }
    }

    private fun alarmIntent(
        context: Context,
        requestCode: Int,
        kind: String,
    ): PendingIntent {
        val intent = Intent(context, ReadingReminderReceiver::class.java).apply {
            action = Planner.ACTION_READING_REMINDER
            putExtra(Planner.EXTRA_KIND, kind)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun scheduleAlarm(
        context: Context,
        manager: AlarmManager,
        requestCode: Int,
        kind: String,
        triggerAtMillis: Long,
    ) {
        manager.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            triggerAtMillis,
            alarmIntent(context, requestCode, kind),
        )
    }

    private fun cancelAlarm(
        context: Context,
        manager: AlarmManager,
        requestCode: Int,
        kind: String,
    ) {
        manager.cancel(alarmIntent(context, requestCode, kind))
    }
}
