package com.morino23.athena.ui.sync

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.Modifier
import com.morino23.athena.data.SyncReport
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun SyncDialog(
    initialUrl: String,
    initialToken: String,
    onDismiss: () -> Unit,
    onSync: suspend (String, String) -> SyncReport,
) {
    var url by remember { mutableStateOf(initialUrl) }
    var token by remember { mutableStateOf(initialToken) }
    var running by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var report by remember { mutableStateOf<SyncReport?>(null) }
    val scope = rememberCoroutineScope()

    AlertDialog(
        onDismissRequest = { if (!running) onDismiss() },
        containerColor = MaterialTheme.colorScheme.surface,
        title = {
            Text("Traer biblioteca del ordenador", style = MaterialTheme.typography.titleLarge)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val result = report
                if (result == null) {
                    Text(
                        "El ordenador manda: su biblioteca y progreso entran aquí; lo que solo vive en el móvil se queda.",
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
                            "Trayendo biblioteca…",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    error?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    }
                } else {
                    Text(
                        "Listo: ${result.added} nuevos · ${result.updated} actualizados · ${result.filesDownloaded} ficheros descargados" +
                            if (result.vocabItems > 0) " · ${result.vocabItems} palabras" else "",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        },
        confirmButton = {
            if (report == null) {
                TextButton(
                    enabled = !running,
                    onClick = {
                        error = null
                        running = true
                        scope.launch {
                            val outcome = runCatching {
                                withContext(Dispatchers.IO) { onSync(url, token) }
                            }
                            running = false
                            outcome
                                .onSuccess { report = it }
                                .onFailure {
                                    error = it.message?.takeIf { message -> message.isNotBlank() }
                                        ?: "No se pudo conectar con el ordenador. Revisa la dirección y que esté encendido."
                                }
                        }
                    },
                ) {
                    Text("Traer", color = MaterialTheme.colorScheme.primary)
                }
            }
        },
        dismissButton = {
            if (report != null) {
                TextButton(onClick = onDismiss) { Text("Cerrar") }
            } else {
                TextButton(onClick = onDismiss, enabled = !running) { Text("Cancelar") }
            }
        },
    )
}
