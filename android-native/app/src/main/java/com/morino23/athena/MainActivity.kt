package com.morino23.athena

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.i18n.LocalText
import com.morino23.athena.i18n.NativeText
import com.morino23.athena.ui.AthenaApp
import com.morino23.athena.ui.theme.AthenaTheme

class MainActivity : ComponentActivity() {
    private val resumeTick = mutableIntStateOf(0)

    override fun onResume() {
        super.onResume()
        resumeTick.intValue += 1
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val store = remember { AppSettingsStore(applicationContext) }
            var themeMode by remember { mutableStateOf(store.themeMode) }
            var language by remember { mutableStateOf(store.lang) }
            val darkTheme = when (themeMode) {
                AppSettingsStore.THEME_LIGHT -> false
                AppSettingsStore.THEME_DARK -> true
                else -> isSystemInDarkTheme()
            }
            AthenaTheme(darkTheme = darkTheme) {
                CompositionLocalProvider(LocalText provides NativeText(language)) {
                    AthenaApp(
                        themeMode = themeMode,
                        resumeTick = resumeTick.intValue,
                        onThemeModeChange = { mode ->
                            store.themeMode = mode
                            themeMode = mode
                        },
                        onLanguageChange = { lang ->
                            store.lang = lang
                            language = lang
                        },
                    )
                }
            }
        }
    }
}
