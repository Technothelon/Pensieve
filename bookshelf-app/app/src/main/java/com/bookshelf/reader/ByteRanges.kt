package com.bookshelf.reader

import java.io.FilterInputStream
import java.io.InputStream

internal object ByteRanges {
    data class Span(val start: Long, val end: Long) {
        val length get() = end - start + 1
    }

    fun parse(header: String, size: Long): Span? {
        val match = Regex("bytes=(\\d*)-(\\d*)").matchEntire(header)
        val from = match?.groupValues?.get(1).orEmpty()
        val to = match?.groupValues?.get(2).orEmpty()
        val start = if (from.isEmpty()) maxOf(0L, size - (to.toLongOrNull() ?: 0L)) else from.toLongOrNull() ?: size
        val end = if (from.isEmpty() || to.isEmpty()) size - 1 else minOf(size - 1, to.toLongOrNull() ?: -1)
        return if (match == null || start > end || start >= size) null else Span(start, end)
    }

    // WebView applies the request's Range itself: it sizes with available(),
    // skips to the first byte and reads to EOF. Start at byte 0, end at the range end.
    fun prefix(input: InputStream, endInclusive: Long): InputStream = object : FilterInputStream(input) {
        private var remaining = endInclusive + 1

        override fun available(): Int = minOf(remaining, input.available().toLong()).toInt()

        override fun skip(n: Long): Long {
            if (n <= 0 || remaining <= 0) return 0
            val skipped = input.skip(minOf(n, remaining))
            remaining -= skipped
            return skipped
        }

        override fun read(): Int {
            if (remaining <= 0) return -1
            val b = input.read()
            if (b >= 0) remaining--
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (off < 0 || len < 0 || off > b.size - len) throw IndexOutOfBoundsException()
            if (len == 0) return 0
            if (remaining <= 0) return -1
            val n = input.read(b, off, minOf(len.toLong(), remaining).toInt())
            if (n > 0) remaining -= n
            return n
        }
    }
}
