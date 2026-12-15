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
) {
    var url by remember { mutableStateOf(initialUrl) }
    var token by remember { mutableStateOf(initialToken) }
    var running by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var resultText by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun start(direction: SyncDirection) {
        error = null
        running = true
        scope.launch {
            val outcome = runCatching {
                withContext(Dispatchers.IO) {
                    when (direction) {
                        SyncDirection.PULL -> {
                            val report = onPull(url, token)
                            "Listo: ${report.added} nuevos · ${report.updated} actualizados · ${report.filesDownloaded} ficheros descargados" +
                                if (report.vocabItems > 0) " · ${report.vocabItems} palabras" else ""
                        }
                        SyncDirection.PUSH -> {
                            val report = onPush(url, token)
                            "Listo: ${report.sentBooks} libros enviados" +
                                if (report.vocabItems > 0) " · ${report.vocabItems} palabras" else ""
                        }
                    }
                }
            }
            running = false
            outcome
                .onSuccess { resultText = it }
                .onFailure {
                    error = it.message?.takeIf { message -> message.isNotBlank() }
                        ?: "No se pudo conectar con el ordenador. Revisa la dirección y que esté encendido."
                }
        }
    }

    AlertDialog(
        onDismissRequest = { if (!running) onDismiss() },
        containerColor = MaterialTheme.colorScheme.surface,
        title = {
            Text("Copia de la casa", style = MaterialTheme.typography.titleLarge)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val result = resultText
                if (result == null) {
                    Text(
                        "Traer: el ordenador manda; su biblioteca y progreso entran aquí. Enviar: el móvil manda; tus libros y progreso actualizan el ordenador. Lo que solo existe en un lado se conserva.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it },
                        singleLine = true,
                        enabled = !running,
                        label = { Text("Dirección") },
                        placeholder = { Text("http://192.168.1.10:3000") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = token,
                        onValueChange = { token = it },
                        singleLine = true,
                        enabled = !running,
                        label = { Text("Token (opcional)") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (running) {
                        Text(
                            "Sincronizando…",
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
                        Text("Traer", color = MaterialTheme.colorScheme.primary)
                    }
                    TextButton(enabled = !running, onClick = { start(SyncDirection.PUSH) }) {
                        Text("Enviar", color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        },
        dismissButton = {
            if (resultText != null) {
                TextButton(onClick = onDismiss) { Text("Cerrar") }
            } else {
                TextButton(onClick = onDismiss, enabled = !running) { Text("Cancelar") }
            }
        },
    )
}
