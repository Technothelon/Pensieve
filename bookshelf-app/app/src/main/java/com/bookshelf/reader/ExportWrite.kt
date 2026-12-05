package com.bookshelf.reader

import java.io.IOException
import java.io.OutputStream

/**
 * Writes a backup into the document the user chose in the save dialog, which
 * can be a new empty file or an older backup chosen to be replaced. A failure
 * never costs the older backup when the provider lets us keep it:
 * - the document cannot be opened: nothing was written, so a new empty file
 *   is removed and an older backup stays exactly as it was;
 * - writing fails part-way: the older backup's bytes are written back, and
 *   only if that fails too is the half-written file removed.
 */
internal object ExportWrite {
    /** The chosen document, as the content provider offers it. */
    interface Document {
        /** Its size in bytes, or null when the provider doesn't say. */
        fun size(): Long?
        /** Its current bytes. */
        fun read(): ByteArray
        /** A stream that replaces its contents, or null. */
        fun open(): OutputStream?
        fun delete()
    }

    /** An older backup larger than this isn't held in memory to put back. */
    const val RESTORE_LIMIT = 64L * 1024 * 1024

    fun write(doc: Document, bytes: ByteArray) {
        val size = try { doc.size() } catch (_: Exception) { null }
        val old = if (size != null && size in 1..RESTORE_LIMIT) {
            try { doc.read() } catch (_: Exception) { null }
        } else null
        val out = try { doc.open() } catch (_: Exception) { null }
        if (out == null) {
            if (size == 0L) try { doc.delete() } catch (_: Exception) {}
            throw IOException("No output stream")
        }
        try {
            out.use { it.write(bytes) }
        } catch (e: Exception) {
            val restored = old != null && try {
                doc.open()?.use { it.write(old) } != null
            } catch (_: Exception) { false }
            if (!restored) try { doc.delete() } catch (_: Exception) {}
            throw e
        }
    }
}
