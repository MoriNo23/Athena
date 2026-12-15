package com.morino23.athena.ui.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.i18n.LocalText
import java.util.Locale
import kotlin.math.roundToInt

@Composable
fun AppSettingsDialog(
    initialThemeMode: String,
    initialLang: String,
    initialWps: Float,
    initialFontScale: Float,
    initialAuto: Boolean,
    initialSound: Boolean,
    initialCardsBySentence: Boolean,
    onDismiss: () -> Unit,
    onSave: (String, String, Float, Float, Boolean, Boolean, Boolean) -> Unit,
) {
    val t = LocalText.current
    var themeMode by remember { mutableStateOf(initialThemeMode) }
    var lang by remember { mutableStateOf(initialLang) }
    var wps by remember { mutableStateOf(initialWps) }
    var fontScale by remember { mutableStateOf(initialFontScale) }
    var auto by remember { mutableStateOf(initialAuto) }
    var sound by remember { mutableStateOf(initialSound) }
    var cardsBySentence by remember { mutableStateOf(initialCardsBySentence) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(t("settings.title"), style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(
                    t("settings.appearance"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                listOf(
                    AppSettingsStore.THEME_SYSTEM to t("settings.themeSystem"),
                    AppSettingsStore.THEME_LIGHT to t("settings.themeLight"),
                    AppSettingsStore.THEME_DARK to t("settings.themeDark"),
                ).forEach { (mode, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { themeMode = mode },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = themeMode == mode, onClick = { themeMode = mode })
                        Text(label, style = MaterialTheme.typography.bodyMedium)
                    }
                }

                Text(
                    t("settings.language"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                listOf(
                    "es" to t("settings.languageEs"),
                    "en" to t("settings.languageEn"),
                    "pt" to t("settings.languagePt"),
                ).forEach { (code, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { lang = code },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = lang == code, onClick = { lang = code })
                        Text(label, style = MaterialTheme.typography.bodyMedium)
                    }
                }

                Text(
                    t("settings.teleprompter"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    t(
                        "settings.speed",
                        "value" to String.format(Locale.US, "%.1f", wps),
                        "unit" to t("settings.wpsUnit"),
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Slider(
                    value = wps,
                    onValueChange = { value ->
                        wps = ((value * 10f).roundToInt() / 10f)
                            .coerceIn(AppSettingsStore.MIN_WPS, AppSettingsStore.MAX_WPS)
                    },
                    valueRange = AppSettingsStore.MIN_WPS..AppSettingsStore.MAX_WPS,
                )
                Text(
                    t("settings.fontScale", "n" to (fontScale * 100).roundToInt()),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Slider(
                    value = fontScale,
                    onValueChange = { value ->
                        fontScale = ((value * 10f).roundToInt() / 10f)
                            .coerceIn(AppSettingsStore.MIN_FONT_SCALE, AppSettingsStore.MAX_FONT_SCALE)
                    },
                    valueRange = AppSettingsStore.MIN_FONT_SCALE..AppSettingsStore.MAX_FONT_SCALE,
                )
                ToggleRow(t("settings.auto"), auto) { auto = it }
                ToggleRow(t("settings.sound"), sound) { sound = it }
                ToggleRow(t("settings.cardsBySentence"), cardsBySentence) { cardsBySentence = it }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(themeMode, lang, wps, fontScale, auto, sound, cardsBySentence) }) {
                Text(t("common.save"), color = MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(t("common.cancel")) }
        },
    )
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
