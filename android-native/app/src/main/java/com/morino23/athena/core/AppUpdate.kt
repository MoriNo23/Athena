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

    /** Cuando llega la versión del tag, el asset tiene que ser exactamente el de
        esa versión (un release con assets de otra versión no debe colarse). */
    fun selectApkAsset(names: List<String>, version: String? = null): String? {
        if (version != null) {
            val expected = apkAssetName(version)
            return if (names.any { it == expected }) expected else null
        }
        return names.firstOrNull { it.matches(Regex("^Athena-v\\d+\\.\\d+\\.\\d+\\.apk$")) }
    }

    /** El APK solo se descarga desde hosts HTTPS de GitHub. */
    fun isTrustedApkUrl(raw: String): Boolean = runCatching {
        val uri = java.net.URI(raw)
        uri.scheme.equals("https", ignoreCase = true) &&
            setOf("github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com")
                .any { it.equals(uri.host, ignoreCase = true) }
    }.getOrDefault(false)

    /** Digest `sha256:<hex>` de la API de GitHub, si viene bien formado. */
    fun parseSha256(digest: String?): String? {
        val value = digest?.trim()?.removePrefix("sha256:")?.lowercase() ?: return null
        return value.takeIf { it.matches(Regex("[0-9a-f]{64}")) }
    }
}
