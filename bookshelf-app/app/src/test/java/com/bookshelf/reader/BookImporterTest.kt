package com.bookshelf.reader

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class BookImporterTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun unpacked(dir: File, title: String) = dir.apply {
        mkdirs()
        File(this, "meta.json").writeText("""{"title":"$title"}""")
        File(this, "OEBPS").mkdir(); File(this, "OEBPS/c1.xhtml").writeText("<p>$title</p>")
    }

    private fun epub(file: File, title: String, text: String) = file.apply {
        ZipOutputStream(outputStream()).use { zip ->
            fun put(name: String, body: String) { zip.putNextEntry(ZipEntry(name)); zip.write(body.toByteArray()); zip.closeEntry() }
            put("mimetype", "application/epub+zip")
            put("META-INF/container.xml", """<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>""")
            put("OEBPS/content.opf", """<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>$title</dc:title></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>""")
            put("OEBPS/c1.xhtml", """<html xmlns="http://www.w3.org/1999/xhtml"><body><p>$text</p></body></html>""")
        }
    }

    @Test fun aBookMovesIntoItsFolder() {
        val books = tmp.newFolder("books")
        val temp = unpacked(File(tmp.root, "epub-1"), "New")
        BookImporter.place(temp, File(books, "new"))
        assertEquals("""{"title":"New"}""", File(books, "new/meta.json").readText())
        assertFalse(temp.exists())
    }

    @Test fun aFolderThatAppearedMeanwhileIsLeftAlone() {
        val books = tmp.newFolder("books")
        // Something made the folder between picking the id and moving in.
        val other = unpacked(File(books, "same"), "Other book")
        val otherFiles = other.walkTopDown().filter { it.isFile }.associate { it.relativeTo(other).path to it.readText() }
        val temp = unpacked(File(tmp.root, "epub-2"), "This book")
        try { BookImporter.place(temp, File(books, "same")); fail("moved into another book's folder") } catch (_: IOException) {}
        assertEquals(otherFiles, other.walkTopDown().filter { it.isFile }.associate { it.relativeTo(other).path to it.readText() })
        assertTrue("the unpacked book is still there to clean up", File(temp, "meta.json").isFile)
    }

    /** Two screens can import at once; books with one title must each keep their own folder. */
    @Test fun importsOfOneTitleAtTheSameTimeEachKeepTheirBook() {
        repeat(5) { round ->
            val books = File(tmp.root, "books-$round"); val cache = File(tmp.root, "cache-$round").apply { mkdirs() }
            val copies = (1..8).map { epub(File(tmp.root, "r$round-copy$it.epub"), "Same Title", "Copy $it of round $round") }
            val start = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(copies.size)
            val results = copies.map { f -> pool.submit<String?> { start.await(); BookImporter.import(books, cache, f) } }
            start.countDown()
            val ids = results.map { try { it.get(30, TimeUnit.SECONDS) } catch (e: Exception) { "failed: ${e.cause ?: e}" } }
            pool.shutdown()
            assertEquals("round $round: every import has its own id: $ids", copies.size, ids.toSet().size)
            assertTrue("round $round: no import failed: $ids", ids.none { it == null || it.startsWith("failed") })
            val folders = books.listFiles()!!.filter { it.isDirectory }
            assertEquals("round $round: a folder per import", ids.toSet(), folders.map { it.name }.toSet())
            val texts = folders.map { dir ->
                assertEquals("round $round: ${dir.name} names itself", dir.name, JSONObject(File(dir, "meta.json").readText()).getString("id"))
                Regex("Copy \\d+ of round \\d+").find(File(dir, "OEBPS/c1.xhtml").readText())!!.value
            }
            assertEquals("round $round: each copy is in exactly one folder", (1..8).map { "Copy $it of round $round" }.toSet(), texts.toSet())
            assertTrue("round $round: nothing left in the cache", cache.listFiles()!!.isEmpty())
        }
    }
}
