package com.morino23.athena.ui.reminders

import android.app.TimePickerDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.morino23.athena.core.ReadingReminderPlanner
import com.morino23.athena.i18n.LocalText
import java.util.Locale

@Composable
private fun TimeRow(
    time: String,
    onTimeChange: (String) -> Unit,
) {
    val context = LocalContext.current
    val parsed = ReadingReminderPlanner.parseTimeMinutes(time)
    val hour = parsed?.first ?: 20
    val minute = parsed?.second ?: 0
    OutlinedButton(
        onClick = {
            TimePickerDialog(
                context,
                { _, pickedHour, pickedMinute ->
                    onTimeChange(String.format(Locale.US, "%02d:%02d", pickedHour, pickedMinute))
                },
                hour,
                minute,
                true,
            ).show()
        },
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(4.dp),
    ) {
        Text(time, style = MaterialTheme.typography.headlineSmall)
    }
}

@Composable
fun ReminderSetupDialog(
    errorMessage: String?,
    onDismiss: () -> Unit,
    onActivate: (String) -> Unit,
) {
    val t = LocalText.current
    var time by remember { mutableStateOf(ReadingReminderPlanner.DEFAULT_REMINDER_TIME) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = {
            Text(t("reminder.setupTitle"), style = MaterialTheme.typography.titleLarge)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    t("reminder.setupBody"),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                TimeRow(time = time, onTimeChange = { time = it })
                Text(
                    t("reminder.setupHint"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                errorMessage?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onActivate(time) }) {
                Text(t("reminder.activate"), color = MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(t("reminder.notNow")) }
        },
    )
}

@Composable
fun ReminderSettingsDialog(
    initialTime: String?,
    errorMessage: String?,
    onClose: () -> Unit,
    onSave: (String) -> Unit,
    onDisable: () -> Unit,
) {
    val t = LocalText.current
    var time by remember(initialTime) {
        mutableStateOf(initialTime ?: ReadingReminderPlanner.DEFAULT_REMINDER_TIME)
    }
    AlertDialog(
        onDismissRequest = onClose,
        containerColor = MaterialTheme.colorScheme.surface,
        title = {
            Text(t("reminder.settingsTitle"), style = MaterialTheme.typography.titleLarge)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    if (initialTime == null) {
                        t("reminder.activateHint")
                    } else {
                        t("reminder.activeHint")
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                TimeRow(time = time, onTimeChange = { time = it })
                Text(
                    t("reminder.setupHint"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                errorMessage?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(time) }) {
                Text(t("common.save"), color = MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = {
            if (initialTime != null) {
                TextButton(onClick = onDisable) { Text(t("common.disable")) }
            } else {
                TextButton(onClick = onClose) { Text(t("common.close")) }
            }
        },
    )
}
