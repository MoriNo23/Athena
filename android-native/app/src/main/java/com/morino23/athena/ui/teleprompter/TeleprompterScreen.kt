package com.morino23.athena.ui.teleprompter

import android.graphics.Bitmap
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.morino23.athena.core.BlockKind
import com.morino23.athena.core.EpubPage
import com.morino23.athena.core.TeleprompterTiming
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.ImageDecode
import com.morino23.athena.data.TeleprompterPositionStore
import com.morino23.athena.data.Telemetry
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import com.morino23.athena.ui.reader.ReaderTopBar
import com.morino23.athena.ui.theme.LocalReaderColors
import com.morino23.athena.i18n.LocalText
import com.morino23.athena.i18n.NativeStrings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.roundToInt

@Composable
fun TeleprompterScreen(
    bookId: String,
    title: String,
    pages: List<EpubPage>,
    initialPage: Int,
    coverFile: File? = null,
    onPageCompleted: (Int) -> Unit = {},
    onClose: (Int) -> Unit,
) {
    val t = LocalText.current
    val colors = LocalReaderColors.current
    val accent = MaterialTheme.colorScheme.primary
    val context = LocalContext.current
    val settingsStore = remember { AppSettingsStore(context.applicationContext) }
    val pageBlocks = remember(pages) {
        pages.map { page ->
            page.blocks
                .filter { it.kind != BlockKind.IMG && it.text.isNotBlank() }
                .map { TeleprompterTiming.TeleprompterBlock(it.kind, it.text) }
        }
    }
    val initialIndex = remember(pageBlocks, initialPage) {
        val wanted = (initialPage - 1).coerceIn(0, (pageBlocks.size - 1).coerceAtLeast(0))
        findPage(pageBlocks, wanted, 1) ?: findPage(pageBlocks, wanted - 1, -1)
    }

    if (initialIndex == null) {
        Box(Modifier.fillMaxSize().background(colors.background).safeDrawingPadding()) {
            Column(Modifier.fillMaxSize()) {
                ReaderTopBar(title = title, pageLabel = null, onBack = { onClose(initialPage) })
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(t("tp.noText"), color = colors.ink)
                }
            }
        }
        return
    }

    var pageIdx by remember { mutableStateOf(initialIndex) }
    val positionStore = remember { TeleprompterPositionStore(context.applicationContext) }
    val teleprompterStartedAt = remember { System.currentTimeMillis() }
    val savedPosition = remember(bookId, initialPage) { positionStore.load(bookId) }
    val initialCursor = if (savedPosition?.page == initialPage) savedPosition.cursor else 0
    var playing by remember { mutableStateOf(true) }
    var wps by remember {
        mutableStateOf(
            settingsStore.teleprompterWps.coerceIn(
                AppSettingsStore.MIN_WPS,
                AppSettingsStore.MAX_WPS,
            )
        )
    }
    var fontScale by remember {
        mutableStateOf(
            settingsStore.teleprompterFontScale.coerceIn(
                AppSettingsStore.MIN_FONT_SCALE,
                AppSettingsStore.MAX_FONT_SCALE,
            )
        )
    }
    val auto = remember { settingsStore.teleprompterAuto }
    val sound = remember { settingsStore.teleprompterSound }
    val cardsBySentence = remember { settingsStore.teleprompterCardsBySentence }
    val instant = remember { settingsStore.teleprompterInstant }
    val guide = remember { settingsStore.teleprompterGuide }
    val headingStyle = remember { settingsStore.teleprompterHeadingStyle }
    val descansoMin = remember { settingsStore.teleprompterDescansoMin }
    val background = remember { settingsStore.teleprompterBackground }
    val backgroundPath = remember { settingsStore.teleprompterBackgroundPath }
    val backgroundFilter = remember { settingsStore.teleprompterBackgroundFilter }
    val backgroundFile = remember(background, backgroundPath, coverFile) {
        when (background) {
            "portada" -> coverFile
            "imagen" -> backgroundPath.takeIf { it.isNotBlank() }?.let { File(it) }
            else -> null
        }
    }
    val backgroundBitmap by produceState<Bitmap?>(initialValue = null, key1 = backgroundFile) {
        value = withContext(Dispatchers.IO) {
            backgroundFile?.takeIf { it.exists() }?.let { file ->
                ImageDecode.decodeFile(file, maxWidth = 1600, maxHeight = 2000)
            }
        }
    }
    var progress by remember { mutableStateOf(0) }
    var finished by remember { mutableStateOf(false) }
    var chromeVisible by remember { mutableStateOf(true) }
    val (isLandscape, toggleOrientation) = rememberTeleprompterOrientation()
    val viewRef = remember { mutableStateOf<TeleprompterView?>(null) }
    val previousPage = remember(pageIdx, pageBlocks) { findPage(pageBlocks, pageIdx - 1, -1) }
    val nextPage = remember(pageIdx, pageBlocks) { findPage(pageBlocks, pageIdx + 1, 1) }
    TeleprompterRestReminder(
        descansoMin = descansoMin,
        playing = playing,
        pageKey = pageIdx,
        onPause = { playing = false },
        onResume = { playing = true },
    )

    val lifecycleOwner = context as? LifecycleOwner
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) {
                playing = false
            }
        }
        lifecycleOwner?.lifecycle?.addObserver(observer)
        onDispose { lifecycleOwner?.lifecycle?.removeObserver(observer) }
    }

    fun persistPosition() {
        val view = viewRef.value ?: return
        positionStore.save(bookId, pageIdx + 1, view.currentCursor())
    }
    LaunchedEffect(pageIdx, initialIndex) {
        while (true) {
            delay(2000)
            persistPosition()
        }
    }
    LaunchedEffect(Unit) {
        Telemetry.log(
            context,
            "teleprompter_open",
            mapOf("format" to "epub", "pages" to pageBlocks.size),
        )
    }

    fun goTo(target: Int?) {
        if (target == null) return
        pageIdx = target
        finished = false
    }

    BackHandler {
        persistPosition()
        onClose(pageIdx + 1)
    }
    DisposableEffect(Unit) {
        onDispose {
            Telemetry.log(
                context,
                "teleprompter_close",
                mapOf(
                    "format" to "epub",
                    "seconds" to ((System.currentTimeMillis() - teleprompterStartedAt) / 1000).coerceAtLeast(0),
                    "page" to pageIdx + 1,
                ),
            )
            persistPosition()
            viewRef.value?.release()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
    ) {
        LaunchedEffect(instant, auto, finished, pageIdx, playing) {
            if (instant && auto && finished && !playing) {
                val next = findPage(pageBlocks, pageIdx + 1, 1)
                if (next != null) {
                    delay(TeleprompterTiming.PAGE_TURN_MS)
                    pageIdx = next
                    finished = false
                    playing = true
                }
            }
        }
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(top = if (chromeVisible) 52.dp else 0.dp),
            factory = { context ->
                TeleprompterView(context).also { view ->
                    viewRef.value = view
                    view.setOnClickListener { chromeVisible = !chromeVisible }
                }
            },
            update = { view ->
                view.setColors(
                    colors.background.toArgb(),
                    colors.ink.toArgb(),
                    colors.mutedInk.toArgb(),
                    accent.toArgb(),
                )
                view.setWps(wps)
                view.setFontScale(fontScale)
                view.setPorFrase(cardsBySentence)
                view.setSound(sound)
                view.setInstant(instant)
                view.setGuideStyle(guide)
                view.setHeadingStyle(headingStyle)
                view.setBackgroundFilter(backgroundFilter)
                view.setBackground(if (background == "tema") null else backgroundBitmap)
                view.setContent(
                    pageIdx,
                    pageBlocks[pageIdx],
                    startCursor = if (pageIdx == initialIndex) initialCursor else 0,
                )
                view.onProgress = { pct -> if (pct != progress) progress = pct }
                view.onUserPause = { playing = false }
                view.onPageFinished = {
                    onPageCompleted(pageIdx + 1)
                    val next = findPage(pageBlocks, pageIdx + 1, 1)
                    if (next != null && auto && !instant) {
                        pageIdx = next
                        finished = false
                    } else {
                        playing = false
                        finished = true
                    }
                }
                view.setPlaying(playing)
            },
        )

        if (chromeVisible) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(colors.background.copy(alpha = 0.94f))
                ) {
                    ReaderTopBar(
                        title = title,
                        pageLabel = t("tp.pageLabel", "page" to pageIdx + 1, "pages" to pages.size) +
                            (TeleprompterTiming.endLabelKey(finished, nextPage == null)?.let { t(it) } ?: ""),
                        onBack = {
                            persistPosition()
                            onClose(pageIdx + 1)
                        },
                    )
                }
                Spacer(Modifier.weight(1f))
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                    shape = RoundedCornerShape(topStart = 10.dp, topEnd = 10.dp),
                    shadowElevation = 10.dp,
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 18.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(3.dp)
                                .background(MaterialTheme.colorScheme.outlineVariant)
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth((progress / 100f).coerceIn(0f, 1f))
                                    .fillMaxHeight()
                                    .background(MaterialTheme.colorScheme.primary)
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            TextButton(onClick = { goTo(previousPage) }, enabled = previousPage != null) {
                                Text(t("tp.previousPage"), color = if (previousPage != null) colors.ink else colors.mutedInk.copy(alpha = 0.4f))
                            }
                            Button(
                                onClick = {
                                    if (finished && nextPage != null) {
                                        goTo(nextPage)
                                        playing = true
                                    } else {
                                        playing = !playing
                                    }
                                },
                                enabled = !finished || nextPage != null,
                                shape = RoundedCornerShape(4.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MaterialTheme.colorScheme.primary,
                                    contentColor = MaterialTheme.colorScheme.onPrimary,
                                ),
                            ) {
                                Text(
                                    if (playing) t("tp.pause") else t("tp.resume"),
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            TextButton(onClick = { goTo(nextPage) }, enabled = nextPage != null) {
                                Text(t("tp.nextPage"), color = if (nextPage != null) colors.ink else colors.mutedInk.copy(alpha = 0.4f))
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(t("tp.speed"), style = MaterialTheme.typography.labelMedium, color = colors.ink)
                            Slider(
                                value = wps,
                                onValueChange = { value ->
                                    wps = ((value * 10f).roundToInt() / 10f).coerceIn(0.8f, 4f)
                                    settingsStore.teleprompterWps = wps
                                },
                                valueRange = 0.8f..4f,
                                enabled = !instant,
                                colors = SliderDefaults.colors(
                                    thumbColor = MaterialTheme.colorScheme.primary,
                                    activeTrackColor = MaterialTheme.colorScheme.primary,
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .semantics { contentDescription = t("tp.wpsAria") },
                            )
                            Text(
                                if (instant) {
                                    t("tp.instantLabel")
                                } else {
                                    "${String.format(NativeStrings.localeFor(t.lang), "%.1f", wps)} ${t("settings.wpsUnit")}"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.ink,
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            TextButton(
                                onClick = {
                                    fontScale = (fontScale - 0.1f).coerceAtLeast(0.8f)
                                    settingsStore.teleprompterFontScale = fontScale
                                },
                                modifier = Modifier.semantics { contentDescription = t("tp.fontMinusAria") },
                            ) {
                                Text(
                                    "A−",
                                    color = colors.ink,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clearAndSetSemantics { },
                                )
                            }
                            Text(
                                t("tp.text", "n" to (fontScale * 100).roundToInt()),
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.mutedInk,
                            )
                            TextButton(
                                onClick = {
                                    fontScale = (fontScale + 0.1f).coerceAtMost(1.6f)
                                    settingsStore.teleprompterFontScale = fontScale
                                },
                                modifier = Modifier.semantics { contentDescription = t("tp.fontPlusAria") },
                            ) {
                                Text(
                                    "A+",
                                    color = colors.ink,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clearAndSetSemantics { },
                                )
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            TextButton(onClick = {
                                chromeVisible = false
                                Toast.makeText(context, t("tp.uiHiddenHint"), Toast.LENGTH_SHORT).show()
                            }) {
                                Text(t("tp.hideUi"), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                            }
                            TextButton(onClick = toggleOrientation) {
                                Text(
                                    if (isLandscape) t("tp.vertical") else t("tp.horizontal"),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun findPage(blocks: List<List<TeleprompterTiming.TeleprompterBlock>>, start: Int, step: Int): Int? {
    var index = start
    while (index in blocks.indices) {
        if (blocks[index].isNotEmpty()) return index
        index += step
    }
    return null
}
