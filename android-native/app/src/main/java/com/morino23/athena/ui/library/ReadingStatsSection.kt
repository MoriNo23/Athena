package com.morino23.athena.ui.library

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.morino23.athena.core.LibraryStats
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.core.StreakState
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

@Composable
fun LibraryStatsSection(stats: LibraryStats, dailyGoal: Int, bookCount: Int) {
    val streakHint = when {
        stats.readToday -> "Hoy cuenta — mañana la mantiene"
        stats.streak > 0 -> "¡No la rompas hoy!"
        else -> "Lee hoy para empezar"
    }
    val goalHint = if (stats.pagesToday >= dailyGoal) {
        "¡Meta cumplida!"
    } else {
        "${(dailyGoal - stats.pagesToday).coerceAtLeast(0)} para cumplirla"
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatCard(
                label = "Racha",
                value = "${stats.streak} ${if (stats.streak == 1) "día" else "días"}",
                hint = streakHint,
                modifier = Modifier.weight(1f),
            )
            StatCard(
                label = "Meta diaria",
                value = "${stats.pagesToday}/$dailyGoal pág",
                hint = goalHint,
                modifier = Modifier.weight(1f),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatCard(
                label = "Tiempo hoy",
                value = ReadingStats.formatMinutes(stats.minutesToday),
                hint = "Cada minuto cuenta",
                modifier = Modifier.weight(1f),
            )
            StatCard(
                label = "Libros terminados",
                value = stats.finished.toString(),
                hint = "de $bookCount en tu biblioteca",
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun StatCard(
    label: String,
    value: String,
    hint: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(6.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = label.uppercase(Locale("es", "ES")),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = hint,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun StreakCalendar(state: StreakState, todayMillis: Long = System.currentTimeMillis()) {
    val zone = remember { TimeZone.getDefault() }
    val todayCal = remember(todayMillis, zone) {
        Calendar.getInstance(zone).apply { timeInMillis = todayMillis }
    }
    val year = todayCal.get(Calendar.YEAR)
    val month = todayCal.get(Calendar.MONTH)
    val monthCal = remember(year, month, zone) {
        Calendar.getInstance(zone).apply {
            clear()
            set(year, month, 1)
        }
    }
    val todayStart = remember(todayMillis, zone) {
        Calendar.getInstance(zone).apply {
            timeInMillis = todayMillis
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }
    val daysInMonth = monthCal.getActualMaximum(Calendar.DAY_OF_MONTH)
    val blanks = (monthCal.get(Calendar.DAY_OF_WEEK) + 5) % 7
    val monthName = remember(monthCal.timeInMillis) {
        SimpleDateFormat("MMMM", Locale("es", "ES"))
            .format(monthCal.time)
            .replaceFirstChar { it.uppercase(Locale("es", "ES")) }
    }
    val weekdayLabels = listOf("L", "M", "X", "J", "V", "S", "D")

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = monthName,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = if (state.rescoldos == 1) "1 rescoldo" else "${state.rescoldos} rescoldos",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Text(
            text = "Un rescoldo salva un día sin leer: ganas 1 cada 7 días de racha (máx. 2) y se gasta solo.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(modifier = Modifier.fillMaxWidth()) {
            weekdayLabels.forEach { label ->
                Text(
                    text = label,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        repeat(6) { week ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                repeat(7) { dow ->
                    val day = week * 7 + dow - blanks + 1
                    if (day in 1..daysInMonth) {
                        val dayCal = Calendar.getInstance(zone).apply {
                            clear()
                            set(year, month, day)
                        }
                        val key = ReadingStats.dayKey(dayCal.timeInMillis, zone)
                        val read = state.readDays.contains(key)
                        val frozen = state.frozenDays.contains(key)
                        val isToday = day == todayCal.get(Calendar.DAY_OF_MONTH)
                        val future = dayCal.timeInMillis > todayStart
                        val background = when {
                            frozen -> MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)
                            read && !future -> MaterialTheme.colorScheme.primary
                            else -> Color.Transparent
                        }
                        val foreground = when {
                            frozen -> MaterialTheme.colorScheme.primary
                            read && !future -> MaterialTheme.colorScheme.onPrimary
                            else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(
                                alpha = if (future) 0.45f else 1f,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(34.dp)
                                .background(background)
                                .then(
                                    if (isToday) {
                                        Modifier.border(1.dp, MaterialTheme.colorScheme.primary)
                                    } else {
                                        Modifier
                                    }
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = day.toString(),
                                style = MaterialTheme.typography.labelSmall,
                                color = foreground,
                                fontWeight = if (read) FontWeight.SemiBold else FontWeight.Normal,
                            )
                        }
                    } else {
                        Spacer(Modifier.weight(1f).height(34.dp))
                    }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            LegendItem("Leído", MaterialTheme.colorScheme.primary, filled = true)
            LegendItem("Rescoldo", MaterialTheme.colorScheme.primary.copy(alpha = 0.2f), filled = true)
            LegendItem("Sin leer", Color.Transparent, filled = false)
        }
    }
}

@Composable
private fun LegendItem(label: String, color: Color, filled: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(
            modifier = Modifier
                .background(color)
                .then(
                    if (filled) Modifier else Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant)
                )
                .width(10.dp)
                .height(10.dp)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
