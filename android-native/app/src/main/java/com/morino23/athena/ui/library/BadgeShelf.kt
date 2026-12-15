package com.morino23.athena.ui.library

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.data.Book

@Composable
fun BadgeShelf(
    books: List<Book>,
    repository: com.morino23.athena.data.BookRepository,
    onOpen: (Book) -> Unit,
) {
    val badges = remember(books) {
        books.filter { it.badgeTier != null }
            .sortedWith(
                compareByDescending<Book> { it.badgeTier ?: 0 }
                    .thenByDescending { it.badgeReadings }
            )
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
        ) {
            Text(
                text = "Insignias",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = if (badges.isEmpty()) {
                    "termina un libro para empezar tu colección"
                } else {
                    "${badges.size} ${if (badges.size == 1) "insignia" else "insignias"}"
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (badges.isEmpty()) {
            Text(
                text = "Cada libro que termines se convierte en una insignia con la portada real del libro. Releerlo la mejora: Bronce → Plata → Oro → Diamante. Solo cuentan libros con título y autor definidos.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                badges.forEach { book ->
                    val tier = book.badgeTier ?: 1
                    Column(
                        modifier = Modifier
                            .width(92.dp)
                            .clickable { onOpen(book) },
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        BookCover(book = book, repository = repository)
                        Text(
                            text = book.title,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = "${ReadingStats.tierLabel(tier)} · ${book.badgeReadings} ${if (book.badgeReadings == 1) "lectura" else "lecturas"}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}
