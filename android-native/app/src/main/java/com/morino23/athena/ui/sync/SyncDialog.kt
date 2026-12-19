package com.morino23.athena.ui.sync

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.morino23.athena.data.PushReport
import com.morino23.athena.data.SyncReport
import com.morino23.athena.i18n.LocalText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private enum class SyncDirection { PULL, PUSH }

@Composable
fun SyncDialog(
    initialUrl: String,
    initialToken: String,
    onDismiss: () -> Unit,
    onPull: suspend (String, String) -> SyncReport,
    onPush: suspend (String, String) -> PushReport,
    onRunningChange: (Boolean) -> Unit = {},
) {
    val t = LocalText.current
    var url by remember { mutableStateOf(initialUrl) }
    var token by remember { mutableStateOf(initialToken) }
    var running by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var resultText by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun start(direction: SyncDirection) {
        error = null
        running = true
        onRunningChange(true)
        scope.launch {
            val outcome = runCatching {
                withContext(Dispatchers.IO) {
                    when (direction) {
                        SyncDirection.PULL -> {
                            val report = onPull(url, token)
                            t(
                                "sync.resultPull",
                                "added" to report.added,
                                "updated" to report.updated,
                                "files" to report.filesDownloaded,
                            ) + if (report.vocabItems > 0) {
                                t("sync.resultPullVocab", "n" to report.vocabItems)
                            } else {
                                ""
                            }
                        }
                        SyncDirection.PUSH -> {
                            val report = onPush(url, token)
                            t("sync.resultPush", "books" to report.sentBooks) + if (report.vocabItems > 0) {
                                t("sync.resultPushVocab", "n" to report.vocabItems)
                            } else {
                                ""
                            }
                        }
                    }
                }
            }
            running = false
            onRunningChange(false)
            outcome
                .onSuccess { resultText = it }
                .onFailure {
                    error = it.message?.takeIf { message -> message.isNotBlank() }
                        ?: t("sync.connectionError")
                }
        }
    }

    AlertDialog(
        onDismissRequest = { if (!running) onDismiss() },
        containerColor = MaterialTheme.colorScheme.surface,
        title = {
            Text(t("sync.title"), style = MaterialTheme.typography.titleLarge)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val result = resultText
                if (result == null) {
                    Text(
                        t("sync.description"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        t("sync.autoNote"),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it },
                        singleLine = true,
                        enabled = !running,
                        label = { Text(t("sync.urlLabel")) },
                        placeholder = { Text("http://192.168.1.10:3000") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = token,
                        onValueChange = { token = it },
                        singleLine = true,
                        enabled = !running,
                        label = { Text(t("sync.tokenLabel")) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (running) {
                        Text(
                            t("sync.working"),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    error?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    }
                } else {
                    Text(
                        result,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        },
        confirmButton = {
            if (resultText == null) {
                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    TextButton(enabled = !running, onClick = { start(SyncDirection.PULL) }) {
                        Text(t("sync.pullButton"), color = MaterialTheme.colorScheme.primary)
                    }
                    TextButton(enabled = !running, onClick = { start(SyncDirection.PUSH) }) {
                        Text(t("sync.pushButton"), color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        },
        dismissButton = {
            if (resultText != null) {
                TextButton(onClick = onDismiss) { Text(t("common.close")) }
            } else {
                TextButton(onClick = onDismiss, enabled = !running) { Text(t("common.cancel")) }
            }
        },
    )
}
