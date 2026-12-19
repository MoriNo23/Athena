package com.morino23.athena.ui.teleprompter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.dp
import com.morino23.athena.i18n.LocalText
import kotlinx.coroutines.delay

/**
 * Reading-break reminder ported from the desktop teleprompter: after
 * [descansoMin] minutes of real playback it offers a 20-second 20-20-20 break
 * at the next natural stop (a page boundary or when the reader pauses),
 * never because of an arbitrary timer tick mid-sentence. Pausing is manual;
 * accepting the break pauses the flow and resumes explicitly when done.
 */
@Composable
fun TeleprompterRestReminder(
    descansoMin: Int,
    playing: Boolean,
    pageKey: Any,
    onPause: () -> Unit,
    onResume: () -> Unit,
) {
    if (descansoMin <= 0) return
    val t = LocalText.current
    var seconds by remember(descansoMin) { mutableIntStateOf(0) }
    var armed by remember(descansoMin) { mutableStateOf(false) }
    var visible by remember { mutableStateOf(false) }
    var resting by remember { mutableStateOf(false) }
    var remaining by remember { mutableIntStateOf(20) }
    var wasPlaying by remember { mutableStateOf(false) }
    var lastPage by remember { mutableStateOf(pageKey) }

    LaunchedEffect(playing, descansoMin, visible, resting, armed) {
        while (playing && descansoMin > 0 && !visible && !resting && !armed) {
            delay(1000)
            seconds += 1
            if (seconds >= descansoMin * 60) armed = true
        }
    }
    LaunchedEffect(playing, pageKey, armed, visible, resting) {
        val stopped = pageKey != lastPage || !playing
        if (armed && !visible && !resting && stopped) {
            wasPlaying = playing
            visible = true
            if (playing) onPause()
        }
        lastPage = pageKey
    }
    LaunchedEffect(resting) {
        while (resting && remaining > 0) {
            delay(1000)
            remaining -= 1
        }
    }

    fun skip() {
        visible = false
        resting = false
        armed = false
        seconds = 0
        if (wasPlaying) {
            wasPlaying = false
            onResume()
        }
    }

    if (visible) {
        AlertDialog(
            onDismissRequest = { skip() },
            containerColor = MaterialTheme.colorScheme.surface,
            title = { Text(t("tp.rest.aria"), style = MaterialTheme.typography.titleLarge) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(t("tp.rest.suggest", "minutes" to descansoMin), style = MaterialTheme.typography.bodyMedium)
                    Text(t("tp.rest.ask"), style = MaterialTheme.typography.bodyMedium)
                    Text(
                        t("tp.rest.tip"),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    visible = false
                    resting = true
                    remaining = 20
                    armed = false
                    seconds = 0
                }) {
                    Text(t("tp.rest.take"), color = MaterialTheme.colorScheme.primary)
                }
            },
            dismissButton = {
                TextButton(onClick = { skip() }) {
                    Text(t("tp.rest.skip"))
                }
            },
        )
    }
    if (resting) {
        AlertDialog(
            onDismissRequest = {},
            containerColor = MaterialTheme.colorScheme.surface,
            title = {
                Text(
                    if (remaining <= 0) t("tp.rest.done") else t("tp.rest.aria"),
                    style = MaterialTheme.typography.titleLarge,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(t("tp.rest.tip"), style = MaterialTheme.typography.bodyMedium)
                    if (remaining > 0) {
                        Text(
                            "${remaining}s",
                            style = MaterialTheme.typography.headlineMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        resting = false
                        armed = false
                        seconds = 0
                        val resume = wasPlaying
                        wasPlaying = false
                        if (resume) onResume()
                    },
                    enabled = remaining <= 0,
                ) {
                    Text(t("tp.rest.continue"), color = if (remaining <= 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
    }
}
