package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.security.MessageDigest
import java.util.TimeZone

class DataExportTest {
    @get:Rule val tmp = TemporaryFolder()

    private val opfText = """<?xml version="1.0"?>
        <package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:identifier id="isbn">9780000000001</dc:identifier>
            <dc:identifier id="uid">urn:uuid:12345678-1234-1234-1234-123456789abc</dc:identifier>
            <dc:title>Child of Prophecy</dc:title>
          </metadata>
        </package>"""

    private fun book(id: String, opf: String? = opfText, opfPath: String = "OEBPS/content.opf", progress: String? = null): BookMeta {
        val dir = tmp.newFolder("books", id)
        File(dir, "meta.json").writeText(JSONObject().put("id", id).put("title", "T").put("opf", opfPath).toString())
        if (opf != null) File(dir, opfPath).apply { parentFile!!.mkdirs(); writeText(opf) }
        if (progress != null) File(dir, "progress.json").writeText(progress)
        return BookMeta(id, "Child of Prophecy", "Anne Author", null, dir)
    }

    private fun sha(text: String) = "sha256:" + MessageDigest.getInstance("SHA-256").digest(text.toByteArray())
        .joinToString("") { "%02x".format(it) }

    // evaluateJavascript hands over the script's result JSON-encoded: a quoted string.
    private fun answer(page: JSONObject) = JSONObject.quote(page.toString())

    @Test fun describeReadsTheBooksIdentity() {
        val b = DataExport.describe(book("child-of-prophecy", progress = """{"chapter":3,"chapters":20,"frac":0.5}"""), 1700000000000)
        assertEquals("child-of-prophecy", b.id)
        assertEquals("Child of Prophecy", b.title)
        assertEquals("Anne Author", b.author)
        assertEquals("urn:uuid:12345678-1234-1234-1234-123456789abc", b.identifier)
        assertEquals(sha(opfText), b.fingerprint)
        assertEquals(1700000000000, b.lastOpened)
        assertEquals(3, b.progress!!.getInt("chapter"))
    }

    @Test fun withoutAUniqueIdentifierTheFirstOneIsUsed() {
        val opf = opfText.replace(""" unique-identifier="uid"""", "")
        assertEquals("9780000000001", DataExport.describe(book("a", opf), 0).identifier)
    }

    @Test fun aBookWithoutAReadablePackageIsStillExported() {
        val missing = DataExport.describe(book("a", opf = null, progress = "not json"), 0)
        assertEquals("", missing.identifier)
        assertEquals("", missing.fingerprint)
        assertNull(missing.progress)
        val broken = DataExport.describe(book("b", opf = "<package"), 0)
        assertEquals("", broken.identifier)
        assertEquals(sha("<package"), broken.fingerprint)
    }

    @Test fun aPackagePathOutsideTheBookFolderIsIgnored() {
        File(tmp.root, "books/outside.opf").apply { parentFile!!.mkdirs(); writeText(opfText) }
        val b = DataExport.describe(book("a", opf = null, opfPath = "../outside.opf"), 0)
        assertEquals("", b.fingerprint)
        assertEquals("", b.identifier)
    }

    @Test fun theScriptAsksForTheLibraryBooksAfterPendingRemovals() {
        val script = DataExport.script(listOf("a", "b-2"), """["old"]""")
        assertTrue(script.contains("""AnnotationTools.exportBookData(localStorage,["a","b-2"],["old"])"""))
        assertTrue(script.startsWith("JSON.stringify("))
        assertTrue(DataExport.script(listOf("a"), "not json").contains("""(localStorage,["a"],[])"""))
    }

    @Test fun storageKeepsOnlyRequestedBooksAndStringValues() {
        val page = JSONObject().put("ok", true).put("books", JSONObject()
            .put("a", JSONObject().put("theme", "night").put("highlights", "[]").put("odd", 3))
            .put("stranger", JSONObject().put("theme", "day")))
        val storage = DataExport.storage(answer(page), setOf("a", "b"))!!
        assertEquals(setOf("a", "b"), storage.keys)
        assertEquals(mapOf("highlights" to "[]", "theme" to "night"), storage["a"])
        assertEquals(listOf("highlights", "theme"), storage["a"]!!.keys.toList())
        assertEquals(emptyMap<String, String>(), storage["b"])
    }

    @Test fun aFailedPageGivesNoStorage() {
        assertNull(DataExport.storage(answer(JSONObject().put("ok", false)), setOf("a")))
        assertNull(DataExport.storage("null", setOf("a")))
        assertNull(DataExport.storage(null, setOf("a")))
        assertNull(DataExport.storage("\"not json\"", setOf("a")))
        assertNull(DataExport.storage(answer(JSONObject().put("ok", true)), setOf("a")))
    }

    @Test fun theFileHoldsBooksShelvesAndColours() {
        val a = DataExport.Book("a", "Alpha", "Ann", "urn:uuid:1", "sha256:aa", 1700000000000, JSONObject().put("chapter", 2))
        val b = DataExport.Book("b", "Beta", "", "", "", 0, null)
        val shelves = listOf(Shelf("s1", "Favourites", mutableListOf("b", "gone", "a", "b")), Shelf("s2", "Empty", mutableListOf()))
        val palette = AnnotationPalette.defaults().toString()
        val file = DataExport.build(listOf(a, b), mapOf("a" to mapOf("highlights" to "[]", "theme" to "night")),
            shelves, palette, 1764201600000, "1.0-test")
        assertEquals("pensieve.data", file.getString("format"))
        assertEquals(1, file.getInt("version"))
        assertEquals("2025-11-27T00:00:00Z", file.getString("exported"))
        assertEquals("1.0-test", file.getJSONObject("app").getString("version"))
        assertEquals(JSONObject(palette).toString(), file.getJSONObject("palette").toString())
        val s = file.getJSONArray("shelves")
        assertEquals("Favourites", s.getJSONObject(0).getString("name"))
        assertEquals(JSONArray(listOf("b", "a")).toString(), s.getJSONObject(0).getJSONArray("books").toString())
        assertEquals("Empty", s.getJSONObject(1).getString("name"))
        assertEquals(0, s.getJSONObject(1).getJSONArray("books").length())
        val books = file.getJSONArray("books")
        val first = books.getJSONObject(0)
        assertEquals(listOf("id", "title", "author", "identifier", "fingerprint", "lastOpened", "progress", "storage").sorted(), first.keySet().sorted())
        assertEquals("night", first.getJSONObject("storage").getString("theme"))
        assertEquals(2, first.getJSONObject("progress").getInt("chapter"))
        val second = books.getJSONObject(1)
        assertFalse(second.has("lastOpened"))
        assertFalse(second.has("progress"))
        assertEquals(0, second.getJSONObject("storage").length())
        // App settings are not part of the file.
        assertEquals(setOf("format", "version", "exported", "app", "palette", "shelves", "books"), file.keySet())
    }

    @Test fun summaryCountsHighlightsNotesAndBookmarks() {
        val h = JSONArray().put(JSONObject().put("id", "h1")).put(JSONObject().put("id", "h2").put("note", "why"))
            .put(JSONObject().put("id", "h3").put("note", "  ")).toString()
        val file = DataExport.build(
            listOf(DataExport.Book("a", "A", "", "", "", 0, null), DataExport.Book("b", "B", "", "", "", 0, null)),
            mapOf("a" to mapOf("highlights" to h, "bookmarks" to "[{},{}]"), "b" to mapOf("highlights" to "broken")),
            emptyList(), AnnotationPalette.defaults().toString(), 0, "x")
        val sum = DataExport.summary(file)
        assertEquals(2, sum.books); assertEquals(3, sum.highlights); assertEquals(1, sum.notes); assertEquals(2, sum.bookmarks)
    }

    @Test fun theSuggestedNameUsesTheLocalDate() {
        // 23:30 UTC on 26 November is already 27 November in India.
        val t = 1764199800000
        assertEquals("pensieve-data-2025-11-26.json", DataExport.fileName(t, TimeZone.getTimeZone("UTC")))
        assertEquals("pensieve-data-2025-11-27.json", DataExport.fileName(t, TimeZone.getTimeZone("Asia/Kolkata")))
    }
}
