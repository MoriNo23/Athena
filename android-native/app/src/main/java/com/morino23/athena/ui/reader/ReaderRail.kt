package com.morino23.athena.ui.reader

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.morino23.athena.ui.theme.LocalReaderColors
import com.morino23.athena.ui.theme.railColor
import com.morino23.athena.i18n.LocalText
import kotlin.math.roundToInt

@Composable
fun ReaderRail(
    progress: Float,
    currentPage: Int,
    totalPages: Int,
    segments: Int,
    theme: String,
    showLabels: Boolean,
    position: String,
    modifier: Modifier = Modifier,
) {
    val colors = LocalReaderColors.current
    val t = LocalText.current
    val safeSegments = segments.coerceIn(4, 24)
    val fraction = progress.coerceIn(0f, 1f)
    val fill = railColor(theme)
    val vertical = position == "left" || position == "right"

    if (vertical) {
        Column(
            modifier = modifier
                .width(6.dp)
                .clearAndSetSemantics {
                    contentDescription = t("reader.railAria", "pct" to (fraction * 100).roundToInt())
                },
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            for (index in 0 until safeSegments) {
                val start = index.toFloat() / safeSegments
                val end = (index + 1).toFloat() / safeSegments
                val segmentFill = ((fraction - start) / (end - start)).coerceIn(0f, 1f)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .clip(RoundedCornerShape(2.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                ) {
                    if (segmentFill > 0f) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .fillMaxHeight(segmentFill)
                                .align(Alignment.BottomCenter)
                                .background(fill)
                        )
                    }
                }
            }
        }
    } else {
        Column(
            modifier = modifier.clearAndSetSemantics {
                contentDescription = t("reader.railAria", "pct" to (fraction * 100).roundToInt())
            },
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (showLabels) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    for (index in 1..safeSegments) {
                        val boundary = if (totalPages <= 0) {
                            0
                        } else {
                            ((index.toFloat() * totalPages) / safeSegments)
                                .roundToInt()
                                .coerceIn(1, totalPages)
                        }
                        val label = if (index == safeSegments) totalPages.toString() else boundary.toString()
                        Text(
                            text = label,
                            modifier = Modifier.weight(1f),
                            textAlign = TextAlign.Center,
                            fontSize = 10.sp,
                            color = if (currentPage >= boundary) fill else colors.mutedInk,
                            fontWeight = if (currentPage >= boundary) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    }
                }
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                for (index in 0 until safeSegments) {
                    val start = index.toFloat() / safeSegments
                    val end = (index + 1).toFloat() / safeSegments
                    val segmentFill = ((fraction - start) / (end - start)).coerceIn(0f, 1f)
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(2.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    ) {
                        if (segmentFill > 0f) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(segmentFill)
                                    .fillMaxHeight()
                                    .background(fill)
                            )
                        }
                    }
                }
            }
        }
    }
}
