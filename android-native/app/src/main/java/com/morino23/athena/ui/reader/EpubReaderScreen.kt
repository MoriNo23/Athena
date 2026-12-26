package com.morino23.athena.ui.reader

import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.morino23.athena.core.BlockKind
import com.morino23.athena.core.EpubBlock
import com.morino23.athena.core.ReadingActivityTracker
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.data.AppIoScope
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.EpubDocument
import com.morino23.athena.data.ImageDecode
import com.morino23.athena.data.ReadingCelebrationStore
import com.morino23.athena.data.TeleprompterPositionStore
import com.morino23.athena.ui.theme.LocalReaderColors
import com.morino23.athena.ui.theme.ReaderBodyStyle
import com.morino23.athena.ui.theme.rememberReaderFontFamily
import com.morino23.athena.ui.teleprompter.TeleprompterScreen
import com.morino23.athena.i18n.LocalText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

@Composable
fun EpubReaderScreen(
    book: Book,
    repository: BookRepository,
    onBack: () -> Unit,
) {
    val t = LocalText.current
    val colors = LocalReaderColors.current
    val context = LocalContext.current
    val settingsStore = remember { AppSettingsStore(context.applicationContext) }
    val continuous = remember { settingsStore.epubContinuous }
    val railPosition = remember { settingsStore.railPosition }
    val railSegments = remember { settingsStore.railSegments }
    val railTheme = remember { settingsStore.railTheme }
    val railShowLabels = remember { settingsStore.railShowLabels }
    val railCelebrate = remember { settingsStore.railCelebrate }
    var document by remember(book.id) { mutableStateOf<EpubDocument?>(null) }
    var error by remember(book.id) { mutableStateOf<String?>(null) }
    var page by remember(book.id) { mutableStateOf(book.currentPage.coerceAtLeast(1)) }
    var teleprompterOpen by remember(book.id) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var finished by remember(book.id) {
        mutableStateOf(ReadingStats.isBookFinished(book.finishedAt, book.badgeTier))
    }
    var finishing by remember(book.id) { mutableStateOf(false) }
    var finishMessage by remember(book.id) { mutableStateOf<String?>(null) }
    val scrollState = rememberScrollState()
    val listState = rememberLazyListState()
    val activityTracker = remember(book.id) { ReadingActivityTracker(book.currentPage.coerceAtLeast(1)) }
    val celebrationStore = remember { ReadingCelebrationStore(context.applicationContext) }
    val positionStore = remember { TeleprompterPositionStore(context.applicationContext) }
    val dailyGoal = remember { AppSettingsStore(context.applicationContext).dailyGoal }
    var celebration by remember { mutableStateOf<DailyCelebration?>(null) }
    val pageForTracker = rememberUpdatedState(page)
    val readerReady = rememberUpdatedState(document != null && error == null)
    val lifecycleOwner = context as? LifecycleOwner

    LaunchedEffect(book.id) {
        runCatching { repository.loadEpub(book) }
            .onSuccess { parsed ->
                document = parsed
                page = positionStore.resume(book.id, book.currentPage, parsed.pages.size)
            }
            .onFailure { error = t("reader.errorOpenEpub") }
    }
    LaunchedEffect(document, page, continuous) {
        if (document != null) {
            repository.saveProgress(book.id, page)
            if (!continuous) scrollState.scrollTo(0)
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

    fun finishBook() {
        if (finishing || finished) return
        finishing = true
        finishMessage = null
        scope.launch {
            val result = runCatching { repository.finishBook(book.id) }.getOrNull()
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

    val pages = document?.pages
    val total = pages?.size ?: book.totalPages
    val continuousBlocks = remember(pages) {
        buildList {
            pages?.forEachIndexed { index, epubPage ->
                epubPage.blocks.forEach { block -> add((index + 1) to block) }
            }
        }
    }
    val pageStartIndex = remember(pages) {
        val count = pages?.size ?: 0
        val starts = IntArray(count + 1)
        var cursor = 0
        pages?.forEachIndexed { index, epubPage ->
            starts[index] = cursor
            cursor += epubPage.blocks.size
        }
        if (count > 0) starts[count] = cursor
        starts
    }
    LaunchedEffect(document, continuous, pages) {
        if (document != null && continuous && pages != null && pages.isNotEmpty()) {
            val targetPage = page.coerceIn(1, pages.size)
            listState.scrollToItem(pageStartIndex.getOrElse(targetPage - 1) { 0 })
            snapshotFlow { listState.firstVisibleItemIndex }.collect { index ->
                val mapped = continuousBlocks.getOrNull(index)?.first
                if (mapped != null && mapped != page) {
                    page = mapped
                }
            }
        }
    }
    val railProgress = if (total > 0) {
        if (page >= total) 1f else ((page - 1).toFloat() / total).coerceIn(0f, 1f)
    } else {
        0f
    }
    var lastMilestone by remember(book.id) { mutableStateOf<Int?>(null) }
    LaunchedEffect(page, total, railSegments, railCelebrate) {
        if (total <= 0) return@LaunchedEffect
        val segmentsNow = railSegments.coerceIn(4, 24)
        val boundaries = (1..segmentsNow).map { idx ->
            ((idx.toFloat() * total) / segmentsNow).roundToInt().coerceIn(1, total)
        }.distinct()
        val passed = boundaries.count { page >= it }
        val previous = lastMilestone
        if (previous == null) {
            lastMilestone = passed
        } else if (passed > previous) {
            lastMilestone = passed
            if (railCelebrate && page < total) {
                val pct = ((page.toFloat() / total) * 100).roundToInt()
                Toast.makeText(
                    context,
                    t("mile.title", "n" to passed, "m" to boundaries.size) + " · " +
                        t("mile.body", "pct" to pct, "page" to page),
                    Toast.LENGTH_SHORT,
                ).show()
            }
        }
    }
    if (teleprompterOpen && pages != null) {
        TeleprompterScreen(
            bookId = book.id,
            title = book.title,
            pages = pages,
            initialPage = page,
            coverFile = repository.coverFile(book),
            onPageCompleted = { pageNumber -> activityTracker.markPageCompleted(pageNumber) },
            onClose = { finalPage ->
                page = finalPage.coerceIn(1, total)
                teleprompterOpen = false
            },
        )
    } else {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.background)
                .safeDrawingPadding()
        ) {
            ReaderTopBar(
                title = book.title,
                pageLabel = if (document != null) {
                    t("reader.pageLabel", "page" to page, "total" to total)
                } else {
                    null
                },
                onBack = onBack,
                onTeleprompter = if (document != null && pages != null && pages.isNotEmpty()) {
                    { teleprompterOpen = true }
                } else null,
            )
            if (railPosition == "top") {
                ReaderRail(
                    progress = railProgress,
                    currentPage = page,
                    totalPages = total,
                    segments = railSegments,
                    theme = railTheme,
                    showLabels = railShowLabels,
                    position = railPosition,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 6.dp),
                )
            }
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                when {
                    error != null -> ReaderMessage(error ?: t("common.error"))
                    document == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                    }
                    else -> {
                        if (continuous && pages != null && continuousBlocks.isNotEmpty()) {
                            SelectionContainer {
                                LazyColumn(
                                    state = listState,
                                    modifier = Modifier.fillMaxSize(),
                                    contentPadding = PaddingValues(horizontal = 24.dp, vertical = 18.dp),
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    items(continuousBlocks) { entry ->
                                        BlockView(block = entry.second)
                                    }
                                }
                            }
                        } else {
                        val currentPage = pages?.getOrNull((page - 1).coerceAtLeast(0))
                        if (currentPage == null) {
                            ReaderMessage(t("reader.errorPageMissing"))
                        } else {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .verticalScroll(scrollState)
                                    .padding(horizontal = 24.dp, vertical = 18.dp),
                            ) {
                                SelectionContainer {
                                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        for (block in currentPage.blocks) {
                                            BlockView(block = block)
                                        }
                                    }
                                }
                            }
                        }
                        }
                    }
                }
                if (railPosition == "left" || railPosition == "right") {
                    ReaderRail(
                        progress = railProgress,
                        currentPage = page,
                        totalPages = total,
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
                    totalPages = total,
                    segments = railSegments,
                    theme = railTheme,
                    showLabels = railShowLabels,
                    position = railPosition,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 6.dp),
                )
            }
            if (document != null && total > 0) {
                if (page >= total && !finished) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 24.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.End,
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
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
                ReaderBottomBar(
                    page = page,
                    total = total,
                    onPrev = {
                        if (page > 1) {
                            if (continuous) {
                                val target = page - 1
                                scope.launch {
                                    listState.scrollToItem(pageStartIndex.getOrElse(target - 1) { 0 })
                                    page = target
                                }
                            } else {
                                page -= 1
                            }
                        }
                    },
                    onNext = {
                        if (page < total) {
                            if (continuous) {
                                val target = page + 1
                                scope.launch {
                                    listState.scrollToItem(pageStartIndex.getOrElse(target - 1) { 0 })
                                    page = target
                                }
                            } else {
                                page += 1
                            }
                        }
                    },
                )
            }
        }
    }
    celebration?.let { DailyGoalCelebrationDialog(celebration = it, onDismiss = { celebration = null }) }
}

@Composable
private fun ReaderMessage(text: String) {
    val colors = LocalReaderColors.current
    Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
        Text(text, color = colors.ink, style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable
private fun BlockView(block: EpubBlock) {
    val colors = LocalReaderColors.current
    val readerFont = rememberReaderFontFamily()
    val bodyStyle = remember(readerFont) { ReaderBodyStyle.copy(fontFamily = readerFont) }
    when (block.kind) {
        BlockKind.IMG -> {
            val bytes = block.imageBytes
            if (bytes != null) {
                var bitmap by remember(bytes) { mutableStateOf<android.graphics.Bitmap?>(null) }
                LaunchedEffect(bytes) {
                    bitmap = withContext(Dispatchers.IO) {
                        ImageDecode.decodeBytes(bytes, maxWidth = 1200, maxHeight = 1800)
                    }
                }
                val current = bitmap
                if (current != null) {
                    Image(
                        bitmap = current.asImageBitmap(),
                        contentDescription = block.alt,
                        contentScale = ContentScale.FillWidth,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 12.dp)
                            .aspectRatio(current.width.toFloat() / current.height.toFloat().coerceAtLeast(1f))
                            .clip(RoundedCornerShape(3.dp)),
                    )
                }
            }
        }
        BlockKind.H1, BlockKind.H2, BlockKind.H3, BlockKind.H4 -> {
            val style = when (block.kind) {
                BlockKind.H1 -> MaterialTheme.typography.headlineMedium
                BlockKind.H2 -> MaterialTheme.typography.headlineSmall
                BlockKind.H3 -> MaterialTheme.typography.titleLarge
                else -> MaterialTheme.typography.titleMedium
            }
            Text(
                text = block.text,
                style = style.copy(fontFamily = readerFont, lineHeight = style.fontSize * 1.25f),
                color = colors.ink,
                modifier = Modifier.padding(top = 18.dp, bottom = 8.dp),
            )
        }
        BlockKind.QUOTE -> {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 4.dp, top = 8.dp, bottom = 8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .width(2.dp)
                        .padding(top = 3.dp, bottom = 3.dp)
                        .background(colors.rule)
                )
                Text(
                    text = block.text,
                    style = bodyStyle.copy(fontStyle = FontStyle.Italic),
                    color = colors.ink,
                    modifier = Modifier.padding(start = 14.dp),
                )
            }
        }
        BlockKind.LI -> {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 4.dp, bottom = 6.dp),
            ) {
                Text(
                    text = "•",
                    style = bodyStyle,
                    color = colors.mutedInk,
                    modifier = Modifier.padding(end = 10.dp),
                )
                Text(text = block.text, style = bodyStyle, color = colors.ink)
            }
        }
        BlockKind.P -> {
            Text(
                text = block.text,
                style = bodyStyle,
                color = colors.ink,
                fontWeight = FontWeight.Normal,
                modifier = Modifier.padding(bottom = 12.dp),
            )
        }
    }
}
