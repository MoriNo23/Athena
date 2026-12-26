package com.morino23.athena.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.morino23.athena.R
import com.morino23.athena.data.AppSettingsStore

val AthenaSerif = FontFamily(
    Font(R.font.literata, FontWeight.Normal, FontStyle.Normal),
    Font(R.font.literata, FontWeight.Medium, FontStyle.Normal),
    Font(R.font.literata, FontWeight.SemiBold, FontStyle.Normal),
    Font(R.font.literata, FontWeight.Bold, FontStyle.Normal),
    Font(R.font.literata, FontWeight.Normal, FontStyle.Italic),
)

val EbGaramond = FontFamily(
    Font(R.font.eb_garamond, FontWeight.Normal),
    Font(R.font.eb_garamond, FontWeight.Medium),
    Font(R.font.eb_garamond, FontWeight.SemiBold),
    Font(R.font.eb_garamond, FontWeight.Bold),
)

val Atkinson = FontFamily(
    Font(R.font.atkinson, FontWeight.Normal),
    Font(R.font.atkinson, FontWeight.Medium),
    Font(R.font.atkinson, FontWeight.SemiBold),
    Font(R.font.atkinson, FontWeight.Bold),
)

fun readerFontFamily(id: String): FontFamily = when (id) {
    "garamond" -> EbGaramond
    "atkinson" -> Atkinson
    else -> AthenaSerif
}

fun railColor(theme: String): Color = when (theme) {
    "amber" -> Color(0xFFC9973D)
    "emerald" -> Color(0xFF3E9068)
    "rose" -> Color(0xFFC25B77)
    "violet" -> Color(0xFF8656B8)
    "cyan" -> Color(0xFF3B9CA8)
    "dynamic" -> Color(0xFFDC5A3A)
    else -> Color(0xFF4D86B8)
}

@Composable
fun rememberReaderFontFamily(): FontFamily {
    val context = LocalContext.current
    val store = remember { AppSettingsStore(context.applicationContext) }
    return remember(store.readerFont) { readerFontFamily(store.readerFont) }
}

data class ReaderColors(
    val background: Color,
    val ink: Color,
    val mutedInk: Color,
    val rule: Color,
)

val LocalReaderColors = staticCompositionLocalOf {
    ReaderColors(
        background = Color(0xFF1D1915),
        ink = Color(0xFFECE6DA),
        mutedInk = Color(0xFF9A8F81),
        rule = Color(0xFF4A4238),
    )
}

private val DarkColors = darkColorScheme(
    primary = Color(0xFFDC5A3A),
    onPrimary = Color(0xFF17130F),
    primaryContainer = Color(0xFF4A2014),
    onPrimaryContainer = Color(0xFFFFDAD0),
    secondary = Color(0xFFD8C9B8),
    onSecondary = Color(0xFF2A2018),
    secondaryContainer = Color(0xFF3A3127),
    onSecondaryContainer = Color(0xFFF2E9DD),
    tertiary = Color(0xFFC7B299),
    onTertiary = Color(0xFF2A2018),
    background = Color(0xFF0F0D0A),
    onBackground = Color(0xFFF3F0E8),
    surface = Color(0xFF17130F),
    onSurface = Color(0xFFF3F0E8),
    surfaceDim = Color(0xFF0F0D0A),
    surfaceBright = Color(0xFF2A241F),
    surfaceContainerLowest = Color(0xFF0B0A08),
    surfaceContainerLow = Color(0xFF15120F),
    surfaceContainer = Color(0xFF1B1713),
    surfaceContainerHigh = Color(0xFF241F1A),
    surfaceContainerHighest = Color(0xFF2E2822),
    inverseSurface = Color(0xFFF3F0E8),
    inverseOnSurface = Color(0xFF2A251E),
    inversePrimary = Color(0xFF9B2B00),
    surfaceVariant = Color(0xFF2A241F),
    onSurfaceVariant = Color(0xFFC9BEB2),
    outline = Color(0xFF5A5047),
    outlineVariant = Color(0xFF3A332C),
    error = Color(0xFFF2B8AB),
    onError = Color(0xFF3B0A04),
)

private val LightColors = lightColorScheme(
    primary = Color(0xFF9B2B00),
    onPrimary = Color(0xFFFFF8F4),
    primaryContainer = Color(0xFFF4D3C6),
    onPrimaryContainer = Color(0xFF3A0F02),
    secondary = Color(0xFF5A5046),
    onSecondary = Color(0xFFFFFAF5),
    secondaryContainer = Color(0xFFE8DDCF),
    onSecondaryContainer = Color(0xFF2A2119),
    tertiary = Color(0xFF6E5B45),
    onTertiary = Color(0xFFFFFAF5),
    background = Color(0xFFF3F0E8),
    onBackground = Color(0xFF17130F),
    surface = Color(0xFFFBF9F4),
    onSurface = Color(0xFF17130F),
    surfaceDim = Color(0xFFE7E1D6),
    surfaceBright = Color(0xFFFBF9F4),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF7F4EE),
    surfaceContainer = Color(0xFFF1ECE3),
    surfaceContainerHigh = Color(0xFFEBE4D9),
    surfaceContainerHighest = Color(0xFFE5DDD1),
    inverseSurface = Color(0xFF2F2A24),
    inverseOnSurface = Color(0xFFF6F1E9),
    inversePrimary = Color(0xFFDC5A3A),
    surfaceVariant = Color(0xFFEAE3D7),
    onSurfaceVariant = Color(0xFF4D443A),
    outline = Color(0xFF8C7D6C),
    outlineVariant = Color(0xFFD2C7B8),
    error = Color(0xFFA13E32),
    onError = Color(0xFFFFFFFF),
)

private val AthenaTypography = Typography().let { base ->
    base.copy(
        displayLarge = base.displayLarge.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        displayMedium = base.displayMedium.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        displaySmall = base.displaySmall.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        headlineLarge = base.headlineLarge.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        headlineMedium = base.headlineMedium.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        headlineSmall = base.headlineSmall.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        titleLarge = base.titleLarge.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
        titleMedium = base.titleMedium.copy(fontFamily = AthenaSerif, fontWeight = FontWeight.SemiBold),
    )
}

@Composable
fun AthenaTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = !darkTheme
            WindowCompat.getInsetsController(window, view).isAppearanceLightNavigationBars = !darkTheme
        }
    }
    val readerColors = if (darkTheme) {
        ReaderColors(
            background = Color(0xFF1D1915),
            ink = Color(0xFFECE6DA),
            mutedInk = Color(0xFF9A8F81),
            rule = Color(0xFF4A4238),
        )
    } else {
        ReaderColors(
            background = Color(0xFFFAF7F0),
            ink = Color(0xFF2A251E),
            mutedInk = Color(0xFF665A4A),
            rule = Color(0xFFD5C9B8),
        )
    }
    CompositionLocalProvider(LocalReaderColors provides readerColors) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkColors else LightColors,
            typography = AthenaTypography,
            content = content,
        )
    }
}

val ReaderBodyStyle = TextStyle(
    fontFamily = AthenaSerif,
    fontWeight = FontWeight.Normal,
    fontSize = 18.sp,
    lineHeight = 29.sp,
)
