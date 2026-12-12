package com.bookshelf.reader

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketException
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.random.Random

/** Downloads.fetch against a small server on this computer. */
class DownloadsTest {
    private val content = Random(7).nextBytes(300_000)
    private val sha = MessageDigest.getInstance("SHA-256").digest(content).joinToString("") { "%02x".format(it) }
    private val dir = Files.createTempDirectory("downloads-test").toFile()
    private val target = File(dir, "model.bin")
    private val partial = File(dir, "model.bin.part")
    /** The Range header of each request, or "" for none. */
    private val ranges = mutableListOf<String>()
    /** Whether the server answers a Range request with just that range. */
    @Volatile private var honoursRanges = true
    @Volatile private var status = 200
    @Volatile private var served = content

    /** One request a connection, answered with [served] whole, or from the Range asked for. */
    private val server = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
    private val url = "http://127.0.0.1:${server.localPort}/model.bin"
    init {
        Thread {
            while (true) {
                val socket = try { server.accept() } catch (_: SocketException) { break }
                socket.use { s ->
                    val input = s.getInputStream().bufferedReader(Charsets.ISO_8859_1)
                    val headers = generateSequence { input.readLine() }.takeWhile { it.isNotEmpty() }.toList()
                    val range = headers.firstOrNull { it.startsWith("Range:", ignoreCase = true) }?.substringAfter(':')?.trim().orEmpty()
                    synchronized(ranges) { ranges += range }
                    val from = Regex("bytes=(\\d+)-").find(range)?.groupValues?.get(1)?.toInt()
                    val head = StringBuilder()
                    val body = when {
                        status != 200 -> { head.append("HTTP/1.1 $status Unavailable\r\n"); ByteArray(0) }
                        from != null && honoursRanges -> {
                            head.append("HTTP/1.1 206 Partial Content\r\nContent-Range: bytes $from-${served.size - 1}/${served.size}\r\n")
                            served.copyOfRange(from, served.size)
                        }
                        else -> { head.append("HTTP/1.1 200 OK\r\n"); served }
                    }
                    head.append("Content-Length: ${body.size}\r\nConnection: close\r\n\r\n")
                    val out = s.getOutputStream()
                    out.write(head.toString().toByteArray(Charsets.ISO_8859_1))
                    out.write(body)
                    out.flush()
                }
            }
        }.apply { isDaemon = true; start() }
    }

    @After fun stop() { server.close(); dir.deleteRecursively() }

    private fun fetch(progress: MutableList<Long> = mutableListOf()) =
        Downloads.fetch(url, target, content.size.toLong(), sha) { progress += it }

    @Test fun aWholeFileIsKeptOnceItPassesItsCheck() {
        val progress = mutableListOf<Long>()
        fetch(progress)
        assertArrayEquals(content, target.readBytes())
        assertFalse(partial.exists())
        assertEquals(listOf(""), ranges)
        assertEquals(content.size.toLong(), progress.last())
    }

    @Test fun aStoppedDownloadGoesOnFromWhereItGotTo() {
        partial.writeBytes(content.copyOfRange(0, 120_000))
        val progress = mutableListOf<Long>()
        fetch(progress)
        assertEquals(listOf("bytes=120000-"), ranges)
        assertEquals(120_000L, progress.first())
        assertArrayEquals(content, target.readBytes())
    }

    @Test fun aServerThatSendsTheWholeFileAgainStartsItOver() {
        honoursRanges = false
        partial.writeBytes(content.copyOfRange(0, 120_000))
        fetch()
        assertArrayEquals(content, target.readBytes())
    }

    @Test fun aFileThatFailsItsCheckIsThrownAway() {
        served = content.copyOf().also { it[1000] = (it[1000] + 1).toByte() }
        try { fetch(); fail("kept a wrong file") } catch (e: IOException) { assertTrue(e.message!!.contains("didn't arrive whole")) }
        assertFalse(target.exists())
        assertFalse(partial.exists())
        // The next try starts over and gets the right file.
        served = content
        fetch()
        assertArrayEquals(content, target.readBytes())
    }

    @Test fun anErrorFromTheServerKeepsWhatArrived() {
        partial.writeBytes(content.copyOfRange(0, 50_000))
        status = 503
        try { fetch(); fail("no error") } catch (e: IOException) { assertTrue(e.message!!.startsWith("HTTP 503")) }
        assertEquals(50_000L, partial.length())
        assertFalse(target.exists())
    }

    @Test fun aPartLongerThanTheFileIsStartedOver() {
        partial.writeBytes(ByteArray(content.size + 10))
        fetch()
        assertEquals(listOf(""), ranges)
        assertArrayEquals(content, target.readBytes())
    }

    @Test fun anInterruptedDownloadKeepsItsPart() {
        partial.writeBytes(content.copyOfRange(0, 50_000))
        Thread.currentThread().interrupt()
        try { fetch(); fail("not stopped") } catch (_: InterruptedException) {}
        Thread.interrupted()
        assertFalse(target.exists())
        assertEquals(50_000L, partial.length())
    }

    @Test fun theDownloadsHaveTheirSizesAndSums() {
        for (item in listOf(Downloads.DICTIONARY, Downloads.VOICE)) for (part in item.parts) {
            assertTrue(part.url, part.url.startsWith("https://") && part.url.endsWith("/" + part.name))
            assertTrue(part.bytes > 0)
            assertTrue(part.sha256.matches(Regex("[0-9a-f]{64}")))
        }
        assertEquals(45_833_766L, Downloads.DICTIONARY.bytes)
        assertEquals("661 MB", Downloads.megabytes(Downloads.VOICE.bytes))
    }
}
