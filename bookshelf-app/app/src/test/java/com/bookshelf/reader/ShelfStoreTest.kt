package com.bookshelf.reader

import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class ShelfStoreTest {
    @get:Rule val tmp = TemporaryFolder()

    private val valid = """[{"id":"s1","name":"Fantasy","books":["a","b"]},{"id":"s2","name":"To read","books":[]}]"""

    private fun dir(): File = tmp.newFolder("files")
    private fun seeded(text: String = valid): File = File(dir(), "shelves.json").apply { writeText(text) }
    private fun asides(file: File): List<File> =
        file.parentFile!!.listFiles { f -> f.name.startsWith("shelves-unreadable-") }.orEmpty().toList()
    private fun staging(file: File) = File(file.path + ".tmp")
    private fun summary(list: List<Shelf>) = list.map { Triple(it.id, it.name, it.books.toList()) }
    private fun shelf(id: String, name: String, vararg books: String) = Shelf(id, name, books.toMutableList())

    @Test fun missingFileLoadsEmptyAndSaveCreatesIt() {
        val file = File(dir(), "shelves.json")
        val store = ShelfStore(file)
        assertTrue(store.all().isEmpty())
        assertTrue(store.save(listOf(shelf("s1", "New"))))
        assertEquals(listOf(Triple("s1", "New", emptyList<String>())), summary(ShelfStore(file).all()))
        assertFalse(staging(file).exists())
        assertTrue(asides(file).isEmpty())
    }

    @Test fun roundTripKeepsOrderNamesAndBooks() {
        val file = File(dir(), "shelves.json")
        val shelves = listOf(shelf("s2", "Zuletzt \"gelesen\" — ✓", "book-b", "book-a"), shelf("s1", "Empty"), shelf("s3", "日本語", "x"))
        assertTrue(ShelfStore(file).save(shelves))
        assertEquals(summary(shelves), summary(ShelfStore(file).all()))
    }

    @Test fun readsFilesInTheExistingFormat() {
        // As written by every earlier build; a shelf without "books" is tolerated as before.
        val file = seeded("""[{"id":"s1","name":"Fantasy","books":["a","b"]},{"id":"s2","name":"Old"}]""")
        assertEquals(listOf(Triple("s1", "Fantasy", listOf("a", "b")), Triple("s2", "Old", emptyList<String>())),
            summary(ShelfStore(file).all()))
    }

    @Test fun normalSaveReplacesAReadableFileWithoutSettingItAside() {
        val file = seeded()
        val store = ShelfStore(file)
        val list = store.all(); list[0].books.add("c"); list.removeAt(1)
        assertTrue(store.save(list))
        assertEquals(listOf(Triple("s1", "Fantasy", listOf("a", "b", "c"))), summary(ShelfStore(file).all()))
        assertTrue(asides(file).isEmpty())
        assertFalse(staging(file).exists())
    }

    @Test fun partialWriteFailureLeavesTheFileAndNoStaging() {
        val file = seeded(); val original = file.readBytes()
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) {
                FileOutputStream(file).use { it.write(bytes, 0, bytes.size / 2); it.fd.sync() }
                throw IOException("interrupted write")
            }
            override fun replace(staged: File, target: File): Boolean = error("must not replace")
        }
        val store = ShelfStore(file, io)
        assertFalse(store.save(store.all().apply { add(shelf("s9", "Lost")) }))
        assertArrayEquals(original, file.readBytes())
        assertFalse(staging(file).exists())
        assertTrue(asides(file).isEmpty())
    }

    private fun failedRename(throws: Boolean) {
        val file = seeded(); val original = file.readBytes(); var reached = false
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) = BookMetadata.DiskFiles.writeAndSync(file, bytes)
            override fun replace(staged: File, target: File): Boolean {
                reached = true
                assertEquals(3, JSONArray(staged.readText()).length())
                assertArrayEquals(original, target.readBytes())
                if (throws) throw IOException("rename interrupted")
                return false
            }
        }
        val store = ShelfStore(file, io)
        assertFalse(store.save(store.all().apply { add(shelf("s9", "Lost")) }))
        assertTrue(reached)
        assertArrayEquals(original, file.readBytes())
        assertFalse(staging(file).exists())
    }

    @Test fun failedRenameLeavesTheFile() = failedRename(false)
    @Test fun exceptionAtRenameLeavesTheFile() = failedRename(true)

    @Test fun leftoverStagingFromACrashIsIgnoredThenReplaced() {
        val file = seeded()
        staging(file).writeText("""[{"id":"half""")
        val store = ShelfStore(file)
        val list = store.all()
        assertEquals(listOf("s1", "s2"), list.map { it.id })
        assertTrue(store.save(list.apply { add(shelf("s3", "Third")) }))
        assertEquals(listOf("s1", "s2", "s3"), ShelfStore(file).all().map { it.id })
        assertFalse(staging(file).exists())
        assertTrue(asides(file).isEmpty())
    }

    private fun unreadableIsSetAside(text: String) {
        val file = seeded(text); val original = file.readBytes()
        val store = ShelfStore(file)
        assertTrue(store.all().isEmpty())
        assertArrayEquals("loading must not touch the file", original, file.readBytes())
        assertTrue(store.save(listOf(shelf("s5", "Made after"))))
        assertEquals(listOf(Triple("s5", "Made after", emptyList<String>())), summary(ShelfStore(file).all()))
        val kept = asides(file)
        assertEquals(1, kept.size)
        assertArrayEquals(original, kept[0].readBytes())
        assertFalse(staging(file).exists())
        // Later saves replace the new file normally and leave the kept copy alone.
        assertTrue(store.save(listOf(shelf("s5", "Renamed"))))
        assertEquals(1, asides(file).size)
        assertArrayEquals(original, asides(file)[0].readBytes())
    }

    // What the old truncate-then-write save left after a crash mid-write.
    @Test fun truncatedFileIsSetAside() = unreadableIsSetAside(valid.substring(0, valid.length / 2))
    @Test fun emptyFileIsSetAside() = unreadableIsSetAside("")
    @Test fun wrongShapeIsSetAside() = unreadableIsSetAside("""{"id":"s1","name":"Fantasy"}""")
    @Test fun entryWithoutNameIsSetAside() = unreadableIsSetAside("""[{"id":"s1","name":"Fantasy"},{"id":"s2"}]""")

    @Test fun fileReadableAgainAfterAFailedLoadIsStillKept() {
        // The app holds an empty list from the failed load; the file's shelves
        // must not be replaced by it even though the file now reads fine.
        val file = seeded("not json")
        val store = ShelfStore(file)
        assertTrue(store.all().isEmpty())
        file.writeText(valid)
        assertTrue(store.save(listOf(shelf("s5", "Made after"))))
        assertEquals(listOf("s5"), ShelfStore(file).all().map { it.id })
        assertEquals(listOf(valid), asides(file).map { it.readText() })
    }

    @Test fun failureToSetAsideRefusesTheSave() {
        val file = seeded("not json"); val original = file.readBytes()
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) = error("must not write")
            override fun replace(staged: File, target: File): Boolean {
                assertTrue(target.name.startsWith("shelves-unreadable-"))
                return false
            }
        }
        val store = ShelfStore(file, io)
        assertTrue(store.all().isEmpty())
        assertFalse(store.save(listOf(shelf("s5", "Made after"))))
        assertArrayEquals(original, file.readBytes())
        assertTrue(asides(file).isEmpty())
        assertFalse(staging(file).exists())
    }

    @Test fun readersNeverSeeAHalfWrittenFile() {
        // Reads the file directly, without the store's lock, while saves run:
        // with truncate-then-write this sees empty or partial JSON.
        val file = seeded()
        val store = ShelfStore(file)
        val big = (1..40).map { i -> shelf("s$i", "Shelf $i", *Array(30) { b -> "book-$i-$b" }) }
        val small = listOf(shelf("s1", "Only"))
        val stop = AtomicBoolean(false); val torn = AtomicInteger(0); val reads = AtomicInteger(0)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val reader = pool.submit {
                while (!stop.get()) {
                    try { JSONArray(file.readText()); reads.incrementAndGet() } catch (_: Exception) { torn.incrementAndGet() }
                }
            }
            repeat(300) { i -> assertTrue(store.save(if (i % 2 == 0) big else small)) }
            stop.set(true)
            reader.get(10, TimeUnit.SECONDS)
        } finally { pool.shutdownNow() }
        assertEquals(0, torn.get())
        assertTrue(reads.get() > 0)
        assertTrue(asides(file).isEmpty())
    }
}
