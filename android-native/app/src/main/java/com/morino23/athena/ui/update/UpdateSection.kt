package com.morino23.athena.ui.update

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.morino23.athena.i18n.LocalText
import kotlin.math.roundToInt

/** Settings card: current version, manual check, download and install. */
@Composable
fun UpdateSection(updates: UpdateController) {
    val t = LocalText.current
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            t("update.title"),
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Text(
            t("update.current", "version" to updates.currentVersion),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        when {
            updates.downloading -> {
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
            updates.readyFile != null -> TextButton(onClick = { updates.install() }) {
                Text(t("update.install"), color = MaterialTheme.colorScheme.primary)
            }
            updates.available != null -> {
                Text(
                    t("update.available", "version" to (updates.available?.version ?: "")),
                    style = MaterialTheme.typography.bodyMedium,
                )
                TextButton(onClick = { updates.downloadAndInstall() }) {
                    Text(t("update.download"), color = MaterialTheme.colorScheme.primary)
                }
            }
            updates.checking -> Text(
                t("update.checking"),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            else -> TextButton(onClick = { updates.check(manual = true) }) {
                Text(t("update.check"), color = MaterialTheme.colorScheme.primary)
            }
        }
        updates.error?.let { code ->
            Text(
                if (code == "none") t("update.none") else t("update.error.$code"),
                style = MaterialTheme.typography.bodySmall,
                color = if (code == "none") {
                    MaterialTheme.colorScheme.onSurfaceVariant
                } else {
                    MaterialTheme.colorScheme.error
                },
            )
        }
        if (updates.error == "sources") {
            Text(
                t("update.sourcesHint"),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
