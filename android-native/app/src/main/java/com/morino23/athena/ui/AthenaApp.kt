package com.morino23.athena.ui

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.ReadingReminderStore
import com.morino23.athena.data.ServerSync
import com.morino23.athena.data.SyncedSession
import com.morino23.athena.data.SyncStore
import com.morino23.athena.i18n.LocalText
import com.morino23.athena.i18n.NativeStrings
import com.morino23.athena.notifications.ReadingNotifications
import com.morino23.athena.ui.library.LibraryScreen
import com.morino23.athena.ui.reader.EpubReaderScreen
import com.morino23.athena.ui.reader.PdfReaderScreen
import com.morino23.athena.ui.reminders.ReminderSettingsDialog
import com.morino23.athena.ui.reminders.ReminderSetupDialog
import com.morino23.athena.ui.settings.AppSettingsDialog
import com.morino23.athena.ui.update.UpdateController
import com.morino23.athena.ui.update.UpdatePromptDialog
import com.morino23.athena.ui.sync.SyncDialog
import com.morino23.athena.ui.sync.SyncUiStatus
import com.morino23.athena.ui.sync.probeSyncServer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun AthenaApp(
    themeMode: String = AppSettingsStore.THEME_SYSTEM,
    resumeTick: Int = 0,
    onThemeModeChange: (String) -> Unit = {},
    onLanguageChange: (String) -> Unit = {},
) {
    val context = LocalContext.current
    val t = LocalText.current
    val appContext = context.applicationContext
    val repository = remember { BookRepository(appContext) }
    val reminderStore = remember { ReadingReminderStore(appContext) }
    val syncStore = remember { SyncStore(appContext) }
    val appSettingsStore = remember { AppSettingsStore(appContext) }
    val scope = rememberCoroutineScope()
    val updates = remember { UpdateController(appContext, appSettingsStore, scope) }
    var books by remember { mutableStateOf<List<Book>>(emptyList()) }
    var sessions by remember { mutableStateOf<List<SyncedSession>>(emptyList()) }
    var dailyGoal by remember { mutableStateOf(appSettingsStore.dailyGoal) }
    var railSegments by remember { mutableStateOf(appSettingsStore.railSegments) }
    var railTheme by remember { mutableStateOf(appSettingsStore.railTheme) }
    var loading by remember { mutableStateOf(true) }
    var importing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var openBook by remember { mutableStateOf<Book?>(null) }
    var syncStatus by remember {
        mutableStateOf(
            if (syncStore.baseUrl.isNullOrBlank()) SyncUiStatus.Unconfigured else SyncUiStatus.Checking
        )
    }

    var reminderTime by remember { mutableStateOf(reminderStore.reminderTime) }
    var promptDismissed by remember { mutableStateOf(reminderStore.promptDismissed) }
    var showReminderSetup by remember { mutableStateOf(false) }
    var showReminderSettings by remember { mutableStateOf(false) }
    var showSyncDialog by remember { mutableStateOf(false) }
    var showAppSettings by remember { mutableStateOf(false) }
    var reminderError by remember { mutableStateOf<String?>(null) }
    var pendingActivation by remember { mutableStateOf<String?>(null) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val time = pendingActivation
        pendingActivation = null
        if (granted && time != null) {
            reminderStore.reminderTime = time
            reminderStore.promptDismissed = true
            reminderTime = time
            promptDismissed = true
            reminderError = null
            showReminderSetup = false
            showReminderSettings = false
        } else if (!granted) {
            reminderError = t("library.notifyPermissionError")
        }
    }

    fun applyReminderTime(time: String) {
        reminderStore.reminderTime = time
        reminderStore.promptDismissed = true
        reminderTime = time
        promptDismissed = true
        reminderError = null
        showReminderSetup = false
        showReminderSettings = false
    }

    fun activateReminder(time: String) {
        val needsPermission = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) != PackageManager.PERMISSION_GRANTED
        if (needsPermission) {
            pendingActivation = time
            reminderError = null
            permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            applyReminderTime(time)
        }
    }

    fun dismissReminderSetup() {
        reminderStore.promptDismissed = true
        promptDismissed = true
        reminderError = null
        showReminderSetup = false
    }

    fun disableReminder() {
        reminderStore.reminderTime = null
        reminderStore.promptDismissed = true
        reminderTime = null
        promptDismissed = true
        reminderError = null
        showReminderSettings = false
    }

    fun refresh(showLoading: Boolean = false) {
        scope.launch {
            if (showLoading) loading = true
            runCatching { repository.listBooks() to repository.listSessions() }
                .onSuccess { (loadedBooks, loadedSessions) ->
                    books = loadedBooks
                    sessions = loadedSessions
                }
                .onFailure { error = it.message ?: t("library.loadError") }
            loading = false
        }
    }

    fun refreshSyncStatus() {
        val baseUrl = syncStore.baseUrl.orEmpty()
        if (baseUrl.isBlank()) {
            syncStatus = SyncUiStatus.Unconfigured
            return
        }
        scope.launch {
            if (syncStatus != SyncUiStatus.Syncing) syncStatus = SyncUiStatus.Checking
            val connected = runCatching {
                probeSyncServer(baseUrl, syncStore.token.orEmpty())
            }.getOrDefault(false)
            if (syncStatus != SyncUiStatus.Syncing) {
                syncStatus = if (connected) SyncUiStatus.Connected else SyncUiStatus.Offline
            }
        }
    }

    LaunchedEffect(Unit) { refresh(showLoading = true) }
    LaunchedEffect(resumeTick) {
        updates.checkOnForeground()
        refreshSyncStatus()
    }
    if (updates.promptVisible) {
        UpdatePromptDialog(updates)
    }

    LaunchedEffect(loading, books, reminderTime, promptDismissed) {
        if (!loading) {
            withContext(Dispatchers.IO) {
                ReadingNotifications.sync(appContext, books)
            }
        }
    }

    LaunchedEffect(loading, openBook, reminderTime, promptDismissed) {
        if (!loading && openBook == null && reminderTime == null && !promptDismissed) {
            showReminderSetup = true
        }
    }

    BackHandler(enabled = openBook != null) {
        openBook = null
        refresh()
    }

    val current = openBook
    if (current != null) {
        val extension = current.filePath.substringAfterLast('.', "").lowercase()
        if (extension == "epub") {
            EpubReaderScreen(book = current, repository = repository, onBack = {
                openBook = null
                refresh()
            })
        } else {
            PdfReaderScreen(book = current, repository = repository, onBack = {
                openBook = null
                refresh()
            })
        }
    } else {
        LibraryScreen(
            books = books,
            sessions = sessions,
            syncStatus = syncStatus,
            dailyGoal = dailyGoal,
            railSegments = railSegments,
            railTheme = railTheme,
            loading = loading,
            importing = importing,
            errorMessage = error,
            repository = repository,
            onImport = { uri: Uri ->
                scope.launch {
                    importing = true
                    runCatching { repository.importBook(uri) }
                        .onFailure { error = it.message ?: t("library.importError") }
                    runCatching { repository.listBooks() }.onSuccess { books = it }
                    importing = false
                }
            },
            onOpen = { book -> openBook = book },
            onSync = { showSyncDialog = true },
            onReminderSettings = {
                reminderError = null
                showReminderSettings = true
            },
            onAppSettings = { showAppSettings = true },
            onRefresh = { refresh() },
            onErrorShown = { error = null },
        )
        if (showReminderSetup) {
            ReminderSetupDialog(
                errorMessage = reminderError,
                onDismiss = { dismissReminderSetup() },
                onActivate = { time -> activateReminder(time) },
            )
        }
        if (showReminderSettings) {
            ReminderSettingsDialog(
                initialTime = reminderTime,
                errorMessage = reminderError,
                onClose = {
                    showReminderSettings = false
                    reminderError = null
                },
                onSave = { time -> activateReminder(time) },
                onDisable = { disableReminder() },
            )
        }
        if (showSyncDialog) {
            SyncDialog(
                initialUrl = syncStore.baseUrl.orEmpty(),
                initialToken = syncStore.token.orEmpty(),
                onDismiss = {
                    showSyncDialog = false
                    reminderTime = reminderStore.reminderTime
                    promptDismissed = reminderStore.promptDismissed
                    dailyGoal = appSettingsStore.dailyGoal
                    railSegments = appSettingsStore.railSegments
                    railTheme = appSettingsStore.railTheme
                    onLanguageChange(appSettingsStore.lang)
                    refresh()
                },
                onPull = { url, token ->
                    syncStore.baseUrl = url.trim()
                    syncStore.token = token.trim()
                    ServerSync(appContext).pull(url, token)
                },
                onPush = { url, token ->
                    syncStore.baseUrl = url.trim()
                    syncStore.token = token.trim()
                    ServerSync(appContext).push(url, token)
                },
                onRunningChange = { running ->
                    if (running) {
                        syncStatus = SyncUiStatus.Syncing
                    } else {
                        refreshSyncStatus()
                    }
                },
            )
        }
        if (showAppSettings) {
            AppSettingsDialog(
                initialThemeMode = themeMode,
                initialLang = t.lang,
                initialWps = appSettingsStore.teleprompterWps,
                initialFontScale = appSettingsStore.teleprompterFontScale,
                initialAuto = appSettingsStore.teleprompterAuto,
                initialSound = appSettingsStore.teleprompterSound,
                initialCardsBySentence = appSettingsStore.teleprompterCardsBySentence,
                initialInstant = appSettingsStore.teleprompterInstant,
                initialGuide = appSettingsStore.teleprompterGuide,
                initialBackground = appSettingsStore.teleprompterBackground,
                initialBackgroundPath = appSettingsStore.teleprompterBackgroundPath,
                initialBackgroundRemote = appSettingsStore.teleprompterBackgroundRemote,
                initialBackgroundFilter = appSettingsStore.teleprompterBackgroundFilter,
                initialDailyGoal = dailyGoal,
                initialReaderFont = appSettingsStore.readerFont,
                initialEpubContinuous = appSettingsStore.epubContinuous,
                initialRailSegments = appSettingsStore.railSegments,
                initialRailTheme = appSettingsStore.railTheme,
                initialRailPosition = appSettingsStore.railPosition,
                initialRailShowLabels = appSettingsStore.railShowLabels,
                initialRailCelebrate = appSettingsStore.railCelebrate,
                initialHeadingStyle = appSettingsStore.teleprompterHeadingStyle,
                initialDescansoMin = appSettingsStore.teleprompterDescansoMin,
                updates = updates,
                onDismiss = { showAppSettings = false },
                onSave = { draft ->
                    appSettingsStore.lang = draft.lang
                    appSettingsStore.teleprompterWps = draft.wps
                    appSettingsStore.teleprompterFontScale = draft.fontScale
                    appSettingsStore.teleprompterAuto = draft.auto
                    appSettingsStore.teleprompterSound = draft.sound
                    appSettingsStore.teleprompterCardsBySentence = draft.cardsBySentence
                    appSettingsStore.teleprompterInstant = draft.instant
                    appSettingsStore.teleprompterGuide = draft.guide
                    appSettingsStore.teleprompterBackground = draft.background
                    appSettingsStore.teleprompterBackgroundPath = draft.backgroundPath
                    appSettingsStore.teleprompterBackgroundRemote = draft.backgroundRemote
                    appSettingsStore.teleprompterBackgroundFilter = draft.backgroundFilter
                    appSettingsStore.dailyGoal = draft.dailyGoal
                    appSettingsStore.readerFont = draft.readerFont
                    appSettingsStore.epubContinuous = draft.epubContinuous
                    appSettingsStore.railSegments = draft.railSegments
                    appSettingsStore.railTheme = draft.railTheme
                    appSettingsStore.railPosition = draft.railPosition
                    appSettingsStore.railShowLabels = draft.railShowLabels
                    appSettingsStore.railCelebrate = draft.railCelebrate
                    appSettingsStore.teleprompterHeadingStyle = draft.headingStyle
                    appSettingsStore.teleprompterDescansoMin = draft.descansoMin
                    railSegments = draft.railSegments
                    railTheme = draft.railTheme
                    dailyGoal = draft.dailyGoal
                    onThemeModeChange(draft.themeMode)
                    onLanguageChange(draft.lang)
                    showAppSettings = false
                },
            )
        }
    }
}
