package com.morino23.athena.ui.reader

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.morino23.athena.ui.theme.LocalReaderColors
import com.morino23.athena.i18n.LocalText

@Composable
fun ReaderTopBar(
    title: String,
    pageLabel: String?,
    onBack: () -> Unit,
    onTeleprompter: (() -> Unit)? = null,
    onOcr: (() -> Unit)? = null,
    ocrLabel: String? = null,
) {
    val t = LocalText.current
    val colors = LocalReaderColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 6.dp, end = 16.dp, top = 6.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(
            onClick = onBack,
            modifier = Modifier.semantics { contentDescription = t("reader.back") },
        ) {
            Text(
                "‹",
                style = MaterialTheme.typography.headlineMedium,
                color = colors.ink,
                modifier = Modifier.clearAndSetSemantics { },
            )
        }
        Spacer(Modifier.width(2.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (pageLabel != null) {
                Text(
                    text = pageLabel,
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.mutedInk,
                )
            }
        }
        if (onOcr != null && ocrLabel != null) {
            TextButton(onClick = onOcr) {
                Text(
                    text = ocrLabel,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        if (onTeleprompter != null) {
            TextButton(onClick = onTeleprompter) {
                Text(
                    text = t("reader.teleprompter"),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
fun ReaderBottomBar(
    page: Int,
    total: Int,
    onPrev: () -> Unit,
    onNext: () -> Unit,
) {
    val t = LocalText.current
    val colors = LocalReaderColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(onClick = onPrev, enabled = page > 1) {
            Text(
                t("reader.previous"),
                color = if (page > 1) colors.ink else colors.mutedInk.copy(alpha = 0.45f),
                fontWeight = FontWeight.Medium,
            )
        }
        Text(
            text = "$page / $total",
            style = MaterialTheme.typography.labelMedium,
            color = colors.mutedInk,
            modifier = Modifier.weight(1f),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        TextButton(onClick = onNext, enabled = page < total) {
            Text(
                t("reader.next"),
                color = if (page < total) colors.ink else colors.mutedInk.copy(alpha = 0.45f),
                fontWeight = FontWeight.Medium,
            )
        }
    }
}
