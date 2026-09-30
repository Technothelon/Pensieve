package com.bookshelf.reader

import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/**
 * Persistent content-revision bookkeeping for book metadata.
 *
 * The revision identifies imported content for derived-cache validation
 * (see loadWordCache in the reader engine): caches are trusted only for
 * the revision they were computed from. Imports mint a fresh revision;
 * any future in-place replacement path must mint a new one here.
 *
 * Pure JVM (no Android dependencies) so the atomicity contract is
 * unit-testable. All writes are temp-file + fsync + same-directory rename:
 * the original file is never opened for writing, so any failure —
 * unwritable directory, failed rename, interrupted I/O — leaves it intact.
 * Callers must honor the Boolean: a `false` return means NOTHING was
 * persisted and the minted revision must not be treated as durable.
 */
object BookMetaRevision {
    const val KEY = "revision"
    private const val TMP_SUFFIX = ".tmp"

    fun readRevision(metaFile: File): String? {
        return try {
            JSONObject(metaFile.readText()).optString(KEY).takeIf { it.isNotBlank() }
        } catch (_: Exception) {
            null
        }
    }

    /** Stamps [revision] into a copy of the metadata and atomically replaces
     * the original. Returns true only when the replacement is durable. */
    fun stampRevision(metaFile: File, revision: String): Boolean {
        return try {
            val current = JSONObject(metaFile.readText())
            current.put(KEY, revision)
            writeAtomically(metaFile, current.toString())
        } catch (_: Exception) {
            false
        }
    }

    /** Replaces [metaFile] with [text] atomically. The original is only ever
     * read, never truncated: bytes go to a sibling temp file (fsynced),
     * then a same-directory rename swaps it into place. */
    fun writeAtomically(metaFile: File, text: String): Boolean {
        val parent = metaFile.parentFile ?: return false
        val tmp = File(parent, metaFile.name + TMP_SUFFIX)
        try {
            try {
                FileOutputStream(tmp).use { out ->
                    out.write(text.toByteArray(Charsets.UTF_8))
                    out.fd.sync()
                }
            } catch (_: Exception) {
                try { tmp.delete() } catch (_: Exception) {}
                return false
            }
            if (!tmp.renameTo(metaFile)) {
                try { tmp.delete() } catch (_: Exception) {}
                return false
            }
            return true
        } catch (_: Exception) {
            try { tmp.delete() } catch (_: Exception) {}
            return false
        }
    }

    /** Removes a temp file left behind by an interrupted update, if any. */
    fun sweepTemp(metaFile: File) {
        try {
            val parent = metaFile.parentFile ?: return
            File(parent, metaFile.name + TMP_SUFFIX).delete()
        } catch (_: Exception) {
        }
    }
}
