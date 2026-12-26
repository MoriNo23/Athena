package com.morino23.athena.ui.reader

import android.graphics.Bitmap
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.data.AppIoScope
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.ReadingCelebrationStore
import com.morino23.athena.data.PdfPageRenderer
import com.morino23.athena.data.PdfOcrCache
import com.morino23.athena.data.PdfOcrExtractor
import com.morino23.athena.data.PdfRendererSlot
import com.morino23.athena.data.TeleprompterPositionStore
import com.morino23.athena.core.ReadingActivityTracker
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.ui.theme.LocalReaderColors
import com.morino23.athena.ui.theme.rememberReaderFontFamily
import com.morino23.athena.ui.teleprompter.PdfTeleprompterScreen
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import com.morino23.athena.i18n.LocalText
import kotlin.math.roundToInt

@Composable
fun PdfReaderScreen(
    book: Book,
    repository: BookRepository,
    onBack: () -> Unit,
) {
    val t = LocalText.current
    val colors = LocalReaderColors.current
    val readerFont = rememberReaderFontFamily()
    val context = LocalContext.current
    val settingsStore = remember { AppSettingsStore(context.applicationContext) }
    val railPosition = remember { settingsStore.railPosition }
    val railSegments = remember { settingsStore.railSegments }
    val railTheme = remember { settingsStore.railTheme }
    val railShowLabels = remember { settingsStore.railShowLabels }
    val railCelebrate = remember { settingsStore.railCelebrate }
    var page by remember(book.id) { mutableStateOf(book.currentPage.coerceAtLeast(1)) }
    var pageCount by remember(book.id) { mutableStateOf(book.totalPages.coerceAtLeast(1)) }
    var renderer by remember(book.id) { mutableStateOf<PdfPageRenderer?>(null) }
    val rendererSlot = remember(book.id) { PdfRendererSlot() }
    var bitmap by remember(book.id) { mutableStateOf<android.graphics.Bitmap?>(null) }
    var renderedPage by remember(book.id) { mutableStateOf(0) }
    var showText by remember(book.id) { mutableStateOf(false) }
    var ocrText by remember(book.id) { mutableStateOf<String?>(null) }
    var ocrLoading by remember(book.id) { mutableStateOf(false) }
    var ocrError by remember(book.id) { mutableStateOf<String?>(null) }
    val ocrExtractor = remember(book.id) { PdfOcrExtractor() }
    val ocrCache = remember { PdfOcrCache(context.applicationContext) }
    val positionStore = remember { TeleprompterPositionStore(context.applicationContext) }
    var error by remember(book.id) { mutableStateOf<String?>(null) }
    val density = LocalDensity.current
    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val targetWidth = remember(screenWidthDp, density) {
        with(density) { screenWidthDp.dp.roundToPx() }.coerceIn(720, 1600)
    }
    val scrollState = rememberScrollState()
    val scope = rememberCoroutineScope()
    var finished by remember(book.id) {
        mutableStateOf(ReadingStats.isBookFinished(book.finishedAt, book.badgeTier))
    }
    var teleprompterOpen by remember(book.id) { mutableStateOf(false) }
    var finishing by remember(book.id) { mutableStateOf(false) }
    var finishMessage by remember(book.id) { mutableStateOf<String?>(null) }
    val activityTracker = remember(book.id) { ReadingActivityTracker(book.currentPage.coerceAtLeast(1)) }
    val celebrationStore = remember { ReadingCelebrationStore(context.applicationContext) }
    val dailyGoal = remember { AppSettingsStore(context.applicationContext).dailyGoal }
    var celebration by remember { mutableStateOf<DailyCelebration?>(null) }
    val pageForTracker = rememberUpdatedState(page)
    val readerReady = rememberUpdatedState(renderer != null && error == null)
    var reloadEpoch by remember(book.id) { mutableStateOf(0) }
    val lifecycleOwner = context as? LifecycleOwner

    fun finishBook() {
        if (finishing || finished) return
        finishing = true
        finishMessage = null
        scope.launch {
            val result = try {
                repository.finishBook(book.id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            }
            finishing = false
            if (result == null) {
                finishMessage = t("reader.finishError")
                return@launch
            }
            when {
                result.tier != null -> {
                    finished = true
                    finishMessage = t(
                        "reader.finishedTier",
                        "tier" to ReadingStats.tierLabel(result.tier, t.lang),
                    )
                }
                result.reason == "metadata" -> finishMessage = t("reader.missingAuthor")
                result.reason == "recent" -> {
                    finished = true
                    finishMessage = t("reader.recent")
                }
                else -> finishMessage = t("reader.finishError")
            }
        }
    }

    LaunchedEffect(book.id, reloadEpoch) {
        try {
            val opened = repository.openPdf(book)
            if (!isActive) {
                opened.close()
                return@LaunchedEffect
            }
            rendererSlot.replace(opened)
            renderer = opened
            pageCount = opened.pageCount.coerceAtLeast(1)
            page = positionStore.resume(book.id, book.currentPage, pageCount)
            error = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            error = t("reader.errorOpenPdf")
        }
    }
    DisposableEffect(rendererSlot) {
        onDispose { rendererSlot.close() }
    }
    val activeRenderer = renderer
    DisposableEffect(ocrExtractor) {
        onDispose { ocrExtractor.close() }
    }
    LaunchedEffect(renderer, page, targetWidth, reloadEpoch) {
        val currentRenderer = renderer ?: return@LaunchedEffect
        if (page !in 1..pageCount) return@LaunchedEffect
        error = null
        var pendingBitmap: Bitmap? = null
        var delivered = false
        try {
            val rendered = withContext(Dispatchers.IO) {
                currentRenderer.render(page - 1, targetWidth)?.also { pendingBitmap = it }
            }
            pendingBitmap = null
            delivered = true
            if (rendered != null) {
                bitmap = rendered
                renderedPage = page
                repository.saveProgress(book.id, page)
                scrollState.scrollTo(0)
            } else if (error == null && !currentRenderer.isClosed) {
                error = t("reader.errorRenderPage")
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            if (!delivered && error == null && !currentRenderer.isClosed) {
                error = t("reader.errorRenderPage")
            } else {
                throw failure
            }
        } finally {
            pendingBitmap?.let { discarded -> runCatching { discarded.recycle() } }
        }
    }
    LaunchedEffect(book.id) {
        while (true) {
            delay(1000)
            val visible = (lifecycleOwner?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) ?: true) &&
                readerReady.value
            val delta = activityTracker.onTick(1000L, pageForTracker.value, visible)
            if (delta != null) {
                repository.recordReading(book.id, delta.pagesRead, delta.minutes)
                checkDailyGoalCelebration(repository, celebrationStore, dailyGoal)?.let { celebration = it }
            }
        }
    }
    DisposableEffect(book.id) {
        onDispose {
            val delta = activityTracker.drain()
            if (delta != null) {
                AppIoScope.scope.launch {
                    runCatching { repository.recordReading(book.id, delta.pagesRead, delta.minutes) }
                }
            }
        }
    }

    LaunchedEffect(book.id, page) {
        ocrText = null
        ocrError = null
        ocrLoading = false
    }

    LaunchedEffect(book.id, showText, page, renderedPage, bitmap) {
        if (!showText) {
            ocrLoading = false
            return@LaunchedEffect
        }
        ocrError = null
        try {
            val cached = withContext(Dispatchers.IO) { ocrCache.read(book.id, page) }
            if (cached != null) {
                ocrText = cached
                ocrLoading = false
                return@LaunchedEffect
            }
            if (renderedPage != page) return@LaunchedEffect
            val currentBitmap = bitmap ?: return@LaunchedEffect
            ocrLoading = true
            ocrText = null
            val recognized = ocrExtractor.recognize(currentBitmap)
            ocrLoading = false
            if (recognized.text.isBlank()) {
                ocrText = null
                ocrError = t("reader.noTextFound")
            } else {
                ocrText = recognized.text
                withContext(Dispatchers.IO) {
                    ocrCache.write(book.id, page, recognized.text)
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            ocrLoading = false
            ocrError = t("reader.ocrError")
        }
    }
    val railProgress = if (pageCount > 0) {
        if (page >= pageCount) 1f else ((page - 1).toFloat() / pageCount).coerceIn(0f, 1f)
    } else {
        0f
    }
    var lastMilestone by remember(book.id) { mutableStateOf<Int?>(null) }
    LaunchedEffect(page, pageCount, railSegments, railCelebrate) {
        if (pageCount <= 0) return@LaunchedEffect
        val segmentsNow = railSegments.coerceIn(4, 24)
        val boundaries = (1..segmentsNow).map { idx ->
            ((idx.toFloat() * pageCount) / segmentsNow).roundToInt().coerceIn(1, pageCount)
        }.distinct()
        val passed = boundaries.count { page >= it }
        val previous = lastMilestone
        if (previous == null) {
            lastMilestone = passed
        } else if (passed > previous) {
            lastMilestone = passed
            if (railCelebrate && page < pageCount) {
                val pct = ((page.toFloat() / pageCount) * 100).roundToInt()
                Toast.makeText(
                    context,
                    t("mile.title", "n" to passed, "m" to boundaries.size) + " · " +
                        t("mile.body", "pct" to pct, "page" to page),
                    Toast.LENGTH_SHORT,
                ).show()
            }
        }
    }

    if (teleprompterOpen) {
        PdfTeleprompterScreen(
            book = book,
            repository = repository,
            initialPage = page,
            coverFile = repository.coverFile(book),
            onPageCompleted = { pageNumber -> activityTracker.markPageCompleted(pageNumber) },
            onClose = { finalPage ->
                page = finalPage.coerceIn(1, pageCount)
                teleprompterOpen = false
            },
        )
        celebration?.let { DailyGoalCelebrationDialog(celebration = it, onDismiss = { celebration = null }) }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .safeDrawingPadding()
    ) {
        ReaderTopBar(
            title = book.title,
            pageLabel = t("reader.pageLabel", "page" to page, "total" to pageCount),
            onBack = onBack,
            onOcr = { showText = !showText },
            ocrLabel = if (showText) t("reader.imageMode") else t("reader.textMode"),
            onTeleprompter = { teleprompterOpen = true },
        )
        if (railPosition == "top") {
            ReaderRail(
                progress = railProgress,
                currentPage = page,
                totalPages = pageCount,
                segments = railSegments,
                theme = railTheme,
                showLabels = railShowLabels,
                position = railPosition,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 6.dp),
            )
        }
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(scrollState),
                contentAlignment = Alignment.TopCenter,
            ) {
            when {
                error != null -> Column(
                    modifier = Modifier.padding(24.dp),
                    verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = error ?: t("common.error"),
                        color = colors.ink,
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    TextButton(onClick = {
                        error = null
                        reloadEpoch += 1
                    }) {
                        Text(t("reader.tryAgain"), color = MaterialTheme.colorScheme.primary)
                    }
                }
                showText -> when {
                    ocrLoading -> Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxWidth().padding(top = 80.dp),
                    ) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                        Text(
                            t("reader.recognizingText"),
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.mutedInk,
                        )
                    }
                    ocrError != null -> Text(
                        text = ocrError ?: "",
                        color = colors.ink,
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(24.dp),
                    )
                    ocrText != null -> SelectionContainer {
                        Text(
                            text = ocrText ?: "",
                            color = colors.ink,
                            style = MaterialTheme.typography.bodyLarge.copy(fontFamily = readerFont),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 20.dp, vertical = 12.dp),
                        )
                    }
                    else -> Box(Modifier.fillMaxWidth().padding(top = 80.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                    }
                }
                bitmap != null -> Image(
                    bitmap = bitmap!!.asImageBitmap(),
                    contentDescription = t(
                        "reader.pageLabel",
                        "page" to page,
                        "total" to pageCount,
                    ),
                    contentScale = ContentScale.FillWidth,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 8.dp)
                )
                else -> Box(Modifier.fillMaxWidth().padding(top = 80.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                }
            }
            }
            if (railPosition == "left" || railPosition == "right") {
                ReaderRail(
                    progress = railProgress,
                    currentPage = page,
                    totalPages = pageCount,
                    segments = railSegments,
                    theme = railTheme,
                    showLabels = railShowLabels,
                    position = railPosition,
                    modifier = Modifier
                        .align(if (railPosition == "left") Alignment.CenterStart else Alignment.CenterEnd)
                        .fillMaxHeight()
                        .padding(vertical = 16.dp, horizontal = 4.dp),
                )
            }
        }
        if (railPosition == "bottom") {
            ReaderRail(
                progress = railProgress,
                currentPage = page,
                totalPages = pageCount,
                segments = railSegments,
                theme = railTheme,
                showLabels = railShowLabels,
                position = railPosition,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 6.dp),
            )
        }
        if (error == null) {
            if (page >= pageCount && !finished) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 24.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = androidx.compose.foundation.layout.Arrangement.End,
                ) {
                    finishMessage?.let {
                        Text(
                            text = it,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.mutedInk,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    TextButton(onClick = { finishBook() }, enabled = !finishing) {
                        Text(
                            text = if (finishing) t("reader.saving") else t("reader.finishBook"),
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }
            ReaderBottomBar(
                page = page,
                total = pageCount,
                onPrev = { if (page > 1) page -= 1 },
                onNext = { if (page < pageCount) page += 1 },
            )
        }
    }
    celebration?.let { DailyGoalCelebrationDialog(celebration = it, onDismiss = { celebration = null }) }
}
