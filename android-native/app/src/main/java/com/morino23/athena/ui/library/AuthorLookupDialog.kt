package com.morino23.athena.ui.library

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.morino23.athena.data.AuthorLookup
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.i18n.LocalText
import kotlinx.coroutines.launch

@Composable
fun AuthorLookupDialog(
    book: Book,
    repository: BookRepository,
    onDismiss: () -> Unit,
    onAuthorUpdated: () -> Unit,
) {
    val t = LocalText.current
    val scope = rememberCoroutineScope()
    var loading by remember(book.id) { mutableStateOf(true) }
    var suggestions by remember(book.id) { mutableStateOf<List<String>>(emptyList()) }
    var saving by remember(book.id) { mutableStateOf(false) }
    var error by remember(book.id) { mutableStateOf<String?>(null) }

    LaunchedEffect(book.id) {
        loading = true
        val result = runCatching { AuthorLookup().searchAuthors(book.title) }
        suggestions = result.getOrNull().orEmpty()
        error = result.exceptionOrNull()?.message
        loading = false
    }

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(t("author.title"), style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    book.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                when {
                    loading -> Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                        Text(
                            t("author.searching"),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    suggestions.isEmpty() -> Text(
                        t("author.notFound"),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    else -> {
                        Text(
                            t("author.suggestions"),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        suggestions.forEach { author ->
                            TextButton(
                                onClick = {
                                    if (saving) return@TextButton
                                    saving = true
                                    error = null
                                    scope.launch {
                                        val saved = runCatching {
                                            repository.updateAuthor(book.id, author)
                                        }
                                        saving = false
                                        if (saved.isSuccess) {
                                            onAuthorUpdated()
                                            onDismiss()
                                        } else {
                                            error = t("author.saveError")
                                        }
                                    }
                                },
                                enabled = !saving,
                            ) {
                                Text("${author}  ›", color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }
                error?.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {},
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !saving) { Text(t("common.close")) }
        },
    )
}
