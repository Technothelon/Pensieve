package com.bookshelf.reader

import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/** Existing book metadata updates share one in-process read/modify/replace
 * lock. Each change reads the latest JSON and preserves fields it does not edit.
 * Readers and stale-temp cleanup use the same lock, including path aliases. */
internal object BookMetadata {
    private val lock = Any()

    internal interface AtomicFiles {
        fun writeAndSync(file: File, bytes: ByteArray)
        fun replace(staged: File, target: File): Boolean
    }

    internal object DiskFiles : AtomicFiles {
        override fun writeAndSync(file: File, bytes: ByteArray) {
            FileOutputStream(file).use { out ->
                out.write(bytes)
                out.fd.sync()
            }
        }
        override fun replace(staged: File, target: File): Boolean = staged.renameTo(target)
    }

    private fun stagedFile(target: File) = File(target.parentFile, target.name + ".tmp")
    private fun discardStaged(target: File) {
        try { stagedFile(target).delete() } catch (_: Exception) { }
    }

    fun read(metaFile: File): JSONObject? = synchronized(lock) {
        try {
            val target = metaFile.canonicalFile
            discardStaged(target)
            JSONObject(target.readText())
        } catch (_: Exception) { null }
    }

    fun update(metaFile: File, edit: (JSONObject) -> Unit): Boolean = update(metaFile, DiskFiles, edit)

    // The I/O seam lets tests fail or stop a process at actual replacement stages.
    internal fun update(metaFile: File, files: AtomicFiles, edit: (JSONObject) -> Unit): Boolean = synchronized(lock) {
        var staged: File? = null
        try {
            val target = metaFile.canonicalFile
            if (!target.isFile) return@synchronized false
            val current = JSONObject(target.readText())
            val original = current.toString()
            edit(current)
            val replacement = current.toString()
            if (original == replacement) {
                discardStaged(target)
                return@synchronized true
            }
            if (Thread.currentThread().isInterrupted) return@synchronized false
            staged = stagedFile(target)
            if (staged.exists() && !staged.delete()) return@synchronized false
            files.writeAndSync(staged, replacement.toByteArray(Charsets.UTF_8))
            if (Thread.currentThread().isInterrupted) return@synchronized false
            // Both files share a directory/filesystem. Until rename succeeds,
            // the original is untouched; afterward the complete synced JSON wins.
            files.replace(staged, target)
        } catch (_: Exception) {
            false
        } finally {
            try { staged?.delete() } catch (_: Exception) { }
        }
    }

    fun sweepTemp(metaFile: File) = synchronized(lock) {
        try { discardStaged(metaFile.canonicalFile) } catch (_: Exception) { }
    }
}
