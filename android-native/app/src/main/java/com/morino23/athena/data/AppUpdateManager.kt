package com.morino23.athena.data

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.morino23.athena.core.AppUpdate
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.net.HttpURLConnection
import java.net.URL

/**
 * Telegram-style self update: ask GitHub for the latest release, stream the
 * signed APK into the cache and hand it to the system installer. The user
 * confirms the install once per update; nothing is installed silently.
 */
class AppUpdateManager(private val context: Context) {
    data class Release(
        val version: String,
        val apkUrl: String,
        val apkName: String,
        val sizeBytes: Long,
        val notes: String,
        val sha256: String? = null,
    )

    fun currentVersion(): String =
        runCatching {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "0.0.0"
        }.getOrDefault("0.0.0")

    fun checkLatest(): Release? {
        return checkViaApi() ?: checkViaReleaseRedirect()
    }

    private fun checkViaApi(): Release? {
        val json = httpGet(AppUpdate.LATEST_URL) ?: return null
        val obj = JSONObject(json)
        val version = obj.optString("tag_name").removePrefix("v")
        if (AppUpdate.parse(version) == null) return null
        val assets = obj.optJSONArray("assets") ?: return null
        for (i in 0 until assets.length()) {
            val a = assets.getJSONObject(i)
            val name = a.optString("name")
            if (AppUpdate.selectApkAsset(listOf(name), version) == null) continue
            val url = a.optString("browser_download_url")
            if (!AppUpdate.isTrustedApkUrl(url)) continue
            return Release(
                version,
                url,
                name,
                a.optLong("size"),
                obj.optString("body"),
                AppUpdate.parseSha256(a.optString("digest").takeIf { it.isNotBlank() }),
            )
        }
        return null
    }

    /**
     * Fallback when the GitHub API is rate-limited or blocked but the web
     * release page is reachable: /releases/latest redirects to the tag, and
     * the APK lives at the conventional download URL for that tag.
     */
    private fun checkViaReleaseRedirect(): Release? {
        val conn = open("https://github.com/${AppUpdate.REPO}/releases/latest", followRedirects = false)
        return try {
            val code = conn.responseCode
            if (code !in 300..399) return null
            val location = conn.getHeaderField("Location") ?: return null
            val tag = location.trimEnd('/').substringAfterLast('/')
            val version = tag.removePrefix("v")
            if (AppUpdate.parse(version) == null) return null
            val name = AppUpdate.apkAssetName(version)
            Release(
                version = version,
                apkUrl = "https://github.com/${AppUpdate.REPO}/releases/download/v$version/$name",
                apkName = name,
                sizeBytes = 0,
                notes = "",
                sha256 = null,
            )
        } catch (e: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }

    fun download(release: Release, onProgress: (Float) -> Unit): File {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        val target = File(dir, release.apkName)
        val tmp = File(dir, release.apkName + ".part")
        val conn = open(release.apkUrl)
        var expectedSize = if (release.sizeBytes > 0) release.sizeBytes else 0L
        var lastPercent = -1
        try {
            if (expectedSize <= 0) expectedSize = conn.contentLengthLong
            conn.inputStream.use { input ->
                FileOutputStream(tmp).use { out ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        if (expectedSize > 0) {
                            val percent = ((done * 100) / expectedSize).toInt().coerceIn(0, 100)
                            if (percent != lastPercent) {
                                lastPercent = percent
                                onProgress(percent / 100f)
                            }
                        }
                    }
                }
            }
        } catch (e: Exception) {
            tmp.delete()
            throw e
        } finally {
            conn.disconnect()
        }
        if (expectedSize <= 0) expectedSize = conn.contentLengthLong
        if (expectedSize > 0 && tmp.length() != expectedSize) {
            tmp.delete()
            throw IllegalStateException("incomplete download")
        }
        if (!tmp.renameTo(target)) {
            tmp.copyTo(target, overwrite = true)
            tmp.delete()
        }
        release.sha256?.let { expected ->
            if (!sha256Of(target).equals(expected, ignoreCase = true)) {
                target.delete()
                throw IllegalStateException("apk checksum mismatch")
            }
        }
        if (!verifyApkSignature(target)) {
            target.delete()
            throw IllegalStateException("apk signature mismatch")
        }
        onProgress(1f)
        return target
    }

    private fun sha256Of(file: File): String =
        MessageDigest.getInstance("SHA-256").let { digest ->
            file.inputStream().use { input ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    digest.update(buf, 0, n)
                }
            }
            digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
        }

    private fun signerDigests(info: android.content.pm.PackageInfo?): Set<String> {
        if (info == null) return emptySet()
        val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signing = info.signingInfo ?: return emptySet()
            if (signing.hasMultipleSigners()) signing.apkContentsSigners else signing.signingCertificateHistory
        } else {
            @Suppress("DEPRECATION")
            info.signatures ?: return emptySet()
        }
        return signatures.map { sig ->
            MessageDigest.getInstance("SHA-256").digest(sig.toByteArray())
                .joinToString("") { "%02x".format(it.toInt() and 0xff) }
        }.toSet()
    }

    private fun verifyApkSignature(apk: File): Boolean {
        val pm = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            @Suppress("DEPRECATION")
            PackageManager.GET_SIGNATURES
        }
        val installed = runCatching { pm.getPackageInfo(context.packageName, flags) }.getOrNull() ?: return false
        val archive = runCatching { pm.getPackageArchiveInfo(apk.absolutePath, flags) }.getOrNull() ?: return false
        if (archive.packageName != context.packageName) return false
        val expected = signerDigests(installed)
        return expected.isNotEmpty() && expected == signerDigests(archive)
    }

    fun canInstall(): Boolean =
        Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()

    fun installIntent(apk: File): Intent {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    fun unknownSourcesIntent(): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    private fun httpGet(url: String): String? {
        val conn = open(url)
        return try {
            if (conn.responseCode != 200) null
            else conn.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }

    private fun open(url: String, followRedirects: Boolean = true): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15000
            readTimeout = 60000
            setRequestProperty("User-Agent", "Athena-Android-Updater")
            setRequestProperty("Accept", "application/vnd.github+json")
            instanceFollowRedirects = followRedirects
        }
}
