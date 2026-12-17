package com.morino23.athena.ui.update

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.morino23.athena.i18n.LocalText
import kotlin.math.roundToInt

/** Launch prompt: a new signed release is waiting, one tap to fetch it. */
@Composable
fun UpdatePromptDialog(updates: UpdateController) {
    val t = LocalText.current
    val release = updates.available ?: return
    AlertDialog(
        onDismissRequest = { updates.dismissPrompt() },
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(t("update.promptTitle"), style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    t("update.available", "version" to release.version),
                    style = MaterialTheme.typography.bodyMedium,
                )
                if (release.notes.isNotBlank()) {
                    Text(
                        release.notes.take(400),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (updates.downloading) {
                    LinearProgressIndicator(
                        progress = { updates.progress },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        t("update.downloading", "pct" to (updates.progress * 100).roundToInt()),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                updates.error?.let { code ->
                    Text(
                        if (code == "none") t("update.none") else t("update.error.$code"),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    if (updates.readyFile != null) updates.install() else updates.downloadAndInstall()
                },
                enabled = !updates.downloading,
            ) {
                Text(
                    if (updates.readyFile != null) t("update.install") else t("update.download"),
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = { updates.dismissPrompt() }, enabled = !updates.downloading) {
                Text(t("update.later"))
            }
        },
    )
}
