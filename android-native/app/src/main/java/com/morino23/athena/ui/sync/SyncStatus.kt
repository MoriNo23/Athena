package com.morino23.athena.ui.sync

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.unit.dp
import com.morino23.athena.core.SyncRules
import com.morino23.athena.i18n.LocalText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL

enum class SyncUiStatus { Unconfigured, Checking, Connected, Syncing, Offline }

/** Lightweight authenticated reachability probe for the configured desktop server. */
suspend fun probeSyncServer(baseUrl: String, token: String): Boolean = withContext(Dispatchers.IO) {
    val normalized = SyncRules.normalizeBaseUrl(baseUrl) ?: return@withContext false
    val conn = (URL("$normalized/api/books").openConnection() as HttpURLConnection).apply {
        connectTimeout = 3500
        readTimeout = 3500
        requestMethod = "GET"
        setRequestProperty("Accept", "application/json")
        if (token.isNotBlank()) setRequestProperty("X-Athena-Token", token)
    }
    try {
        conn.responseCode in 200..299
    } catch (_: Exception) {
        false
    } finally {
        conn.disconnect()
    }
}

/**
 * Icon-only LAN sync feedback with distinct glyphs so the state is readable
 * without relying on colour alone: check-circle when connected, spinning
 * refresh while checking/syncing, warning triangle when a configured server
 * fails, and a muted add-circle when no server address is configured yet.
 * Tapping opens Copia de la casa.
 */
@Composable
fun SyncFeedbackButton(
    status: SyncUiStatus,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val t = LocalText.current
    val label = when (status) {
        SyncUiStatus.Unconfigured -> t("sync.status.unconfigured")
        SyncUiStatus.Checking -> t("sync.status.checking")
        SyncUiStatus.Connected -> t("sync.status.connected")
        SyncUiStatus.Syncing -> t("sync.status.syncing")
        SyncUiStatus.Offline -> t("sync.status.offline")
    }
    val tint = when (status) {
        SyncUiStatus.Connected, SyncUiStatus.Checking, SyncUiStatus.Syncing -> MaterialTheme.colorScheme.primary
        SyncUiStatus.Offline -> MaterialTheme.colorScheme.error
        SyncUiStatus.Unconfigured -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    val spinning = status == SyncUiStatus.Checking || status == SyncUiStatus.Syncing
    val icon = when (status) {
        SyncUiStatus.Connected -> Icons.Filled.CheckCircle
        SyncUiStatus.Checking, SyncUiStatus.Syncing -> Icons.Filled.Refresh
        SyncUiStatus.Offline -> Icons.Filled.Warning
        SyncUiStatus.Unconfigured -> Icons.Filled.AddCircle
    }
    IconButton(onClick = onClick, modifier = modifier.size(48.dp)) {
        if (spinning) {
            val transition = rememberInfiniteTransition(label = "sync-feedback")
            val angle by transition.animateFloat(
                initialValue = 0f,
                targetValue = 360f,
                animationSpec = infiniteRepeatable(tween(1100, easing = LinearEasing), RepeatMode.Restart),
                label = "sync-angle",
            )
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = tint,
                modifier = Modifier.size(23.dp).rotate(angle),
            )
        } else {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = tint,
                modifier = Modifier.size(23.dp),
            )
        }
    }
}
