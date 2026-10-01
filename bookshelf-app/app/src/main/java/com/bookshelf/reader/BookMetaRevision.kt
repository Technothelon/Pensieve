package com.bookshelf.reader

import java.io.File

/**
 * Persistent content-revision bookkeeping for book metadata.
 *
 * The revision identifies imported content for derived-cache validation
 * (see loadWordCache in the reader engine): caches are trusted only for
 * the revision they were computed from. Imports mint a fresh revision;
 * any future in-place replacement path must mint a new one here.
 *
 * Pure JVM (no Android dependencies) so the atomicity contract is
 * unit-testable. Updates share BookMetadata's serialized read/modify/replace
 * operation with cover repair: temp-file + fsync + same-directory rename.
 * the original file is never opened for writing, so any failure —
 * unwritable directory, failed rename, interrupted I/O — leaves it intact.
 * Callers must honor the Boolean: a `false` return means NOTHING was
 * persisted and the minted revision must not be treated as durable.
 */
object BookMetaRevision {
    const val KEY = "revision"
    fun readRevision(metaFile: File): String? {
        return BookMetadata.read(metaFile)?.optString(KEY)?.takeIf { it.isNotBlank() }
    }

    /** Stamps [revision] into a copy of the metadata and atomically replaces
     * the original. Returns true only when the replacement is durable. */
    fun stampRevision(metaFile: File, revision: String): Boolean {
        return BookMetadata.update(metaFile) { it.put(KEY, revision) }
    }

    /** Initializes once from the latest metadata, even if two activities race.
     * A failed write never exposes the newly minted value to cache callers. */
    fun ensureRevision(metaFile: File, create: () -> String = { java.util.UUID.randomUUID().toString() }): String? {
        var revision: String? = null
        val persisted = BookMetadata.update(metaFile) { current ->
            revision = current.optString(KEY).takeIf { it.isNotBlank() }
            if (revision == null) {
                revision = create()
                current.put(KEY, revision)
            }
        }
        return if (persisted) revision else null
    }

    /** Removes a temp file left behind by an interrupted update, if any. */
    fun sweepTemp(metaFile: File) {
        BookMetadata.sweepTemp(metaFile)
    }
}
