package com.bookshelf.reader

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.Base64

class BookRepositoryMetadataTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun book(cover: String?): Pair<BookRepository, File> {
        val books = tmp.newFolder("books")
        val dir = File(books, "book").apply { mkdir() }
        File(dir, "OPS").mkdir()
        File(dir, "cover.png").writeBytes(Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZTxsAAAAASUVORK5CYII="))
        val json = JSONObject("""{"id":"book","title":"Still visible","author":"Author","revision":"content-rev","unknown":{"nested":[1,true,"keep"]}}""")
        if (cover != null) json.put("cover", cover)
        File(dir, "meta.json").writeText(json.toString())
        return BookRepository(books) to dir
    }

    @Test fun aBookImportedUnderARemovedBooksIdHasItsOwnCoverKey() {
        val (repo, dir) = book("cover.png")
        val first = repo.all().single()
        assertEquals("content-rev", first.revision)
        // The book is removed and another one imported under the same id, with its cover at the same path.
        val meta = File(dir, "meta.json")
        meta.writeText(JSONObject(meta.readText()).put("title", "Another book").put("revision", "new-rev").toString())
        val second = repo.all().single()
        assertEquals(first.cover, second.cover)
        assertNotEquals(first.coverKey, second.coverKey)
        // An older import with no revision still has a key, and a book with no cover has none.
        meta.writeText(JSONObject(meta.readText()).apply { remove("revision") }.toString())
        assertEquals(first.cover!!.absolutePath + "#", repo.all().single().coverKey)
        assertNull(first.copy(cover = null).coverKey)
    }

    @Test fun repairPersistsPortableCoverAndPreservesUnrelatedFields() {
        val (repo, dir) = book(null)
        val before = JSONObject(File(dir, "meta.json").readText())
        val result = repo.all().single()
        assertEquals(File(dir, "cover.png").canonicalFile, result.cover)
        assertEquals("Still visible", result.title)
        val after = JSONObject(File(dir, "meta.json").readText())
        assertEquals("cover.png", after.getString("cover"))
        after.remove("cover")
        assertTrue(before.similar(after))
    }

    @Test fun normalizationPersistsPortableCoverAndPreservesRevision() {
        val (repo, dir) = book("OPS/../cover.png")
        val before = JSONObject(File(dir, "meta.json").readText())
        assertEquals(File(dir, "cover.png").canonicalFile, repo.all().single().cover)
        val after = JSONObject(File(dir, "meta.json").readText())
        assertEquals("cover.png", after.getString("cover"))
        before.remove("cover"); after.remove("cover")
        assertTrue(before.similar(after))
    }

    private fun blockedWrite(cover: String?) {
        val (repo, dir) = book(cover)
        val meta = File(dir, "meta.json")
        val original = meta.readBytes()
        // Real staging-file failure, without relying on elevated-user permissions.
        File(dir, "meta.json.tmp").apply { mkdir(); File(this, "blocker").writeText("keep") }
        val result = repo.all().single()
        assertEquals("Still visible", result.title)
        assertEquals(File(dir, "cover.png").canonicalFile, result.cover)
        assertArrayEquals("Failed persistence must leave existing metadata untouched", original, meta.readBytes())
        assertEquals("content-rev", JSONObject(meta.readText()).getString("revision"))
        assertEquals("Still visible", repo.all().single().title)
    }

    @Test fun failedCoverRepairKeepsOriginalMetadataAndBookVisible() = blockedWrite(null)
    @Test fun failedPathNormalizationKeepsOriginalMetadataAndBookVisible() = blockedWrite("OPS/../cover.png")
}
