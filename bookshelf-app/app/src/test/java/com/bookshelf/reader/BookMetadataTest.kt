package com.bookshelf.reader

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class BookMetadataTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun seed(): File = File(tmp.newFolder("book"), "meta.json").apply {
        writeText("""{"id":"book","title":"Original title","revision":"content-rev","cover":"old.png","unknown":{"array":[1,true,"é"]}}""")
    }

    @Test fun editsPreserveAllUnrelatedFields() {
        val meta = seed()
        val expected = JSONObject(meta.readText()).put("cover", "cover.png")
        assertTrue(BookMetadata.update(meta) { it.put("cover", "cover.png") })
        assertTrue(expected.similar(JSONObject(meta.readText())))
        assertFalse(File(meta.path + ".tmp").exists())
    }

    @Test fun partialWriteFailurePreservesOriginalAndRemovesStaging() {
        val meta = seed(); val original = meta.readBytes()
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) {
                FileOutputStream(file).use { it.write(bytes, 0, bytes.size / 2); it.fd.sync() }
                throw IOException("interrupted write")
            }
            override fun replace(staged: File, target: File): Boolean = error("must not replace")
        }
        assertFalse(BookMetadata.update(meta, io) { it.put("cover", "new.png") })
        assertArrayEquals(original, meta.readBytes())
        assertFalse(File(meta.path + ".tmp").exists())
    }

    private fun failedReplacement(throws: Boolean) {
        val meta = seed(); val original = meta.readBytes(); var reached = false
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) = BookMetadata.DiskFiles.writeAndSync(file, bytes)
            override fun replace(staged: File, target: File): Boolean {
                reached = true
                assertEquals("new.png", JSONObject(staged.readText()).getString("cover"))
                assertArrayEquals(original, target.readBytes())
                if (throws) throw IOException("replacement interrupted")
                return false
            }
        }
        assertFalse(BookMetadata.update(meta, io) { it.put("cover", "new.png") })
        assertTrue(reached)
        assertArrayEquals(original, meta.readBytes())
        assertFalse(File(meta.path + ".tmp").exists())
    }

    @Test fun failedRenameLeavesOriginalIntact() = failedReplacement(false)
    @Test fun exceptionBeforeReplacementLeavesOriginalIntact() = failedReplacement(true)

    @Test fun interruptedCallerDoesNotPublishStagedMetadata() {
        val meta = seed(); val original = meta.readBytes()
        val pool = Executors.newSingleThreadExecutor()
        try {
            val result = pool.submit<Boolean> {
                val io = object : BookMetadata.AtomicFiles {
                    override fun writeAndSync(file: File, bytes: ByteArray) {
                        BookMetadata.DiskFiles.writeAndSync(file, bytes)
                        Thread.currentThread().interrupt()
                    }
                    override fun replace(staged: File, target: File): Boolean = error("must not replace")
                }
                try { BookMetadata.update(meta, io) { it.put("revision", "uncommitted") } }
                finally { Thread.interrupted() }
            }
            assertFalse(result.get(5, TimeUnit.SECONDS))
            assertArrayEquals(original, meta.readBytes())
            assertFalse(File(meta.path + ".tmp").exists())
        } finally { pool.shutdownNow() }
    }

    @Test fun serializedRevisionAndSweepCannotOverwriteOrDeletePendingCoverUpdate() {
        val meta = seed(); val stagedReady = CountDownLatch(1); val release = CountDownLatch(1)
        val revisionStarted = CountDownLatch(1); val sweepStarted = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(3)
        try {
            val cover = pool.submit<Boolean> {
                val io = object : BookMetadata.AtomicFiles {
                    override fun writeAndSync(file: File, bytes: ByteArray) {
                        BookMetadata.DiskFiles.writeAndSync(file, bytes)
                        stagedReady.countDown()
                        check(release.await(5, TimeUnit.SECONDS))
                    }
                    override fun replace(staged: File, target: File) = BookMetadata.DiskFiles.replace(staged, target)
                }
                BookMetadata.update(meta, io) { it.put("cover", "new.png") }
            }
            assertTrue(stagedReady.await(5, TimeUnit.SECONDS))
            // A second filesystem spelling still joins the same shared lock.
            val alias = File(meta.parentFile, "../book/meta.json")
            val revision = pool.submit<Boolean> { revisionStarted.countDown(); BookMetaRevision.stampRevision(alias, "new-rev") }
            val sweep = pool.submit { sweepStarted.countDown(); BookMetaRevision.sweepTemp(meta) }
            assertTrue(revisionStarted.await(5, TimeUnit.SECONDS)); assertTrue(sweepStarted.await(5, TimeUnit.SECONDS))
            Thread.sleep(100)
            assertFalse(revision.isDone); assertFalse(sweep.isDone)
            assertEquals("new.png", JSONObject(File(meta.path + ".tmp").readText()).getString("cover"))
            release.countDown()
            assertTrue(cover.get(5, TimeUnit.SECONDS)); assertTrue(revision.get(5, TimeUnit.SECONDS)); sweep.get(5, TimeUnit.SECONDS)
            val stored = JSONObject(meta.readText())
            assertEquals("new.png", stored.getString("cover")); assertEquals("new-rev", stored.getString("revision"))
            assertEquals("Original title", stored.getString("title"))
            assertFalse(File(meta.path + ".tmp").exists())
        } finally { release.countDown(); pool.shutdownNow() }
    }

    @Test fun concurrentFieldEditsAndInitializationKeepOneRevisionAndEveryField() {
        val meta = seed()
        val original = JSONObject(meta.readText()).apply { remove("revision") }
        meta.writeText(original.toString())
        val start = CountDownLatch(1); val minted = AtomicInteger(); val pool = Executors.newFixedThreadPool(6)
        try {
            val edits = mutableListOf<java.util.concurrent.Future<Boolean>>()
            val revisions = mutableListOf<java.util.concurrent.Future<String?>>()
            for (i in 0 until 12) {
                edits += pool.submit<Boolean> { start.await(); BookMetadata.update(meta) { it.put("field-$i", i) } }
                revisions += pool.submit<String?> { start.await(); BookMetaRevision.ensureRevision(meta) { "rev-${minted.incrementAndGet()}" } }
            }
            start.countDown()
            edits.forEach { assertTrue(it.get(10, TimeUnit.SECONDS)) }
            val values = revisions.map { it.get(10, TimeUnit.SECONDS) }
            assertEquals(1, minted.get()); assertEquals(setOf("rev-1"), values.toSet())
            val stored = JSONObject(meta.readText())
            assertEquals("rev-1", stored.getString("revision")); stored.remove("revision")
            for (i in 0 until 12) { assertEquals(i, stored.getInt("field-$i")); stored.remove("field-$i") }
            assertTrue(original.similar(stored))
        } finally { pool.shutdownNow() }
    }

    private fun stoppedProcess(mode: String, code: Int) {
        val meta = seed(); val original = meta.readBytes()
        val classes = listOf(BookMetadata::class.java, BookMetadataCrashProbe::class.java, JSONObject::class.java, kotlin.Unit::class.java)
        val classpath = classes.map { type ->
            val source = requireNotNull(type.protectionDomain?.codeSource) { "Missing class location for ${type.name}" }
            File(source.location.toURI()).path
        }.distinct().joinToString(File.pathSeparator)
        val log = File(tmp.root, "child-$mode.log")
        val process = ProcessBuilder(File(System.getProperty("java.home"), "bin/java").path, "-cp", classpath,
            BookMetadataCrashProbe::class.java.name, mode, meta.path).redirectErrorStream(true).redirectOutput(log).start()
        try {
            assertTrue("Child did not exit", process.waitFor(10, TimeUnit.SECONDS))
            assertEquals(log.readText(), code, process.exitValue())
            val staged = File(meta.path + ".tmp")
            if (mode == "after-replace") {
                assertEquals("new.png", JSONObject(meta.readText()).getString("cover"))
                assertFalse(staged.exists())
            } else {
                assertArrayEquals(original, meta.readBytes())
                assertTrue(staged.isFile)
                if (mode == "before-replace") assertEquals("new.png", JSONObject(staged.readText()).getString("cover"))
            }
            val stored = BookMetadata.read(meta)!!
            assertEquals("content-rev", stored.getString("revision"))
            assertEquals("Original title", stored.getString("title"))
            assertTrue(JSONObject(String(original, Charsets.UTF_8)).getJSONObject("unknown").similar(stored.getJSONObject("unknown")))
            assertFalse(staged.exists())
            val books = requireNotNull(meta.parentFile?.parentFile)
            assertEquals("Original title", BookRepository(books).all().single().title)
        } finally { if (process.isAlive) process.destroyForcibly() }
    }

    @Test fun processStopDuringWriteLeavesReadableOriginal() = stoppedProcess("during-write", 70)
    @Test fun processStopBeforeRenameLeavesReadableOriginal() = stoppedProcess("before-replace", 71)
    @Test fun processStopAfterRenameLeavesCompleteReplacement() = stoppedProcess("after-replace", 72)

    @Test fun malformedExistingMetadataIsNotOverwritten() {
        val meta = seed().apply { writeText("{broken") }; val original = meta.readBytes()
        assertFalse(BookMetadata.update(meta) { it.put("cover", "new.png") })
        assertArrayEquals(original, meta.readBytes())
    }

    @Test fun unchangedUpdateDoesNotWriteOrRename() {
        val meta = seed(); val original = meta.readBytes()
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) = error("no write needed")
            override fun replace(staged: File, target: File): Boolean = error("no rename needed")
        }
        assertTrue(BookMetadata.update(meta, io) { it.put("cover", "old.png") })
        assertArrayEquals(original, meta.readBytes())
    }
}

/** A real child JVM stops abruptly; the writer's finally block cannot run. */
object BookMetadataCrashProbe {
    @JvmStatic fun main(args: Array<String>) {
        val mode = args[0]; val meta = File(args[1])
        val io = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) {
                if (mode == "during-write") {
                    FileOutputStream(file).use { it.write(bytes, 0, bytes.size / 2); it.fd.sync(); Runtime.getRuntime().halt(70) }
                }
                BookMetadata.DiskFiles.writeAndSync(file, bytes)
            }
            override fun replace(staged: File, target: File): Boolean {
                if (mode == "before-replace") Runtime.getRuntime().halt(71)
                val replaced = BookMetadata.DiskFiles.replace(staged, target)
                check(replaced)
                if (mode == "after-replace") Runtime.getRuntime().halt(72)
                return replaced
            }
        }
        check(BookMetadata.update(meta, io) { it.put("cover", "new.png") })
    }
}
