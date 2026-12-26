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
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.runtime.mutableStateMapOf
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
import com.morino23.athena.core.TeleprompterTiming
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.TeleprompterPositionStore
import com.morino23.athena.data.Telemetry
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.data.ImageDecode
import com.morino23.athena.data.PdfOcrCache
import com.morino23.athena.data.PdfOcrExtractor
import com.morino23.athena.data.PdfPageRenderer
import com.morino23.athena.data.PdfRendererSlot
import com.morino23.athena.i18n.LocalText
import com.morino23.athena.i18n.NativeStrings
import com.morino23.athena.ui.reader.ReaderTopBar
import com.morino23.athena.ui.theme.LocalReaderColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import kotlin.math.roundToInt

@Composable
fun PdfTeleprompterScreen(
    book: Book,
    repository: BookRepository,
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
    val cache = remember { PdfOcrCache(context.applicationContext) }
    val extractor = remember { PdfOcrExtractor() }
    var renderer by remember(book.id) { mutableStateOf<PdfPageRenderer?>(null) }
    val rendererSlot = remember(book.id) { PdfRendererSlot() }
    var openError by remember(book.id) { mutableStateOf<String?>(null) }
    val pageCount = book.totalPages.coerceAtLeast(1)
    val positionStore = remember { TeleprompterPositionStore(context.applicationContext) }
    val teleprompterStartedAt = remember { System.currentTimeMillis() }
    val savedPosition = remember(book.id, initialPage) { positionStore.load(book.id) }
    val initialCursor = if (savedPosition?.page == initialPage) savedPosition.cursor else 0
    var pageIdx by remember(book.id) { mutableStateOf(initialPage.coerceIn(1, pageCount)) }
    val pageBlocks = remember { mutableStateMapOf<Int, List<TeleprompterTiming.TeleprompterBlock>>() }
    var loading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }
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
    val previousPage = remember(pageIdx, pageCount) { if (pageIdx > 1) pageIdx - 1 else null }
    val nextPage = remember(pageIdx, pageCount) { if (pageIdx < pageCount) pageIdx + 1 else null }
    val currentBlocks = pageBlocks[pageIdx]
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
        positionStore.save(book.id, pageIdx, view.currentCursor())
    }
    LaunchedEffect(pageIdx) {
        while (true) {
            delay(2000)
            persistPosition()
        }
    }
    LaunchedEffect(Unit) {
        Telemetry.log(
            context,
            "teleprompter_open",
            mapOf("format" to "pdf", "pages" to pageCount),
        )
    }

    fun goTo(target: Int?) {
        if (target == null) return
        pageIdx = target
        finished = false
        progress = 0
        loadError = null
    }

    BackHandler {
        persistPosition()
        onClose(pageIdx)
    }
    DisposableEffect(Unit) {
        onDispose {
            Telemetry.log(
                context,
                "teleprompter_close",
                mapOf(
                    "format" to "pdf",
                    "seconds" to ((System.currentTimeMillis() - teleprompterStartedAt) / 1000).coerceAtLeast(0),
                    "page" to pageIdx,
                ),
            )
            persistPosition()
            viewRef.value?.release()
        }
    }
    DisposableEffect(rendererSlot) {
        onDispose { rendererSlot.close() }
    }
    val activeRenderer = renderer
    DisposableEffect(extractor) {
        onDispose { extractor.close() }
    }

    LaunchedEffect(book.id) {
        try {
            val opened = repository.openPdf(book)
            if (!isActive) {
                opened.close()
                return@LaunchedEffect
            }
            rendererSlot.replace(opened)
            renderer = opened
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            openError = t("reader.errorOpenPdf")
        }
    }

    LaunchedEffect(openError) {
        if (openError != null) {
            loading = false
            loadError = openError
        }
    }

    LaunchedEffect(activeRenderer, pageIdx) {
        val currentRenderer = activeRenderer ?: return@LaunchedEffect
        if (pageBlocks.containsKey(pageIdx)) {
            loading = false
            loadError = null
            return@LaunchedEffect
        }
        loading = true
        loadError = null
        var pendingBitmap: Bitmap? = null
        var handedOff = false
        try {
            val cached = withContext(Dispatchers.IO) { cache.read(book.id, pageIdx) }
            val text = if (cached != null) {
                cached
            } else {
                val bitmap = withContext(Dispatchers.IO) {
                    currentRenderer.render(pageIdx - 1, 1400)?.also { pendingBitmap = it }
                } ?: throw IOException(t("reader.errorRenderPage"))
                pendingBitmap = null
                handedOff = true
                val recognized = extractor.recognize(bitmap, recycleWhenDone = true).text
                withContext(Dispatchers.IO) { cache.write(book.id, pageIdx, recognized) }
                recognized
            }
            val blocks = text.split(Regex("\\n\\s*\\n"))
                .map { it.replace(Regex("\\s+"), " ").trim() }
                .filter { it.isNotEmpty() }
                .map { TeleprompterTiming.TeleprompterBlock(BlockKind.P, it) }
            loading = false
            pageBlocks[pageIdx] = blocks
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            loading = false
            loadError = t("reader.ocrError")
        } finally {
            if (!handedOff) {
                pendingBitmap?.let { discarded -> runCatching { discarded.recycle() } }
            }
        }
    }

    LaunchedEffect(pageIdx) { progress = 0 }
    LaunchedEffect(instant, auto, finished, pageIdx, playing) {
        if (instant && auto && finished && !playing && pageIdx < pageCount) {
            delay(TeleprompterTiming.PAGE_TURN_MS)
            pageIdx += 1
            finished = false
            playing = true
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
    ) {
        val blocks = currentBlocks
        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CircularProgressIndicator(color = accent)
                    Text(t("reader.recognizingText"), color = colors.mutedInk, style = MaterialTheme.typography.bodySmall)
                }
            }
            loadError != null -> Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(loadError.orEmpty(), color = colors.ink, style = MaterialTheme.typography.bodyLarge)
            }
            blocks == null || blocks.isEmpty() -> Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(t("reader.noTextFound"), color = colors.ink, style = MaterialTheme.typography.bodyLarge)
            }
            else -> AndroidView(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
                    .padding(top = if (chromeVisible) 52.dp else 0.dp),
                factory = { viewContext ->
                    TeleprompterView(viewContext).also { view ->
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
                        blocks,
                        startCursor = if (pageIdx == initialPage) initialCursor else 0,
                    )
                view.onProgress = { pct -> if (pct != progress) progress = pct }
                view.onUserPause = { playing = false }
                    view.onPageFinished = {
                        onPageCompleted(pageIdx)
                        val next = if (pageIdx < pageCount) pageIdx + 1 else null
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
                onRelease = { view -> view.release() },
            )
        }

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
                        title = book.title,
                        pageLabel = t("tp.pageLabel", "page" to pageIdx, "pages" to pageCount) +
                            (TeleprompterTiming.endLabelKey(finished, nextPage == null)?.let { t(it) } ?: ""),
                        onBack = {
                            persistPosition()
                            onClose(pageIdx)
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
                                enabled = (!finished && !loading && !blocks.isNullOrEmpty()) || (finished && nextPage != null),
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
