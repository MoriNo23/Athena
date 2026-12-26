package com.morino23.athena.ui.update

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.morino23.athena.core.AppUpdate
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.data.AppUpdateManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * State holder for the self-update flow, shared by the settings card and the
 * launch prompt so a download started in one place is visible in the other.
 */
class UpdateController(
    private val context: Context,
    private val settings: AppSettingsStore,
    private val scope: CoroutineScope,
) {
    val manager = AppUpdateManager(context)
    var checking by mutableStateOf(false)
    var downloading by mutableStateOf(false)
    var available by mutableStateOf<AppUpdateManager.Release?>(null)
    var progress by mutableStateOf(0f)
    var readyFile by mutableStateOf<File?>(null)
    var error by mutableStateOf<String?>(null)
    var promptVisible by mutableStateOf(false)
    private var lastForegroundCheckAt = 0L

    val currentVersion: String get() = manager.currentVersion()

    fun check(manual: Boolean) {
        if (checking || downloading) return
        checking = true
        error = null
        scope.launch {
            val release = withContext(Dispatchers.IO) {
                runCatching { manager.checkLatest() }.getOrNull()
            }
            checking = false
            if (release == null) {
                if (manual) error = "network"
                return@launch
            }
            if (AppUpdate.isUpdateAvailable(currentVersion, release.version)) {
                if (available?.version != release.version) {
                    readyFile?.let { old -> runCatching { old.delete() } }
                    readyFile = null
                }
                available = release
                if (!manual && settings.updateDismissedVersion != release.version) {
                    promptVisible = true
                }
            } else {
                available = null
                if (manual) error = "none"
            }
        }
    }

    /**
     * Check every time the app opens or returns to the foreground. The only
     * guard is a tiny in-memory debounce for duplicate lifecycle callbacks:
     * closing and reopening the app creates a new controller, so it always
     * checks again right away.
     */
    fun checkOnForeground() {
        if (checking || downloading || promptVisible) return
        val now = System.currentTimeMillis()
        if (now - lastForegroundCheckAt < 3_000L) return
        lastForegroundCheckAt = now
        check(manual = false)
    }

    fun downloadAndInstall() {
        val release = available ?: return
        if (downloading) return
        downloading = true
        error = null
        progress = 0f
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    manager.download(release) { p ->
                        scope.launch { progress = p }
                    }
                }
            }
            downloading = false
            result.onSuccess { file ->
                readyFile = file
                promptVisible = false
                install()
                if (error == "install") promptVisible = true
            }.onFailure {
                error = "download"
            }
        }
    }

    fun install() {
        val file = readyFile ?: return
        if (!manager.canInstall()) {
            error = "sources"
            promptVisible = true
            runCatching { context.startActivity(manager.unknownSourcesIntent()) }
            return
        }
        val launched = runCatching { context.startActivity(manager.installIntent(file)) }.isSuccess
        if (launched) {
            promptVisible = false
        } else {
            error = "install"
        }
    }

    fun dismissPrompt() {
        promptVisible = false
        available?.let { settings.updateDismissedVersion = it.version }
    }
}
