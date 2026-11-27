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
    /** Share of the book's words read, 0 to 1; the reader writes it once it has counted every chapter. */
    val percent: Double? = null,
    /** Minutes left at the reader's measured speed, written with [percent]. */
    val minutesLeft: Int? = null,
) {
    val started: Boolean get() = hasCheckpoint
    // Chapters differ in length: this is a chapter-based indicator, not a page percentage.
    val chapterProgress: Int get() = if (chapters > 0)
        (((chapter + chapterFraction) / chapters) * 1000).toInt().coerceIn(0, 1000) else 0
    /** The bar's fill: by words where the reader has counted them, by chapters until then. */
    val progress: Int get() = percent?.let { (it * 1000).toInt().coerceIn(0, 1000) } ?: chapterProgress
    /** "34%", rounded down so only a finished book reads 100%; null until the words are counted. */
    val percentLabel: String? get() = percent?.takeIf { hasCheckpoint }?.let { if (it >= 0.995) "100%" else "${(it * 100).toInt()}%" }
    /** "2 h 10 min left"; null until the reader has measured it. */
    val timeLeftLabel: String? get() = minutesLeft?.takeIf { hasCheckpoint && !finished }?.let { m ->
        val h = m / 60; val min = m % 60
        when { h == 0 -> "$min min left"; min == 0 -> "$h h left"; else -> "$h h $min min left" }
    }
    /** Read to the end: the last words by count, or the end of the last section before the count exists. */
    val finished: Boolean get() = hasCheckpoint && (percent?.let { it >= 0.995 }
        ?: (chapters > 0 && chapter >= chapters - 1 && chapterFraction >= 0.98))
    /** The chapter alone, for a short caption beside the percentage. */
    val chapterLabel: String get() = when {
        !hasCheckpoint -> "Not started"
        chapterTitle.isNotBlank() -> chapterTitle
        chapters > 0 -> "Section ${chapter + 1}"
        else -> ""
    }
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
        val percent = progress?.optDouble("percent", Double.NaN)?.takeIf { it.isFinite() }?.coerceIn(0.0, 1.0)
        val minutes = progress?.optInt("minutesLeft", -1)?.takeIf { it >= 0 && percent != null }
        return LibraryBook(meta, recordedOpened.takeIf { it > 0 } ?: if (progress != null) file.lastModified() else 0,
            chapter, chapters, progress?.optString("title", "") ?: "", fraction, progress != null, percent, minutes)
    }

    fun select(books: List<LibraryBook>, query: String = "", status: String = "all", shelf: Shelf? = null,
               sort: String = "recent"): List<LibraryBook> {
        val q = query.trim().lowercase(Locale.ROOT)
        val selected = books.filter { b ->
            (shelf == null || b.meta.id in shelf.books) &&
                (status != "unread" || !b.started) && (status != "reading" || b.started) &&
                (status != "current" || (b.started && !b.finished)) && (status != "finished" || b.finished) &&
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
