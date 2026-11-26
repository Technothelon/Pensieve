package com.bookshelf.reader

import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Assume.assumeFalse
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

class RemovedBooksTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun file(): File = File(tmp.newFolder("files"), "removed-books.json")

    @Test fun nothingRecordedTakesNothing() {
        val f = file()
        val store = RemovedBooks(f)
        assertEquals(emptyList<String>(), store.take())
        assertEquals("[]", store.takeJson())
        assertFalse(f.exists())
    }

    @Test fun takeReturnsRecordedIdsInOrderOnceAndClears() {
        val f = file()
        assertTrue(RemovedBooks(f).add("engineering-a-nation"))
        assertTrue(RemovedBooks(f).add("morning-star"))
        assertTrue(RemovedBooks(f).add("engineering-a-nation")) // no duplicates
        assertEquals(listOf("engineering-a-nation", "morning-star"), RemovedBooks(f).take())
        assertFalse(f.exists())
        assertEquals(emptyList<String>(), RemovedBooks(f).take())
        assertFalse(File(f.path + ".tmp").exists())
    }

    @Test fun takeJsonIsAJsonArrayOfIds() {
        val f = file()
        RemovedBooks(f).add("a-book"); RemovedBooks(f).add("a-book-2")
        val arr = JSONArray(RemovedBooks(f).takeJson())
        assertEquals(listOf("a-book", "a-book-2"), (0 until arr.length()).map { arr.getString(it) })
    }

    @Test fun addAfterTakeStartsANewList() {
        val f = file()
        RemovedBooks(f).add("first")
        assertEquals(listOf("first"), RemovedBooks(f).take())
        RemovedBooks(f).add("second")
        assertEquals(listOf("second"), RemovedBooks(f).take())
    }

    @Test fun failedWriteKeepsTheEarlierList() {
        val f = file()
        RemovedBooks(f).add("kept")
        val before = f.readBytes()
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) {
                FileOutputStream(file).use { it.write(bytes, 0, bytes.size / 2) }
                throw IOException("interrupted write")
            }
            override fun replace(staged: File, target: File): Boolean = error("must not replace")
        }
        assertFalse(RemovedBooks(f, io).add("lost"))
        assertArrayEquals(before, f.readBytes())
        assertFalse(File(f.path + ".tmp").exists())
        assertEquals(listOf("kept"), RemovedBooks(f).take())
    }

    @Test fun failedRenameKeepsTheEarlierList() {
        val f = file()
        RemovedBooks(f).add("kept")
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) = BookMetadata.DiskFiles.writeAndSync(file, bytes)
            override fun replace(staged: File, target: File): Boolean = false
        }
        assertFalse(RemovedBooks(f, io).add("lost"))
        assertFalse(File(f.path + ".tmp").exists())
        assertEquals(listOf("kept"), RemovedBooks(f).take())
    }

    @Test fun unreadableListTakesNothingAndIsCleared() {
        val f = file(); f.writeText("""["half""")
        assertEquals(emptyList<String>(), RemovedBooks(f).take())
        assertFalse(f.exists())
        assertTrue(RemovedBooks(f).add("next"))
        assertEquals(listOf("next"), RemovedBooks(f).take())
    }

    @Test fun listThatCannotBeClearedIsNotHandedOut() {
        // If clearing fails, handing the ids out would let a later page purge
        // them again, after a re-imported copy has saved its own data.
        assumeFalse("root can delete from read-only folders", System.getProperty("user.name") == "root")
        val f = file()
        RemovedBooks(f).add("book")
        val dir = f.parentFile!!
        assertTrue(dir.setWritable(false))
        try {
            assertEquals(emptyList<String>(), RemovedBooks(f).take())
            assertTrue(f.exists())
        } finally { dir.setWritable(true) }
        assertEquals(listOf("book"), RemovedBooks(f).take())
    }
}
