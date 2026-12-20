package com.morino23.athena.ui.reader

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.core.StatSession
import com.morino23.athena.data.BookRepository
import com.morino23.athena.data.ReadingCelebrationStore
import com.morino23.athena.data.SyncedSession
import com.morino23.athena.i18n.LocalText
import java.util.TimeZone

data class DailyCelebration(
    val pagesToday: Int,
    val goal: Int,
    val minutesToday: Int,
    val streak: Int,
)

/** Pure check: today's page total reached the configured daily goal. */
fun dailyCelebrationFor(
    sessions: List<SyncedSession>,
    dailyGoal: Int,
    now: Long,
    zone: TimeZone = TimeZone.getDefault(),
): DailyCelebration? {
    if (dailyGoal <= 0) return null
    val stats = ReadingStats.compute(
        sessions = sessions.map { StatSession(it.pagesRead, it.minutes, it.date) },
        finished = 0,
        todayMillis = now,
        zone = zone,
    )
    if (stats.pagesToday < dailyGoal) return null
    return DailyCelebration(
        pagesToday = stats.pagesToday,
        goal = dailyGoal,
        minutesToday = stats.minutesToday,
        streak = stats.streak,
    )
}

/** Shows the once-per-day goal celebration when today's sessions reach the goal. */
suspend fun checkDailyGoalCelebration(
    repository: BookRepository,
    store: ReadingCelebrationStore,
    dailyGoal: Int,
    now: Long = System.currentTimeMillis(),
): DailyCelebration? {
    val day = ReadingStats.dayKey(now)
    if (!store.shouldCelebrate(day)) return null
    val sessions = runCatching { repository.listSessions() }.getOrNull() ?: return null
    val hit = dailyCelebrationFor(sessions, dailyGoal, now) ?: return null
    store.markCelebrated(day)
    return hit
}

/** Duolingo-like goal-complete card shown when the daily reading goal lands. */
@Composable
fun DailyGoalCelebrationDialog(
    celebration: DailyCelebration,
    onDismiss: () -> Unit,
) {
    val t = LocalText.current
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        icon = {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
                modifier = Modifier.size(64.dp),
            ) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Filled.CheckCircle,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(38.dp),
                    )
                }
            }
        },
        title = {
            Text(
                t("celebrate.title"),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
            )
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    t("celebrate.body", "pages" to celebration.pagesToday, "goal" to celebration.goal),
                    style = MaterialTheme.typography.bodyLarge,
                    textAlign = TextAlign.Center,
                )
                Text(
                    t("celebrate.time", "minutes" to celebration.minutesToday),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (celebration.streak > 0) {
                    val days = if (celebration.streak == 1) {
                        t("stats.streakDaysOne")
                    } else {
                        t("stats.streakDaysMany", "n" to celebration.streak)
                    }
                    Text(
                        t("stats.streak") + ": " + days,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onDismiss,
                shape = RoundedCornerShape(4.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
            ) {
                Text(t("celebrate.continue"), fontWeight = FontWeight.SemiBold)
            }
        },
    )
}
