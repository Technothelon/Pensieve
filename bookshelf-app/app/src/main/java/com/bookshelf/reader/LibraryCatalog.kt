package com.bookshelf.reader

import org.json.JSONObject
import java.io.File
import java.util.Locale

/** Native library presentation data. Reader checkpoints remain owned by the reader. */
data class LibraryBook(
    val meta: BookMeta,
    val lastOpened: Long,
    val chapter: Int,
    val chapters: Int,
    val chapterTitle: String,
    val chapterFraction: Double,
    val hasCheckpoint: Boolean,
) {
    val started: Boolean get() = hasCheckpoint
    // Chapters differ in length: this is a chapter-based indicator, not a page percentage.
    val chapterProgress: Int get() = if (chapters > 0)
        (((chapter + chapterFraction) / chapters) * 1000).toInt().coerceIn(0, 1000) else 0
    val locationLabel: String get() = when {
        !hasCheckpoint -> "Not started"
        chapterTitle.isNotBlank() -> chapterTitle
        chapters > 0 -> "Section ${chapter + 1} of $chapters"
        else -> "Saved reading position"
    }
}

object LibraryCatalog {
    fun read(meta: BookMeta, recordedOpened: Long): LibraryBook {
        val file = File(meta.dir, "progress.json")
        val progress = try { if (file.isFile) JSONObject(file.readText()) else null } catch (_: Exception) { null }
        val chapters = progress?.optInt("chapters", 0)?.coerceAtLeast(0) ?: 0
        val chapter = (progress?.optInt("chapter", 0) ?: 0).coerceIn(0, (chapters - 1).coerceAtLeast(0))
        val fraction = (progress?.optDouble("frac", 0.0) ?: 0.0).let { if (it.isFinite()) it.coerceIn(0.0, 1.0) else 0.0 }
        return LibraryBook(meta, recordedOpened.takeIf { it > 0 } ?: if (progress != null) file.lastModified() else 0,
            chapter, chapters, progress?.optString("title", "") ?: "", fraction, progress != null)
    }

    fun select(books: List<LibraryBook>, query: String = "", status: String = "all", shelf: Shelf? = null,
               sort: String = "recent"): List<LibraryBook> {
        val q = query.trim().lowercase(Locale.ROOT)
        val selected = books.filter { b ->
            (shelf == null || b.meta.id in shelf.books) &&
                (status != "unread" || !b.started) && (status != "reading" || b.started) &&
                (q.isEmpty() || b.meta.title.lowercase(Locale.ROOT).contains(q) || b.meta.author.lowercase(Locale.ROOT).contains(q))
        }
        val title = compareBy<LibraryBook> { it.meta.title.lowercase(Locale.ROOT) }.thenBy { it.meta.id }
        return selected.sortedWith(when (sort) {
            "title" -> title
            "author" -> compareBy<LibraryBook> { it.meta.author.lowercase(Locale.ROOT) }.then(title)
            else -> compareByDescending<LibraryBook> { it.lastOpened }.then(title)
        })
    }
    fun resume(books: List<LibraryBook>): LibraryBook? = select(books.filter { it.started || it.lastOpened > 0 }).firstOrNull()
    fun shelfCount(books: List<LibraryBook>, shelf: Shelf): Int = books.count { it.meta.id in shelf.books }
}
