package com.morino23.athena

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.morino23.athena.data.AppSettingsStore
import com.morino23.athena.ui.AthenaApp
import com.morino23.athena.ui.theme.AthenaTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val store = remember { AppSettingsStore(applicationContext) }
            var themeMode by remember { mutableStateOf(store.themeMode) }
            val darkTheme = when (themeMode) {
                AppSettingsStore.THEME_LIGHT -> false
                AppSettingsStore.THEME_DARK -> true
                else -> isSystemInDarkTheme()
            }
            AthenaTheme(darkTheme = darkTheme) {
                AthenaApp(
                    themeMode = themeMode,
                    onThemeModeChange = { mode ->
                        store.themeMode = mode
                        themeMode = mode
                    },
                )
            }
        }
    }
}
