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
    @Test fun percentAndTimeLeftComeFromTheReaderOnceItHasCountedTheWords() {
        val counted = book("counted", progress = """{"chapter":0,"chapters":20,"frac":0.5,"title":"Mount Arngor","percent":0.347,"minutesLeft":130}""")
        assertEquals("34%", counted.percentLabel)
        assertEquals("2 h 10 min left", counted.timeLeftLabel)
        assertEquals(347, counted.progress)
        assertEquals(25, counted.chapterProgress)
        assertEquals("Mount Arngor", counted.chapterLabel)
        // Before the reader has counted every chapter it writes neither, and the bar stays chapter-based.
        val uncounted = book("uncounted", progress = """{"chapter":4,"chapters":10,"frac":0.5}""")
        assertNull(uncounted.percentLabel); assertNull(uncounted.timeLeftLabel)
        assertEquals(450, uncounted.progress)
        assertEquals("Section 5", uncounted.chapterLabel)
        assertEquals("Not started", book("new").chapterLabel)
    }
    @Test fun timeLeftReadsNaturally() {
        fun left(minutes: Int) = book("m$minutes", progress = """{"chapter":0,"chapters":2,"percent":0.5,"minutesLeft":$minutes}""").timeLeftLabel
        assertEquals("45 min left", left(45))
        assertEquals("1 h left", left(60))
        assertEquals("1 h 1 min left", left(61))
        // Minutes without a percentage are not trusted.
        assertNull(book("orphan", progress = """{"chapter":0,"chapters":2,"minutesLeft":12}""").timeLeftLabel)
    }
    @Test fun badPercentagesAreClampedOrIgnored() {
        assertEquals("100%", book("over", progress = """{"chapter":0,"chapters":2,"percent":3}""").percentLabel)
        assertEquals("0%", book("under", progress = """{"chapter":0,"chapters":2,"percent":-1}""").percentLabel)
        assertNull(book("text", progress = """{"chapter":0,"chapters":2,"percent":"most"}""").percentLabel)
    }
    @Test fun finishedMeansReadToTheEnd() {
        val byWords = book("words", progress = """{"chapter":18,"chapters":20,"frac":0.9,"percent":0.996,"minutesLeft":1}""")
        assertTrue(byWords.finished); assertNull(byWords.timeLeftLabel)
        assertFalse(book("almost", progress = """{"chapter":19,"chapters":20,"frac":1,"percent":0.99}""").finished)
        // Without counts, the end of the last section.
        assertTrue(book("sections", progress = """{"chapter":9,"chapters":10,"frac":0.99}""").finished)
        assertFalse(book("last", progress = """{"chapter":9,"chapters":10,"frac":0.5}""").finished)
        assertFalse(book("unopened").finished)
    }
    @Test fun readingAndFinishedSplitTheOpenedBooks() {
        val reading = book("reading", progress = """{"chapter":2,"chapters":10,"frac":0.1}""")
        val done = book("done", progress = """{"chapter":9,"chapters":10,"frac":1}""")
        val fresh = book("fresh")
        val list = listOf(reading, done, fresh)
        assertEquals(listOf("reading"), LibraryCatalog.select(list, status = "current").map { it.meta.id })
        assertEquals(listOf("done"), LibraryCatalog.select(list, status = "finished").map { it.meta.id })
        // Classic's Opened filter still takes both.
        assertEquals(setOf("reading", "done"), LibraryCatalog.select(list, status = "reading").map { it.meta.id }.toSet())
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
