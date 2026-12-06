package com.bookshelf.reader

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

class ProgressFileTest {
    @get:Rule val tmp = TemporaryFolder()

    /** Import data's writes (durable) and the reader's (quick, from two threads) at once. */
    @Test fun writersAtTheSameTimeNeverLeaveAHalfWrittenFile() {
        val file = File(tmp.newFolder("book"), "progress.json")
        val failedWrites = AtomicInteger()
        val badReads = AtomicInteger()
        val done = AtomicBoolean(false)
        val start = CountDownLatch(1)
        val reader = thread {
            start.await()
            while (!done.get()) if (file.isFile) try { JSONObject(file.readText()) } catch (_: Exception) { badReads.incrementAndGet() }
        }
        val writers = (0 until 8).map { w ->
            thread {
                start.await()
                repeat(100) { i ->
                    val json = JSONObject().put("writer", w).put("i", i).put("pad", "x".repeat(2000 + w * 300)).toString()
                    val written = if (w % 2 == 0) DataImport.writeProgress(file, json) else ProgressFile.writeQuickly(file, json)
                    if (!written) failedWrites.incrementAndGet()
                }
            }
        }
        start.countDown()
        writers.forEach { it.join() }
        done.set(true)
        reader.join()
        assertEquals("writes that failed", 0, failedWrites.get())
        assertEquals("reads of a half-written file", 0, badReads.get())
        assertTrue(JSONObject(file.readText()).has("writer"))
        assertFalse(File(file.parentFile, "progress.json.tmp").exists())
    }

    @Test fun aWriteIsTheJsonGivenAndNothingWhenTheBookIsGone() {
        val dir = tmp.newFolder("book")
        val file = File(dir, "progress.json")
        assertTrue(ProgressFile.writeQuickly(file, """{"chapter":3,"frac":0.5}"""))
        assertEquals(3, JSONObject(file.readText()).getInt("chapter"))
        // Not JSON: the file keeps what it had.
        assertFalse(ProgressFile.writeQuickly(file, "not json"))
        assertEquals(3, JSONObject(file.readText()).getInt("chapter"))
        // A removed book's folder isn't made again.
        dir.deleteRecursively()
        assertFalse(ProgressFile.writeQuickly(file, """{"chapter":4}"""))
        assertFalse(dir.exists())
    }
}
