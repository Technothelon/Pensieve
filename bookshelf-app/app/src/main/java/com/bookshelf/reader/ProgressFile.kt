package com.bookshelf.reader

import org.json.JSONObject
import java.io.File

/**
 * files/books/<id>/progress.json, the Library's copy of a book's reading progress. The reader
 * writes it from its JavaScript bridge thread and its main thread, and Import data writes it
 * too. Writes go one at a time through a temp file renamed over it, so the file is never seen
 * half-written and two writers never share the temp file.
 */
internal object ProgressFile {
    private val lock = Any()

    /** The reader's writes skip the flush to disk: it writes on page turns, with the page
     * waiting, and keeps its own copy of the place. A lost write is only a stale Library badge. */
    private object Quick : BookMetadata.AtomicFiles {
        override fun writeAndSync(file: File, bytes: ByteArray) = file.writeBytes(bytes)
        override fun replace(staged: File, target: File): Boolean = staged.renameTo(target)
    }

    fun write(file: File, json: String, files: BookMetadata.AtomicFiles = BookMetadata.DiskFiles): Boolean = synchronized(lock) {
        if (file.parentFile?.isDirectory != true) return false
        val staged = File(file.parentFile, file.name + ".tmp")
        try {
            files.writeAndSync(staged, JSONObject(json).toString().toByteArray(Charsets.UTF_8))
            files.replace(staged, file)
        } catch (_: Exception) { false } finally { try { staged.delete() } catch (_: Exception) {} }
    }

    fun writeQuickly(file: File, json: String): Boolean = write(file, json, Quick)
}
