package com.morino23.athena.ui.settings

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.AppIoScope
import com.morino23.athena.data.TeleprompterBackgroundStore
import com.morino23.athena.i18n.LocalText
import com.morino23.athena.i18n.NativeStrings
import com.morino23.athena.ui.about.AboutDialog
import com.morino23.athena.ui.update.UpdateController
import com.morino23.athena.ui.update.UpdateSection
import com.morino23.athena.ui.theme.railColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.roundToInt

data class AppSettingsDraft(
    val themeMode: String,
    val lang: String,
    val wps: Float,
    val fontScale: Float,
    val auto: Boolean,
    val sound: Boolean,
    val cardsBySentence: Boolean,
    val instant: Boolean,
    val guide: String,
    val background: String,
    val backgroundPath: String,
    val backgroundRemote: String,
    val backgroundFilter: Int,
    val dailyGoal: Int,
    val readerFont: String,
    val epubContinuous: Boolean,
    val railSegments: Int,
    val railTheme: String,
    val railPosition: String,
    val railShowLabels: Boolean,
    val railCelebrate: Boolean,
    val headingStyle: String,
    val descansoMin: Int,
    val telemetryEnabled: Boolean,
)

@Composable
fun AppSettingsDialog(
    initialThemeMode: String,
    initialLang: String,
    initialWps: Float,
    initialFontScale: Float,
    initialAuto: Boolean,
    initialSound: Boolean,
    initialCardsBySentence: Boolean,
    initialInstant: Boolean,
    initialGuide: String,
    initialBackground: String,
    initialBackgroundPath: String,
    initialBackgroundRemote: String,
    initialBackgroundFilter: Int,
    initialDailyGoal: Int,
    initialReaderFont: String,
    initialEpubContinuous: Boolean,
    initialRailSegments: Int,
    initialRailTheme: String,
    initialRailPosition: String,
    initialRailShowLabels: Boolean,
    initialRailCelebrate: Boolean,
    initialHeadingStyle: String,
    initialDescansoMin: Int,
    initialTelemetryEnabled: Boolean,
    updates: UpdateController,
    onDismiss: () -> Unit,
    onSave: (AppSettingsDraft) -> Unit,
) {
    val t = LocalText.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val backgroundStore = remember { TeleprompterBackgroundStore(context.applicationContext) }
    var themeMode by remember { mutableStateOf(initialThemeMode) }
    var lang by remember { mutableStateOf(initialLang) }
    var wps by remember { mutableStateOf(initialWps) }
    var fontScale by remember { mutableStateOf(initialFontScale) }
    var auto by remember { mutableStateOf(initialAuto) }
    var sound by remember { mutableStateOf(initialSound) }
    var cardsBySentence by remember { mutableStateOf(initialCardsBySentence) }
    var instant by remember { mutableStateOf(initialInstant) }
    var guide by remember { mutableStateOf(initialGuide) }
    var background by remember { mutableStateOf(initialBackground) }
    var backgroundPath by remember { mutableStateOf(initialBackgroundPath) }
    var backgroundRemote by remember { mutableStateOf(initialBackgroundRemote) }
    var pendingImportPath by remember { mutableStateOf<String?>(null) }
    var backgroundFilter by remember { mutableStateOf(initialBackgroundFilter) }
    var dailyGoal by remember { mutableStateOf(initialDailyGoal) }
    var readerFont by remember { mutableStateOf(initialReaderFont) }
    var epubContinuous by remember { mutableStateOf(initialEpubContinuous) }
    var railSegments by remember { mutableStateOf(initialRailSegments) }
    var railTheme by remember { mutableStateOf(initialRailTheme) }
    var railPosition by remember { mutableStateOf(initialRailPosition) }
    var railShowLabels by remember { mutableStateOf(initialRailShowLabels) }
    var railCelebrate by remember { mutableStateOf(initialRailCelebrate) }
    var headingStyle by remember { mutableStateOf(initialHeadingStyle) }
    var descansoMin by remember { mutableStateOf(initialDescansoMin) }
    var telemetryEnabled by remember { mutableStateOf(initialTelemetryEnabled) }
    var imageError by remember { mutableStateOf<String?>(null) }
    var importingImage by remember { mutableStateOf(false) }
    var showAbout by remember { mutableStateOf(false) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            importingImage = true
            imageError = null
            scope.launch {
                val imported = runCatching {
                    withContext(Dispatchers.IO) { backgroundStore.import(uri) }
                }
                importingImage = false
                imported.onSuccess { newPath ->
                    val previousPending = pendingImportPath
                    backgroundPath = newPath
                    backgroundRemote = ""
                    background = "imagen"
                    pendingImportPath = newPath
                    if (
                        previousPending != null &&
                        previousPending != initialBackgroundPath &&
                        previousPending != newPath
                    ) {
                        withContext(Dispatchers.IO) { File(previousPending).delete() }
                    }
                }.onFailure {
                    imageError = t("settings.imageError")
                }
            }
        }
    }

    fun discardImported() {
        val pending = pendingImportPath
        if (pending != null && pending != initialBackgroundPath) {
            AppIoScope.scope.launch { File(pending).delete() }
        }
    }

    fun cancelDialog() {
        discardImported()
        onDismiss()
    }

    if (showAbout) {
        AboutDialog(onDismiss = { showAbout = false })
    } else {
        AlertDialog(
        onDismissRequest = { cancelDialog() },
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(t("settings.title"), style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                UpdateSection(updates)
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
                        "value" to String.format(NativeStrings.localeFor(lang), "%.1f", wps),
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
                    modifier = Modifier.semantics { contentDescription = t("settings.wpsAria") },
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
                    modifier = Modifier.semantics { contentDescription = t("settings.fontScaleAria") },
                )
                ToggleRow(t("settings.auto"), auto) { auto = it }
                ToggleRow(t("settings.sound"), sound) { sound = it }
                ToggleRow(t("settings.cardsBySentence"), cardsBySentence) { cardsBySentence = it }
                ToggleRow(t("settings.instant"), instant) { instant = it }
                Text(
                    t("settings.headingStyle"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                listOf(
                    "coreografiados" to t("settings.headingChoreographed"),
                    "texto" to t("settings.headingPlain"),
                ).forEach { (style, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { headingStyle = style },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = headingStyle == style, onClick = { headingStyle = style })
                        Text(label, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                Text(
                    t("settings.rest"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                AppSettingsStore.DESCANSO_OPTIONS.forEach { minutes ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { descansoMin = minutes },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = descansoMin == minutes, onClick = { descansoMin = minutes })
                        Text(
                            if (minutes == 0) t("settings.restOff") else "$minutes min",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }

                Text(
                    t("settings.reading"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                listOf(
                    "literata" to "Literata",
                    "garamond" to "EB Garamond",
                    "atkinson" to "Atkinson Hyperlegible",
                ).forEach { (code, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { readerFont = code },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = readerFont == code, onClick = { readerFont = code })
                        Text(
                            label,
                            style = MaterialTheme.typography.bodyMedium,
                            fontFamily = com.morino23.athena.ui.theme.readerFontFamily(code),
                        )
                    }
                }
                Text(
                    t("settings.dailyGoal", "n" to dailyGoal),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Slider(
                    value = dailyGoal.toFloat(),
                    onValueChange = { dailyGoal = it.roundToInt().coerceIn(1, 500) },
                    valueRange = 1f..500f,
                    modifier = Modifier.semantics { contentDescription = t("settings.dailyGoalAria") },
                )
                ToggleRow(t("settings.epubContinuous"), epubContinuous) { epubContinuous = it }

                Text(
                    t("settings.rail"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    t("settings.railPosition"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                listOf("top", "bottom", "left", "right").forEach { position ->
                    val labelKey = when (position) {
                        "top" -> "settings.railTop"
                        "bottom" -> "settings.railBottom"
                        "right" -> "settings.railRight"
                        else -> "settings.railLeft"
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { railPosition = position },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = railPosition == position, onClick = { railPosition = position })
                        Text(t(labelKey), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                Text(
                    t("settings.railSegments", "n" to railSegments),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Slider(
                    value = railSegments.toFloat(),
                    onValueChange = { railSegments = it.roundToInt().coerceIn(4, 24) },
                    valueRange = 4f..24f,
                    modifier = Modifier.semantics { contentDescription = t("settings.railSegmentsAria") },
                )
                Text(
                    t("settings.railColor"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                listOf("egeo", "dynamic", "amber", "emerald", "rose", "violet", "cyan").forEach { theme ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { railTheme = theme },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        RadioButton(selected = railTheme == theme, onClick = { railTheme = theme })
                        Box(
                            modifier = Modifier
                                .size(14.dp)
                                .clip(CircleShape)
                                .background(railColor(theme))
                        )
                        Text(t("rail.theme.$theme"), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                ToggleRow(t("settings.railLabels"), railShowLabels) { railShowLabels = it }
                ToggleRow(t("settings.railCelebrate"), railCelebrate) { railCelebrate = it }

                Text(
                    t("settings.guide"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                listOf(
                    "foco" to t("settings.guideFocus"),
                    "barrido" to t("settings.guideSweep"),
                ).forEach { (code, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { guide = code },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = guide == code, onClick = { guide = code })
                        Text(label, style = MaterialTheme.typography.bodyMedium)
                    }
                }

                Text(
                    t("settings.background"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                listOf(
                    "tema" to t("settings.bgTheme"),
                    "portada" to t("settings.bgCover"),
                    "imagen" to t("settings.bgImage"),
                ).forEach { (code, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { background = code },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        RadioButton(selected = background == code, onClick = { background = code })
                        Text(label, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                if (background == "imagen") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        TextButton(
                            onClick = { imagePicker.launch(arrayOf("image/*")) },
                            enabled = !importingImage,
                        ) {
                            Text(t("settings.chooseImage"), color = MaterialTheme.colorScheme.primary)
                        }
                        if (backgroundPath.isNotBlank() || backgroundRemote.isNotBlank()) {
                            TextButton(
                                onClick = {
                                    backgroundPath = ""
                                    backgroundRemote = ""
                                    background = "tema"
                                },
                                enabled = !importingImage,
                            ) {
                                Text(t("settings.removeImage"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    if (backgroundPath.isNotBlank()) {
                        Text(
                            t("settings.imageChosen"),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    imageError?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    }
                }
                if (background != "tema") {
                    Text(
                        t("settings.backgroundFilter", "n" to backgroundFilter),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Slider(
                        value = backgroundFilter.toFloat(),
                        onValueChange = { backgroundFilter = it.roundToInt().coerceIn(0, 100) },
                        valueRange = 0f..100f,
                        modifier = Modifier.semantics { contentDescription = t("settings.backgroundFilterAria") },
                    )
                }
                Text(
                    t("settings.privacy"),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                ToggleRow(t("settings.telemetry"), telemetryEnabled) { telemetryEnabled = it }
                Text(
                    t("settings.telemetryHint"),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                TextButton(onClick = { showAbout = true }) {
                    Text(t("settings.about"), color = MaterialTheme.colorScheme.primary)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val finalBackgroundPath = when {
                    background == "imagen" -> backgroundPath
                    initialBackground == "imagen" -> ""
                    else -> backgroundPath
                }
                val finalBackgroundRemote = when {
                    background == "imagen" -> backgroundRemote
                    initialBackground == "imagen" -> ""
                    else -> backgroundRemote
                }
                onSave(
                    AppSettingsDraft(
                        themeMode = themeMode,
                        lang = lang,
                        wps = wps,
                        fontScale = fontScale,
                        auto = auto,
                        sound = sound,
                        cardsBySentence = cardsBySentence,
                        instant = instant,
                        guide = guide,
                        background = background,
                        backgroundPath = finalBackgroundPath,
                        backgroundRemote = finalBackgroundRemote,
                        backgroundFilter = backgroundFilter,
                        dailyGoal = dailyGoal,
                        readerFont = readerFont,
                        epubContinuous = epubContinuous,
                        railSegments = railSegments,
                        railTheme = railTheme,
                        railPosition = railPosition,
                        railShowLabels = railShowLabels,
                        railCelebrate = railCelebrate,
                        headingStyle = headingStyle,
                        descansoMin = descansoMin,
                        telemetryEnabled = telemetryEnabled,
                    )
                )
                val stale = listOfNotNull(
                    initialBackgroundPath.takeIf { it.isNotBlank() && it != finalBackgroundPath },
                    pendingImportPath?.takeIf { it.isNotBlank() && it != finalBackgroundPath },
                ).distinct()
                if (stale.isNotEmpty()) {
                    // La ventana se cierra justo después de onSave: el scope de
                    // la composición se cancela y el borrado no puede depender
                    // de él.
                    AppIoScope.scope.launch { stale.forEach { File(it).delete() } }
                }
            }) {
                Text(t("common.save"), color = MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = {
            TextButton(onClick = { cancelDialog() }) { Text(t("common.cancel")) }
        },
        )
    }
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
