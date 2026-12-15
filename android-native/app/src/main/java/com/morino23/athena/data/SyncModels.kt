package com.morino23.athena.data

data class SyncedSession(
    val pagesRead: Int,
    val minutes: Int,
    val date: Long,
)

data class SyncedBadge(
    val id: String?,
    val tier: Int,
    val readings: Int,
    val earnedAt: Long?,
    val updatedAt: Long?,
)

data class SyncedBook(
    val id: String,
    val title: String,
    val author: String?,
    val fileName: String,
    val filePath: String,
    val coverPath: String?,
    val totalPages: Int,
    val currentPage: Int,
    val milestones: Int?,
    val dailyGoal: Int?,
    val extras: String?,
    val finishedAt: Long?,
    val readCount: Int,
    val createdAt: Long,
    val lastReadAt: Long?,
    val origin: String,
    val fileHash: String?,
    val fileBytes: Long?,
    val fileMtime: Double?,
    val fileMissingAt: Long?,
    val sessions: List<SyncedSession>,
    val badge: SyncedBadge?,
)

data class SyncedVocab(
    val id: String,
    val word: String,
    val lang: String,
    val short: String,
    val bookId: String?,
    val bookTitle: String,
    val page: Int,
    val createdAt: Long,
)
