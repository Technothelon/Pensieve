package com.bookshelf.reader

import java.io.File
import java.io.FileInputStream
import java.io.FilterInputStream
import java.io.InputStream
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

@RunWith(Parameterized::class)
internal class ByteRangesParseTest(private val header: String, private val expected: ByteRanges.Span?) {
    @Test fun preservesExistingParsing() {
        assertEquals(expected, ByteRanges.parse(header, 100))
        expected?.let { assertEquals(it.end - it.start + 1, it.length) }
    }

    companion object {
        @JvmStatic @Parameterized.Parameters(name = "{0}")
        fun cases(): Collection<Array<Any?>> = listOf(
            arrayOf("bytes=0-7", ByteRanges.Span(0, 7)),
            arrayOf("bytes=8-15", ByteRanges.Span(8, 15)),
            arrayOf("bytes=90-", ByteRanges.Span(90, 99)),
            arrayOf("bytes=-10", ByteRanges.Span(90, 99)),
            arrayOf("bytes=0-", ByteRanges.Span(0, 99)),
            arrayOf("bytes=50-500", ByteRanges.Span(50, 99)),
            arrayOf("bytes=99-99", ByteRanges.Span(99, 99)),
            arrayOf("bytes=100-", null), arrayOf("bytes=20-10", null),
            arrayOf("bytes=-0", null), arrayOf("bytes=-", null),
            arrayOf("bytes=abc", null), arrayOf("bytes=0-1,5-6", null),
            arrayOf("items=0-1", null), arrayOf("bytes=99999999999999999999-", null)
        )
    }
}

private fun pattern() = ByteArray(70_000) { ((it * 31 + 7) % 251).toByte() }
private fun fixture(tmp: TemporaryFolder): File = tmp.newFile().apply { writeBytes(pattern()) }

// Mirrors android_webview InputStreamReader: size with available(), validate
// the single Range, skip to its first byte, then consume the stream to EOF.
private fun webViewRead(stream: InputStream, header: String): ByteArray {
    val size = stream.available().toLong()
    val match = Regex("bytes=(\\d*)-(\\d*)").matchEntire(header)
        ?: throw IllegalArgumentException("Invalid range")
    val from = match.groupValues[1]
    val to = match.groupValues[2]
    val start = if (from.isEmpty()) maxOf(0L, size - to.toLong()) else from.toLong()
    val end = if (from.isEmpty() || to.isEmpty()) size - 1 else minOf(to.toLong(), size - 1)
    require(start <= end && start < size) { "Unsatisfiable range against $size bytes" }
    var remaining = start
    while (remaining > 0) {
        val skipped = stream.skip(remaining)
        check(skipped > 0) { "Could not skip to range start" }
        remaining -= skipped
    }
    return stream.readBytes()
}

class ByteRangesTest {
    @get:Rule val tmp = TemporaryFolder()

    @Test fun bulkReadingEndsAtTheInclusiveBoundary() {
        val file = fixture(tmp)
        ByteRanges.prefix(FileInputStream(file), 1999).use {
            assertArrayEquals(pattern().copyOfRange(0, 2000), it.readBytes())
            assertEquals(-1, it.read())
            assertEquals(-1, it.read(ByteArray(4)))
            assertEquals(0, it.available())
        }
    }

    @Test fun availabilityTracksReadsAndSkips() {
        val file = fixture(tmp)
        ByteRanges.prefix(FileInputStream(file), 1999).use {
            assertEquals(2000, it.available())
            assertEquals(1000L, it.skip(1000))
            assertEquals(1000, it.available())
            assertEquals(pattern()[1000].toInt() and 255, it.read())
            assertEquals(999, it.available())
            assertArrayEquals(pattern().copyOfRange(1001, 2000), it.readBytes())
        }
    }

    @Test fun singleByteReadsStopAtTheBoundary() {
        ByteRanges.prefix(FileInputStream(fixture(tmp)), 7).use {
            for (expected in pattern().take(8)) assertEquals(expected.toInt() and 255, it.read())
            assertEquals(-1, it.read())
            assertEquals(0, it.available())
        }
    }

    @Test fun skipCannotEscapeThePrefixOrMoveBackwards() {
        ByteRanges.prefix(FileInputStream(fixture(tmp)), 15).use {
            assertEquals(0L, it.skip(-1))
            assertEquals(16, it.available())
            assertEquals(16L, it.skip(Long.MAX_VALUE))
            assertEquals(0L, it.skip(1))
            assertEquals(-1, it.read())
            assertEquals(0, it.available())
        }
    }

    @Test fun offsetBufferReadsRespectBothBoundaries() {
        ByteRanges.prefix(FileInputStream(fixture(tmp)), 7).use {
            val buffer = ByteArray(20) { -1 }
            assertEquals(8, it.read(buffer, 3, 12))
            assertArrayEquals(pattern().copyOfRange(0, 8), buffer.copyOfRange(3, 11))
            assertTrue(buffer.take(3).all { b -> b == (-1).toByte() })
            assertTrue(buffer.drop(11).all { b -> b == (-1).toByte() })
            assertEquals(-1, it.read(buffer, 3, 12))
            assertEquals(0, it.read(buffer, 3, 0))
        }
    }

    @Test fun prefixStartsAtTheInputsCurrentPosition() {
        val input = FileInputStream(fixture(tmp))
        input.channel.position(200)
        ByteRanges.prefix(input, 15).use {
            assertEquals(16, it.available())
            assertArrayEquals(pattern().copyOfRange(200, 216), it.readBytes())
        }
    }

    @Test fun availabilityNeverExceedsTheUnderlyingFile() {
        ByteRanges.prefix(FileInputStream(fixture(tmp)), 80_000).use {
            assertEquals(70_000, it.available())
            assertEquals(70_000, it.readBytes().size)
            assertEquals(0, it.available())
            assertEquals(-1, it.read())
        }
    }

    @Test fun oldPositionedRangeFailsWebViewsSizeCheck() {
        val input = FileInputStream(fixture(tmp))
        input.channel.position(1000)
        object : FilterInputStream(input) {
            override fun available() = 1000
        }.use { old ->
            assertThrows(IllegalArgumentException::class.java) { webViewRead(old, "bytes=1000-1999") }
        }
    }
}

@RunWith(Parameterized::class)
class ByteRangesWebViewTest(private val header: String) {
    @get:Rule val tmp = TemporaryFolder()

    @Test fun webViewReceivesExactlyTheRequestedBytes() {
        val file = fixture(tmp)
        val span = requireNotNull(ByteRanges.parse(header, file.length()))
        ByteRanges.prefix(FileInputStream(file), span.end).use {
            assertArrayEquals(header, pattern().copyOfRange(span.start.toInt(), span.end.toInt() + 1),
                webViewRead(it, header))
        }
    }

    companion object {
        @JvmStatic @Parameterized.Parameters(name = "{0}")
        fun cases(): Collection<Array<String>> = listOf(
            "bytes=0-7", "bytes=8-15", "bytes=1000-1999", "bytes=69900-",
            "bytes=-500", "bytes=0-", "bytes=69999-69999", "bytes=35000-100535"
        ).map { arrayOf(it) }
    }
}
