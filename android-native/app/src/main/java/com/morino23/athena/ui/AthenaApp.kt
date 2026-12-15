package com.morino23.athena.ui

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.morino23.athena.data.Book
import com.morino23.athena.data.BookRepository
import com.morino23.athena.ui.library.LibraryScreen
import com.morino23.athena.ui.reader.EpubReaderScreen
import com.morino23.athena.ui.reader.PdfReaderScreen
import kotlinx.coroutines.launch

@Composable
fun AthenaApp() {
    val context = LocalContext.current
    val repository = remember { BookRepository(context.applicationContext) }
    val scope = rememberCoroutineScope()
    var books by remember { mutableStateOf<List<Book>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var importing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var openBook by remember { mutableStateOf<Book?>(null) }

    fun refresh(showLoading: Boolean = false) {
        scope.launch {
            if (showLoading) loading = true
            runCatching { repository.listBooks() }
                .onSuccess { books = it }
                .onFailure { error = it.message ?: "No se pudo cargar la biblioteca" }
            loading = false
        }
    }

    LaunchedEffect(Unit) { refresh(showLoading = true) }

    BackHandler(enabled = openBook != null) {
        openBook = null
        refresh()
    }

    val current = openBook
    if (current != null) {
        val extension = current.filePath.substringAfterLast('.', "").lowercase()
        if (extension == "epub") {
            EpubReaderScreen(book = current, repository = repository, onBack = {
                openBook = null
                refresh()
            })
        } else {
            PdfReaderScreen(book = current, repository = repository, onBack = {
                openBook = null
                refresh()
            })
        }
    } else {
        LibraryScreen(
            books = books,
            loading = loading,
            importing = importing,
            errorMessage = error,
            repository = repository,
            onImport = { uri: Uri ->
                scope.launch {
                    importing = true
                    runCatching { repository.importBook(uri) }
                        .onFailure { error = it.message ?: "No se pudo importar el libro" }
                    runCatching { repository.listBooks() }.onSuccess { books = it }
                    importing = false
                }
            },
            onOpen = { book -> openBook = book },
            onErrorShown = { error = null },
        )
    }
}
