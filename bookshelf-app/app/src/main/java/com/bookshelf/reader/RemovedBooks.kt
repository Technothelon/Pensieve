package com.bookshelf.reader

import android.content.Context
import org.json.JSONArray
import java.io.File

/** Books removed from the library whose reader data still has to be deleted:
 * reading positions, bookmarks, highlights and notes, per-book settings, and
 * the book's own script storage. That data lives in the WebView's storage,
 * which native code can't edit, so the reader and annotation pages take this
 * list when they start, before they read anything, and delete those books'
 * keys (`AnnotationTools.purgeRemovedBooks`).
 *
 * Taking clears the list before the page deletes anything. If the page then
 * fails, old data is left behind, as it was before this list existed; what can
 * never happen is a second purge of an id after a re-imported copy with the
 * same id has started saving its own data. */
class RemovedBooks internal constructor(
    private val file: File,
    private val files: BookMetadata.AtomicFiles = BookMetadata.DiskFiles,
) {
    constructor(context: Context) : this(File(context.filesDir, "removed-books.json"))

    private companion object { val lock = Any() }

    /** Records a book whose files were deleted. Returns false if it couldn't be saved. */
    fun add(id: String): Boolean = synchronized(lock) {
        val ids = read()
        if (id in ids) return@synchronized true
        val staged = File(file.parentFile, file.name + ".tmp")
        try {
            if (staged.exists() && !staged.delete()) return@synchronized false
            files.writeAndSync(staged, JSONArray(ids + id).toString().toByteArray(Charsets.UTF_8))
            files.replace(staged, file)
        } catch (_: Exception) {
            false
        } finally {
            try { staged.delete() } catch (_: Exception) { }
        }
    }

    /** Returns the recorded ids and clears the list. Returns nothing if the
     * list can't be cleared, so the same ids are never handed out twice. */
    fun take(): List<String> = synchronized(lock) {
        val ids = read()
        if (!file.exists()) return@synchronized ids
        if (!file.delete()) return@synchronized emptyList()
        ids
    }

    fun takeJson(): String = JSONArray(take()).toString()

    private fun read(): List<String> = try {
        if (!file.isFile) emptyList()
        else JSONArray(file.readText()).let { arr -> (0 until arr.length()).map { arr.getString(it) } }
    } catch (_: Exception) { emptyList() }
}
