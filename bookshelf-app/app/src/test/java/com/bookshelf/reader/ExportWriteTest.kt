package com.bookshelf.reader

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ExportWriteTest {
    /** A document provider in memory. [refuseOpens] opens fail; [failAfter] bytes into a write, it breaks. */
    private class FakeDoc(
        var bytes: ByteArray?,
        var refuseOpens: Int = 0,
        var failAfter: Int? = null,
        val reportsSize: Boolean = true,
        val throwOnOpen: Boolean = false,
    ) : ExportWrite.Document {
        var deleted = false
        var opens = 0
        override fun size(): Long? = if (reportsSize) bytes?.size?.toLong() else null
        override fun read(): ByteArray = bytes ?: throw IOException("gone")
        override fun open(): OutputStream? {
            opens++
            if (refuseOpens > 0) {
                refuseOpens--
                if (throwOnOpen) throw SecurityException("refused") else return null
            }
            bytes = ByteArray(0) // truncates, like "wt"
            val limit = failAfter.also { failAfter = null }
            return object : ByteArrayOutputStream() {
                override fun write(b: ByteArray, off: Int, len: Int) {
                    if (limit != null && len > limit) {
                        super.write(b, off, limit); flush(); throw IOException("disk full")
                    }
                    super.write(b, off, len)
                }
                override fun flush() { bytes = toByteArray() }
                override fun close() { flush() }
            }
        }
        override fun delete() { deleted = true; bytes = null }
    }

    private val backup = "{\"old\":\"backup\"}".toByteArray()
    private val fresh = "{\"new\":\"backup, longer than the old one\"}".toByteArray()

    @Test fun writesANewFile() {
        val doc = FakeDoc(ByteArray(0))
        ExportWrite.write(doc, fresh)
        assertArrayEquals(fresh, doc.bytes)
        assertFalse(doc.deleted)
    }

    @Test fun replacesAnOlderBackup() {
        val doc = FakeDoc(backup.copyOf())
        ExportWrite.write(doc, fresh)
        assertArrayEquals(fresh, doc.bytes)
    }

    @Test fun anOlderBackupSurvivesAProviderThatWillNotOpenIt() {
        for (throwing in listOf(false, true)) {
            val doc = FakeDoc(backup.copyOf(), refuseOpens = 1, throwOnOpen = throwing)
            assertThrows(IOException::class.java) { ExportWrite.write(doc, fresh) }
            assertFalse("throwing=$throwing", doc.deleted)
            assertArrayEquals("throwing=$throwing", backup, doc.bytes)
        }
    }

    @Test fun aNewEmptyFileIsRemovedWhenItCannotBeOpened() {
        val doc = FakeDoc(ByteArray(0), refuseOpens = 1)
        assertThrows(IOException::class.java) { ExportWrite.write(doc, fresh) }
        assertTrue(doc.deleted)
    }

    @Test fun aFileOfUnknownSizeIsKeptWhenItCannotBeOpened() {
        val doc = FakeDoc(backup.copyOf(), refuseOpens = 1, reportsSize = false)
        assertThrows(IOException::class.java) { ExportWrite.write(doc, fresh) }
        assertFalse(doc.deleted)
        assertArrayEquals(backup, doc.bytes)
    }

    @Test fun aHalfWrittenReplacementPutsTheOlderBackupBack() {
        val doc = FakeDoc(backup.copyOf(), failAfter = 5)
        assertThrows(IOException::class.java) { ExportWrite.write(doc, fresh) }
        assertFalse(doc.deleted)
        assertArrayEquals(backup, doc.bytes)
        assertEquals(2, doc.opens)
    }

    @Test fun aHalfWrittenNewFileIsRemoved() {
        val doc = FakeDoc(ByteArray(0), failAfter = 5)
        assertThrows(IOException::class.java) { ExportWrite.write(doc, fresh) }
        assertTrue(doc.deleted)
        assertNull(doc.bytes)
    }

    @Test fun aHalfWrittenFileIsRemovedWhenTheOlderBackupCannotGoBack() {
        val doc = FakeDoc(backup.copyOf(), failAfter = 5)
        val reopenRefused = object : ExportWrite.Document by doc {
            var first = true
            override fun open(): OutputStream? = if (first) { first = false; doc.open() } else null
        }
        assertThrows(IOException::class.java) { ExportWrite.write(reopenRefused, fresh) }
        assertTrue(doc.deleted)
    }
}
