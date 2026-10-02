package com.bookshelf.reader

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.util.Locale

class LibraryCatalogTest {
    private fun book(id: String, title: String = id, author: String = "Author", progress: String? = null, opened: Long = 0): LibraryBook {
        val dir = Files.createTempDirectory("library-$id").toFile()
        dir.deleteOnExit()
        if (progress != null) File(dir, "progress.json").apply { writeText(progress); deleteOnExit() }
        return LibraryCatalog.read(BookMeta(id, title, author, null, dir), opened)
    }
    @Test fun recentMeansOpenedNotChapterFraction() {
        val older = book("old", progress = """{"chapter":9,"chapters":10,"frac":0.99}""", opened = 10)
        val newer = book("new", progress = """{"chapter":1,"chapters":10,"frac":0.01}""", opened = 20)
        assertEquals(listOf("new", "old"), LibraryCatalog.select(listOf(older, newer)).map { it.meta.id })
        assertEquals("new", LibraryCatalog.resume(listOf(older, newer))?.meta?.id)
    }
    @Test fun existingCheckpointsProvideRecencyUntilFirstRecordedOpen() {
        val existing = book("old", progress = """{"chapter":2,"chapters":20}""")
        val file = File(existing.meta.dir, "progress.json")
        assertTrue(file.setLastModified(1000))
        assertEquals(1000, LibraryCatalog.read(existing.meta, 0).lastOpened)
        assertEquals(12, LibraryCatalog.read(existing.meta, 12).lastOpened)
        assertNull(LibraryCatalog.resume(listOf(book("untouched"))))
    }
    @Test fun indicatorUsesChapterAndFractionNotFractionAsWholeBookPercent() {
        val mid = book("middle", progress = """{"chapter":4,"chapters":10,"frac":0.5,"title":"The fifth chapter"}""")
        assertEquals(450, mid.chapterProgress)
        assertEquals("The fifth chapter", mid.locationLabel)
        assertTrue(mid.started)
    }
    @Test fun clampBadProgressAndRecoverFromMalformedFile() {
        val high = book("high", progress = """{"chapter":400,"chapters":10,"frac":2}""")
        assertEquals(1000, high.chapterProgress)
        val low = book("low", progress = """{"chapter":-3,"chapters":10,"frac":-0.5}""")
        assertEquals(0, low.chapterProgress)
        val malformed = book("broken", progress = "{unfinished")
        assertFalse(malformed.started); assertEquals("Not started", malformed.locationLabel)
        assertEquals(0, malformed.chapterProgress)
        assertEquals(0, book("zero", progress = """{"chapter":3,"chapters":0,"frac":0.8}""").chapterProgress)
    }
    @Test fun shelfStatusAndSearchComposeWithoutLosingUnrelatedBooks() {
        val a = book("a", "Island", "M. Author", """{"chapter":0,"chapters":6,"frac":0}""")
        val b = book("b", "Untouched", "Someone")
        val c = book("c", "Other", "M. Author")
        val list = listOf(a, b, c)
        val shelf = Shelf("user", "Anything I choose", mutableListOf("a", "b", "deleted"))
        assertEquals(listOf("a"), LibraryCatalog.select(list, "author", "reading", shelf).map { it.meta.id })
        assertEquals(listOf("b"), LibraryCatalog.select(list, status = "unread", shelf = shelf).map { it.meta.id })
        assertEquals(2, LibraryCatalog.shelfCount(list, shelf))
        assertEquals(3, LibraryCatalog.select(list).size)
        assertTrue(LibraryCatalog.select(list, "no such title").isEmpty())
    }
    @Test fun zeroFractionCheckpointStillCountsAsOpened() {
        val opened = book("opened", progress = """{"chapter":0,"chapters":20,"frac":0}""")
        val unopened = book("unopened")
        assertEquals(listOf("opened"), LibraryCatalog.select(listOf(opened, unopened), status = "reading").map { it.meta.id })
        assertEquals(listOf("unopened"), LibraryCatalog.select(listOf(opened, unopened), status = "unread").map { it.meta.id })
    }
    @Test fun sortAndSearchAreStableAcrossLocaleAndTies() {
        val original = Locale.getDefault()
        try {
            Locale.setDefault(Locale("tr", "TR"))
            val list = listOf(book("z", "ISLAND", "Zed", opened = 10), book("a", "Island", "Alice", opened = 10))
            assertEquals(listOf("a", "z"), LibraryCatalog.select(list, " island ").map { it.meta.id })
            assertEquals(listOf("a", "z"), LibraryCatalog.select(list, sort = "author").map { it.meta.id })
            assertEquals(listOf("a", "z"), LibraryCatalog.select(list, sort = "title").map { it.meta.id })
        } finally { Locale.setDefault(original) }
    }
}
