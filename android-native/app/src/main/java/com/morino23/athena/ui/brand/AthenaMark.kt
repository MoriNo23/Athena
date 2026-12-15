package com.morino23.athena.ui.brand

import androidx.compose.foundation.Canvas
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType

/**
 * Athena's book-under-a-pediment mark on Compose Canvas, matching
 * public/brand/athena-icon.svg and the Android adaptive-icon vector.
 * Geometry lives on a 108-unit grid: rounded pediment, bowed pages and a
 * slender terracotta ribbon.
 */
@Composable
fun AthenaMark(
    modifier: Modifier = Modifier,
    color: Color = MaterialTheme.colorScheme.onBackground,
    accent: Color = MaterialTheme.colorScheme.primary,
) {
    Canvas(modifier = modifier) {
        val s = size.minDimension / 108f

        fun x(v: Float) = v * s
        fun y(v: Float) = v * s

        val roof = Path().apply {
            fillType = PathFillType.EvenOdd
            moveTo(x(54f), y(19.5f))
            cubicTo(x(55f), y(19.5f), x(56f), y(20f), x(56.8f), y(20.7f))
            lineTo(x(85.6f), y(43.1f))
            cubicTo(x(88.1f), y(45.1f), x(86.9f), y(46f), x(84.1f), y(46f))
            lineTo(x(23.9f), y(46f))
            cubicTo(x(21.1f), y(46f), x(19.9f), y(45.1f), x(22.4f), y(43.1f))
            lineTo(x(51.2f), y(20.7f))
            cubicTo(x(52f), y(20f), x(53f), y(19.5f), x(54f), y(19.5f))
            close()
            moveTo(x(54f), y(30.4f))
            cubicTo(x(54.8f), y(30.4f), x(55.5f), y(30.7f), x(56.1f), y(31.3f))
            lineTo(x(69.9f), y(41.4f))
            cubicTo(x(71.8f), y(42.7f), x(70.9f), y(44f), x(68.5f), y(44f))
            lineTo(x(39.5f), y(44f))
            cubicTo(x(37.1f), y(44f), x(36.2f), y(42.7f), x(38.1f), y(41.4f))
            lineTo(x(51.9f), y(31.3f))
            cubicTo(x(52.5f), y(30.7f), x(53.2f), y(30.4f), x(54f), y(30.4f))
            close()
        }

        val leftPage = Path().apply {
            moveTo(x(51f), y(56.5f))
            cubicTo(x(44f), y(53.5f), x(33f), y(51f), x(23f), y(50.2f))
            cubicTo(x(21.8f), y(50f), x(21f), y(50.8f), x(21f), y(52f))
            lineTo(x(21f), y(76.8f))
            cubicTo(x(21f), y(78.2f), x(21.8f), y(79f), x(23f), y(78.7f))
            cubicTo(x(33f), y(77.2f), x(43f), y(79.6f), x(51f), y(84f))
            close()
        }

        val rightPage = Path().apply {
            moveTo(x(57f), y(56.5f))
            cubicTo(x(64f), y(53.5f), x(75f), y(51f), x(85f), y(50.2f))
            cubicTo(x(86.2f), y(50f), x(87f), y(50.8f), x(87f), y(52f))
            lineTo(x(87f), y(76.8f))
            cubicTo(x(87f), y(78.2f), x(86.2f), y(79f), x(85f), y(78.7f))
            cubicTo(x(75f), y(77.2f), x(65f), y(79.6f), x(57f), y(84f))
            close()
        }

        val ribbon = Path().apply {
            moveTo(x(51.6f), y(56.5f))
            cubicTo(x(52.9f), y(56.1f), x(55.1f), y(56.1f), x(56.4f), y(56.5f))
            lineTo(x(56.1f), y(88.4f))
            cubicTo(x(55.2f), y(87.4f), x(54.7f), y(86.6f), x(54f), y(85.7f))
            cubicTo(x(53.3f), y(86.6f), x(52.8f), y(87.4f), x(51.9f), y(88.4f))
            close()
        }

        drawPath(roof, color)
        drawPath(leftPage, color)
        drawPath(rightPage, color)
        drawPath(ribbon, accent)
    }
}
