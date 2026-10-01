package com.bookshelf.reader

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/** Failure-atomicity contract for book-metadata migration (see 6B follow-up).
 * A simulated replacement failure must leave the original metadata intact
 * and readable — never truncated, never partially rewritten. */
class BookMetaRevisionTest {

    @get:Rule
    val tmp = TemporaryFolder()

    private fun metaDir(): File = tmp.newFolder("book")

    private fun writeMeta(dir: File, text: String): File {
        val f = File(dir, "meta.json")
        f.writeText(text)
        return f
    }

    @Test
    fun stampPersistsRevisionAndPreservesKeys() {
        val meta = writeMeta(metaDir(), """{"id":"b","title":"T","opf":"c.opf"}""")
        assertTrue(BookMetaRevision.stampRevision(meta, "rev-1"))
        val json = org.json.JSONObject(meta.readText())
        assertEquals("rev-1", json.getString("revision"))
        assertEquals("T", json.getString("title"))
        assertEquals("b", json.getString("id"))
        assertEquals("rev-1", BookMetaRevision.readRevision(meta))
    }

    @Test
    fun readRevisionNullWhenAbsent() {
        val meta = writeMeta(metaDir(), """{"id":"b"}""")
        assertNull(BookMetaRevision.readRevision(meta))
        assertNull(BookMetaRevision.readRevision(File(meta.parentFile, "missing.json")))
    }

    @Test
    fun failedReplacementPreservesOriginal() {
        // Simulate an unwritable destination: replacement cannot proceed.
        val dir = metaDir()
        val original = """{"id":"b","title":"T","opf":"c.opf"}"""
        val meta = writeMeta(dir, original)
        assertTrue(dir.setWritable(false))
        try {
            assertFalse(BookMetaRevision.stampRevision(meta, "rev-never"))
            // Original bytes identical, still parses, no revision smuggled in.
            assertEquals(original, meta.readText())
            val json = org.json.JSONObject(meta.readText())
            assertEquals("T", json.getString("title"))
            assertFalse(json.has("revision"))
            assertNull(BookMetaRevision.readRevision(meta))
            // No temp litter left behind.
            assertFalse(File(dir, "meta.json.tmp").exists())
        } finally {
            dir.setWritable(true)
        }
    }

    @Test
    fun metaPathIsDirectoryLeavesItAlone() {
        val dir = metaDir()
        val asDir = File(dir, "meta.json")
        assertTrue(asDir.mkdir())
        assertFalse(BookMetaRevision.stampRevision(asDir, "rev-x"))
        assertNull(BookMetaRevision.readRevision(asDir))
        assertTrue("directory untouched", asDir.isDirectory)
    }

    @Test
    fun sweepTempRemovesStaleTmpOnly() {
        val dir = metaDir()
        val meta = writeMeta(dir, """{"id":"b"}""")
        val stale = File(dir, "meta.json.tmp")
        stale.writeText("""{"half-written":true""")
        BookMetaRevision.sweepTemp(meta)
        assertFalse(stale.exists())
        assertEquals("""{"id":"b"}""", meta.readText())
    }

    @Test
    fun restampReplacesRevisionKeepsKeys() {
        val meta = writeMeta(metaDir(), """{"id":"b","title":"T"}""")
        assertTrue(BookMetaRevision.stampRevision(meta, "rev-1"))
        assertTrue(BookMetaRevision.stampRevision(meta, "rev-2"))
        val json = org.json.JSONObject(meta.readText())
        assertEquals("rev-2", json.getString("revision"))
        assertEquals("T", json.getString("title"))
    }

    @Test fun initializationCreatesOnceAndPreservesCoverAndUnknownFields() {
        val meta = writeMeta(metaDir(), """{"id":"b","cover":"cover.png","unknown":[1,2]}""")
        assertEquals("rev-once", BookMetaRevision.ensureRevision(meta) { "rev-once" })
        assertEquals("rev-once", BookMetaRevision.ensureRevision(meta) { error("must not mint again") })
        val json = org.json.JSONObject(meta.readText())
        assertEquals("cover.png", json.getString("cover"))
        assertEquals("[1,2]", json.getJSONArray("unknown").toString())
    }

    @Test fun failedInitializationDoesNotExposeAnUnpersistedRevision() {
        val dir = metaDir(); val meta = writeMeta(dir, """{"id":"b","cover":"cover.png"}""")
        val original = meta.readBytes()
        File(dir, "meta.json.tmp").apply { mkdir(); File(this, "blocker").writeText("keep") }
        assertNull(BookMetaRevision.ensureRevision(meta) { "not-persisted" })
        assertArrayEquals(original, meta.readBytes())
        assertNull(BookMetaRevision.readRevision(meta))
    }

    @Test fun existingRevisionCanBeAdoptedWithoutWriting() {
        val meta = writeMeta(metaDir(), """{"id":"b","revision":"existing"}""")
        val original = meta.readBytes()
        assertEquals("existing", BookMetaRevision.ensureRevision(meta) { error("must not mint") })
        assertArrayEquals(original, meta.readBytes())
    }
}
