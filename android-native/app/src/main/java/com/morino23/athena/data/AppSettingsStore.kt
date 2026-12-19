package com.morino23.athena.data

import android.content.Context
import com.morino23.athena.i18n.NativeStrings

/** Native-owned appearance/teleprompter preferences, synced when present. */
class AppSettingsStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences("athena_settings", Context.MODE_PRIVATE)

    var themeMode: String
        get() = prefs.getString(KEY_THEME, THEME_SYSTEM) ?: THEME_SYSTEM
        set(value) {
            val safe = when (value) {
                THEME_LIGHT, THEME_DARK -> value
                else -> THEME_SYSTEM
            }
            prefs.edit().putString(KEY_THEME, safe).apply()
        }

    var lang: String
        get() = NativeStrings.normalizeLang(prefs.getString(KEY_LANG, "es"))
        set(value) {
            prefs.edit().putString(KEY_LANG, NativeStrings.normalizeLang(value)).apply()
        }

    var readerFont: String
        get() = prefs.getString(KEY_READER_FONT, "literata").let {
            when (it) {
                "garamond", "atkinson" -> it
                else -> "literata"
            }
        }
        set(value) {
            val safe = when (value) {
                "garamond", "atkinson" -> value
                else -> "literata"
            }
            prefs.edit().putString(KEY_READER_FONT, safe).apply()
        }

    var epubContinuous: Boolean
        get() = prefs.getBoolean(KEY_EPUB_CONTINUOUS, false)
        set(value) {
            prefs.edit().putBoolean(KEY_EPUB_CONTINUOUS, value).apply()
        }

    var railSegments: Int
        get() = prefs.getInt(KEY_RAIL_SEGMENTS, 10).coerceIn(4, 24)
        set(value) {
            prefs.edit().putInt(KEY_RAIL_SEGMENTS, value.coerceIn(4, 24)).apply()
        }

    var railTheme: String
        get() = prefs.getString(KEY_RAIL_THEME, "egeo").orEmpty().let { theme ->
            if (theme in RAIL_THEMES) theme else "egeo"
        }
        set(value) {
            prefs.edit().putString(KEY_RAIL_THEME, if (value in RAIL_THEMES) value else "egeo").apply()
        }

    var railPosition: String
        get() = prefs.getString(KEY_RAIL_POSITION, "left").orEmpty().let { position ->
            if (position in RAIL_POSITIONS) position else "left"
        }
        set(value) {
            prefs.edit().putString(KEY_RAIL_POSITION, if (value in RAIL_POSITIONS) value else "left").apply()
        }

    var railShowLabels: Boolean
        get() = prefs.getBoolean(KEY_RAIL_LABELS, true)
        set(value) {
            prefs.edit().putBoolean(KEY_RAIL_LABELS, value).apply()
        }

    var railCelebrate: Boolean
        get() = prefs.getBoolean(KEY_RAIL_CELEBRATE, true)
        set(value) {
            prefs.edit().putBoolean(KEY_RAIL_CELEBRATE, value).apply()
        }

    var updateDismissedVersion: String
        get() = prefs.getString(KEY_UPDATE_DISMISSED, "").orEmpty()
        set(value) {
            prefs.edit().putString(KEY_UPDATE_DISMISSED, value).apply()
        }


    var teleprompterWps: Float
        get() = prefs.getFloat(KEY_WPS, DEFAULT_WPS)
        set(value) {
            prefs.edit().putFloat(KEY_WPS, value.coerceIn(MIN_WPS, MAX_WPS)).apply()
        }

    var teleprompterFontScale: Float
        get() = prefs.getFloat(KEY_FONT_SCALE, DEFAULT_FONT_SCALE)
        set(value) {
            prefs.edit().putFloat(KEY_FONT_SCALE, value.coerceIn(MIN_FONT_SCALE, MAX_FONT_SCALE)).apply()
        }

    var dailyGoal: Int
        get() = prefs.getInt(KEY_DAILY_GOAL, DEFAULT_DAILY_GOAL).coerceIn(1, 500)
        set(value) {
            prefs.edit().putInt(KEY_DAILY_GOAL, value.coerceIn(1, 500)).apply()
        }

    /** Opt-in usage telemetry; off by default. */
    var telemetryEnabled: Boolean
        get() = prefs.getBoolean(KEY_TELEMETRY, false)
        set(value) {
            prefs.edit().putBoolean(KEY_TELEMETRY, value).apply()
        }

    var teleprompterAuto: Boolean
        get() = prefs.getBoolean(KEY_AUTO, false)
        set(value) {
            prefs.edit().putBoolean(KEY_AUTO, value).apply()
        }

    var teleprompterSound: Boolean
        get() = prefs.getBoolean(KEY_SOUND, true)
        set(value) {
            prefs.edit().putBoolean(KEY_SOUND, value).apply()
        }

    var teleprompterCardsBySentence: Boolean
        get() = prefs.getBoolean(KEY_CARDS, true)
        set(value) {
            prefs.edit().putBoolean(KEY_CARDS, value).apply()
        }

    var teleprompterInstant: Boolean
        get() = prefs.getBoolean(KEY_INSTANT, false)
        set(value) {
            prefs.edit().putBoolean(KEY_INSTANT, value).apply()
        }

    var teleprompterHeadingStyle: String
        get() = prefs.getString(KEY_HEADING_STYLE, "coreografiados").orEmpty().let {
            if (it == "texto") "texto" else "coreografiados"
        }
        set(value) {
            prefs.edit().putString(KEY_HEADING_STYLE, if (value == "texto") "texto" else "coreografiados").apply()
        }

    var teleprompterDescansoMin: Int
        get() = prefs.getInt(KEY_DESCANSO_MIN, 0).coerceIn(0, 120)
        set(value) {
            prefs.edit().putInt(KEY_DESCANSO_MIN, value.coerceIn(0, 120)).apply()
        }

    var teleprompterGuide: String
        get() = prefs.getString(KEY_GUIDE, "foco").let { if (it == "barrido") "barrido" else "foco" }
        set(value) {
            prefs.edit().putString(KEY_GUIDE, if (value == "barrido") "barrido" else "foco").apply()
        }

    var teleprompterBackground: String
        get() = prefs.getString(KEY_BACKGROUND, "tema").let {
            when (it) {
                "portada", "imagen" -> it
                else -> "tema"
            }
        }
        set(value) {
            val safe = when (value) {
                "portada", "imagen" -> value
                else -> "tema"
            }
            prefs.edit().putString(KEY_BACKGROUND, safe).apply()
        }

    var teleprompterBackgroundPath: String
        get() = prefs.getString(KEY_BACKGROUND_PATH, "").orEmpty()
        set(value) {
            prefs.edit().putString(KEY_BACKGROUND_PATH, value).apply()
        }

    var teleprompterBackgroundRemote: String
        get() = prefs.getString(KEY_BACKGROUND_REMOTE, "").orEmpty()
        set(value) {
            prefs.edit().putString(KEY_BACKGROUND_REMOTE, value).apply()
        }

    var teleprompterBackgroundFilter: Int
        get() = prefs.getInt(KEY_BACKGROUND_FILTER, 55).coerceIn(0, 100)
        set(value) {
            prefs.edit().putInt(KEY_BACKGROUND_FILTER, value.coerceIn(0, 100)).apply()
        }

    companion object {
        const val THEME_SYSTEM = "system"
        const val THEME_LIGHT = "light"
        const val THEME_DARK = "dark"

        const val DEFAULT_WPS = 2.5f
        const val MIN_WPS = 0.8f
        const val MAX_WPS = 4f
        const val DEFAULT_FONT_SCALE = 1f
        const val MIN_FONT_SCALE = 0.8f
        const val MAX_FONT_SCALE = 1.6f
        const val DEFAULT_DAILY_GOAL = 20
        val RAIL_THEMES = setOf("egeo", "dynamic", "amber", "emerald", "rose", "violet", "cyan")
        val RAIL_POSITIONS = setOf("top", "bottom", "left", "right")
        val DESCANSO_OPTIONS = listOf(0, 15, 20, 30, 45)

        private const val KEY_THEME = "theme"
        private const val KEY_LANG = "language"
        private const val KEY_READER_FONT = "reader_font"
        private const val KEY_EPUB_CONTINUOUS = "epub_continuous"
        private const val KEY_RAIL_SEGMENTS = "rail_segments"
        private const val KEY_RAIL_THEME = "rail_theme"
        private const val KEY_RAIL_POSITION = "rail_position"
        private const val KEY_RAIL_LABELS = "rail_labels"
        private const val KEY_RAIL_CELEBRATE = "rail_celebrate"
        private const val KEY_UPDATE_DISMISSED = "update_dismissed_version"
        private const val KEY_WPS = "teleprompter_wps"
        private const val KEY_FONT_SCALE = "teleprompter_font_scale"
        private const val KEY_DAILY_GOAL = "daily_goal"
        private const val KEY_AUTO = "teleprompter_auto"
        private const val KEY_SOUND = "teleprompter_sound"
        private const val KEY_CARDS = "teleprompter_cards"
        private const val KEY_INSTANT = "teleprompter_instant"
        private const val KEY_HEADING_STYLE = "teleprompter_heading_style"
        private const val KEY_DESCANSO_MIN = "teleprompter_descanso_min"
        private const val KEY_GUIDE = "teleprompter_guide"
        private const val KEY_BACKGROUND = "teleprompter_background"
        private const val KEY_BACKGROUND_PATH = "teleprompter_background_path"
        private const val KEY_BACKGROUND_REMOTE = "teleprompter_background_remote"
        private const val KEY_BACKGROUND_FILTER = "teleprompter_background_filter"
        private const val KEY_TELEMETRY = "telemetry_enabled"
    }
}
