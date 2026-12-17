package com.morino23.athena.core

/**
 * Pure update rules: version ordering and release asset selection.
 *
 * The house publishes one signed APK per tag (Athena-v<major.minor.patch>.apk).
 * A debug build carries a "-debug" prerelease suffix, which sorts BELOW the
 * stable release of the same numbers, so laboratory builds are offered the
 * stable APK exactly like Telegram offers its next build.
 */
object AppUpdate {
    const val REPO = "MoriNo23/Athena"
    const val LATEST_URL = "https://api.github.com/repos/$REPO/releases/latest"

    data class Parsed(val numbers: List<Int>, val pre: String)

    fun parse(raw: String): Parsed? {
        val trimmed = raw.trim().removePrefix("v").removePrefix("V")
        val dash = trimmed.indexOf('-')
        val core = if (dash >= 0) trimmed.substring(0, dash) else trimmed
        val pre = if (dash >= 0) trimmed.substring(dash + 1) else ""
        val parts = core.split('.')
        if (parts.size != 3) return null
        val nums = parts.map { it.toIntOrNull() ?: return null }
        if (nums.any { it < 0 }) return null
        return Parsed(nums, pre)
    }

    fun compare(a: String, b: String): Int {
        val pa = parse(a) ?: return 0
        val pb = parse(b) ?: return 0
        for (i in 0..2) {
            val c = pa.numbers[i].compareTo(pb.numbers[i])
            if (c != 0) return c
        }
        return when {
            pa.pre.isEmpty() && pb.pre.isEmpty() -> 0
            pa.pre.isEmpty() -> 1
            pb.pre.isEmpty() -> -1
            else -> pa.pre.compareTo(pb.pre)
        }
    }

    fun isUpdateAvailable(current: String, latest: String): Boolean = compare(current, latest) < 0

    fun apkAssetName(version: String): String = "Athena-v$version.apk"

    fun selectApkAsset(names: List<String>): String? =
        names.firstOrNull { it.matches(Regex("^Athena-v\\d+\\.\\d+\\.\\d+\\.apk$")) }
}
