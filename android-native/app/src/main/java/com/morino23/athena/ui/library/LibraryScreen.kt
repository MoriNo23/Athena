package com.morino23.athena.ui.library

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.data.SyncedSession
import com.morino23.athena.core.ReadingStats
import com.morino23.athena.core.StatSession
import com.morino23.athena.ui.brand.AthenaMark
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun LibraryScreen(
    books: List<Book>,
    sessions: List<SyncedSession>,
    dailyGoal: Int,
    loading: Boolean,
    importing: Boolean,
    errorMessage: String?,
    repository: BookRepository,
    onImport: (Uri) -> Unit,
    onOpen: (Book) -> Unit,
    onSync: () -> Unit,
    onReminderSettings: () -> Unit,
    onAppSettings: () -> Unit,
    onRefresh: () -> Unit,
    onErrorShown: () -> Unit,
) {
    var authorLookupBook by remember { mutableStateOf<Book?>(null) }
    val statSessions = remember(sessions) {
        sessions.map { StatSession(it.pagesRead, it.minutes, it.date) }
    }
    val finishedCount = remember(books) {
        books.count { ReadingStats.isBookFinished(it.finishedAt, it.badgeTier) }
    }
    val stats = remember(statSessions, finishedCount) {
        ReadingStats.compute(statSessions, finishedCount, System.currentTimeMillis())
    }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) onImport(uri)
    }
    val snackbarHostState = remember { SnackbarHostState() }
    LaunchedEffect(errorMessage) {
        if (errorMessage != null) {
            snackbarHostState.showSnackbar(errorMessage)
            onErrorShown()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .safeDrawingPadding()
    ) {
        if (loading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "header") {
                    LibraryHeader(
                        count = books.size,
                        onAdd = { launcher.launch(arrayOf("*/*")) },
                        onSync = onSync,
                        onReminderSettings = onReminderSettings,
                        onAppSettings = onAppSettings,
                    )
                }
                if (books.isEmpty()) {
                    item(key = "empty") {
                        EmptyLibrary(onAdd = { launcher.launch(arrayOf("*/*")) })
                    }
                } else {
                    item(key = "stats") {
                        LibraryStatsSection(stats = stats, dailyGoal = dailyGoal, bookCount = books.size)
                    }
                    items(books, key = { it.id }) { book ->
                        BookCard(
                            book = book,
                            repository = repository,
                            onOpen = { onOpen(book) },
                            onFindAuthor = { authorLookupBook = book },
                        )
                    }
                    item(key = "calendar") {
                        StreakCalendar(state = stats.streakState)
                    }
                    item(key = "badges") {
                        BadgeShelf(books = books, repository = repository, onOpen = onOpen)
                    }
                }
            }
        }

        if (importing) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.35f)),
                contentAlignment = Alignment.Center,
            ) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = MaterialTheme.colorScheme.surface,
                    shadowElevation = 8.dp,
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 28.dp, vertical = 24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                        Text("Importando libro…", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }

        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier.align(Alignment.BottomCenter),
        )

        authorLookupBook?.let { book ->
            AuthorLookupDialog(
                book = book,
                repository = repository,
                onDismiss = { authorLookupBook = null },
                onAuthorUpdated = {
                    authorLookupBook = null
                    onRefresh()
                },
            )
        }
    }
}

@Composable
private fun LibraryHeader(
    count: Int,
    onAdd: () -> Unit,
    onSync: () -> Unit,
    onReminderSettings: () -> Unit,
    onAppSettings: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                AthenaMark(modifier = Modifier.size(30.dp))
                Text(
                    text = "ATHENA",
                    style = MaterialTheme.typography.labelSmall.copy(
                        letterSpacing = 3.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            TextButton(onClick = onAdd) {
                Text("+  Agregar", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
            }
        }
        Text(
            text = "Tu biblioteca",
            style = MaterialTheme.typography.headlineLarge,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Text(
            text = if (count == 0) "Lectura local, sin cuentas ni nube" else "$count ${if (count == 1) "libro" else "libros"} en tu estantería",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            TextButton(onClick = onReminderSettings) {
                Text("Aviso", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
            }
            TextButton(onClick = onAppSettings) {
                Text("Ajustes", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
            }
            TextButton(onClick = onSync) {
                Text("Copia de la casa", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun EmptyLibrary(onAdd: () -> Unit) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 16.dp),
        shape = RoundedCornerShape(6.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 24.dp, vertical = 34.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "A",
                style = MaterialTheme.typography.displayMedium,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(
                text = "Tu biblioteca está vacía",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = "Agregá un PDF o EPUB desde tu teléfono y empezá a leer sin conexión.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(4.dp))
            Button(
                onClick = onAdd,
                shape = RoundedCornerShape(4.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
            ) {
                Text("Agregar libro", fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun BookCard(
    book: Book,
    repository: BookRepository,
    onOpen: () -> Unit,
    onFindAuthor: () -> Unit,
) {
    val finished = ReadingStats.isBookFinished(book.finishedAt, book.badgeTier)
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onOpen),
        shape = RoundedCornerShape(6.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        shadowElevation = 1.dp,
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            BookCover(book = book, repository = repository)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = book.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                book.author?.takeIf { it.isNotBlank() }?.let { author ->
                    Text(
                        text = author,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } ?: run {
                    TextButton(
                        onClick = onFindAuthor,
                        contentPadding = PaddingValues(0.dp),
                    ) {
                        Text(
                            text = "Sin autor · buscar",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "Página ${book.currentPage.coerceAtMost(book.totalPages)} de ${book.totalPages}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                ) {
                    val fraction = book.progress.coerceIn(0.02f, 1f)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(fraction)
                            .fillMaxHeight()
                            .background(MaterialTheme.colorScheme.primary)
                    )
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    text = when {
                        finished && book.badgeTier != null -> "Terminado · ${ReadingStats.tierLabel(book.badgeTier)}"
                        finished -> "Terminado · insignia pendiente"
                        book.currentPage > 1 -> "Continuar  ›"
                        else -> "Empezar a leer  ›"
                    },
                    style = MaterialTheme.typography.labelLarge,
                    color = if (finished) {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    } else {
                        MaterialTheme.colorScheme.primary
                    },
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
internal fun BookCover(book: Book, repository: BookRepository) {
    val cover by produceState<ImageBitmap?>(initialValue = null, key1 = book.coverPath) {
        value = withContext(Dispatchers.IO) {
            repository.coverFile(book)
                ?.takeIf { it.exists() }
                ?.let { file -> BitmapFactory.decodeFile(file.absolutePath)?.asImageBitmap() }
        }
    }
    Box(
        modifier = Modifier
            .width(68.dp)
            .aspectRatio(0.68f)
            .clip(RoundedCornerShape(3.dp))
            .background(MaterialTheme.colorScheme.primaryContainer)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(3.dp)),
        contentAlignment = Alignment.Center,
    ) {
        if (cover != null) {
            Image(
                bitmap = cover!!,
                contentDescription = "Portada de ${book.title}",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Text(
                text = book.title.firstOrNull()?.uppercase() ?: "A",
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
            )
        }
    }
}
