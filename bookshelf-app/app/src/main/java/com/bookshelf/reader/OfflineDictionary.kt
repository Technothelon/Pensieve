package com.bookshelf.reader

import android.content.res.AssetManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.text.Normalizer
import java.util.Locale
import java.util.zip.Inflater

/**
 * The offline dictionary: English Wiktionary's definitions, built by tools/build-dictionary.py
 * (which documents the file layout). Opening reads only the block index; each lookup inflates
 * one block of about 32 KB.
 */
class OfflineDictionary(private val source: Source) : Closeable {
    /** Random access to the dictionary file. */
    interface Source : Closeable {
        val size: Long
        fun read(offset: Long, length: Int): ByteArray
        override fun close() {}
    }

    /** Closes the file; lookups after this fail. */
    override fun close() = source.close()

    private val firstKeys: Array<ByteArray>
    private val offsets: LongArray
    private val lengths: IntArray
    val keyCount: Int

    init {
        require(String(source.read(0, 8), Charsets.US_ASCII) == "PNSVDCT1") { "not a dictionary file" }
        val footer = ByteBuffer.wrap(source.read(source.size - 16, 16))
        val blocks = footer.int
        val indexAt = footer.int.toLong() and 0xffffffffL
        keyCount = footer.int
        require(String(ByteArray(4).also { footer.get(it) }, Charsets.US_ASCII) == "PDX1") { "damaged dictionary file" }
        val index = ByteBuffer.wrap(source.read(indexAt, (source.size - 16 - indexAt).toInt()))
        firstKeys = Array(blocks) { ByteArray(0) }
        offsets = LongArray(blocks)
        lengths = IntArray(blocks)
        for (i in 0 until blocks) {
            val k = ByteArray(index.short.toInt() and 0xffff)
            index.get(k)
            firstKeys[i] = k
            offsets[i] = index.int.toLong() and 0xffffffffL
            lengths[i] = index.int
        }
    }

    /** The raw entries stored under a word (any letter case), or null. */
    @Synchronized
    fun entries(word: String): JSONArray? {
        val want = key(word).toByteArray(Charsets.UTF_8)
        if (want.isEmpty()) return null
        var lo = 0
        var hi = firstKeys.size - 1
        var block = -1
        while (lo <= hi) {
            val mid = (lo + hi) ushr 1
            if (compare(firstKeys[mid], 0, firstKeys[mid].size, want) <= 0) { block = mid; lo = mid + 1 } else hi = mid - 1
        }
        if (block < 0) return null
        val text = inflate(source.read(offsets[block], lengths[block]))
        var start = 0
        while (start < text.size) {
            var tab = start
            while (tab < text.size && text[tab] != '\t'.code.toByte()) tab++
            var end = tab
            while (end < text.size && text[end] != '\n'.code.toByte()) end++
            val c = compare(text, start, tab, want)
            if (c == 0) return JSONArray(String(text, tab + 1, end - tab - 1, Charsets.UTF_8))
            if (c > 0) return null
            start = end + 1
        }
        return null
    }

    /**
     * What the reader's definition card shows for a selection, as JSON:
     * {"query", "word", "entries": [...], "forms": [{"word", "entries"}]}, or null when nothing matches.
     * "forms" holds the words an inflection points to: "swung" brings "swing".
     */
    fun lookup(selection: String): String? {
        val spaced = selection.trim().replace(Regex("\\s+"), " ")
        if (spaced.isEmpty() || spaced.length > 80) return null
        val bare = spaced.replace(EDGES, "")
        val tries = linkedSetOf(spaced, bare)
        for (suffix in listOf("'s", "’s", "s'", "s’")) if (bare.length > 3 && bare.endsWith(suffix)) tries += bare.dropLast(if (suffix.startsWith("s")) 1 else 2)
        for (word in tries) {
            if (word.isEmpty()) continue
            val found = entries(word) ?: continue
            val list = ordered(found, word)
            val forms = JSONArray()
            val seen = mutableSetOf(key(word))
            for (i in 0 until list.length()) {
                val f = list.getJSONObject(i).optJSONArray("f") ?: continue
                for (j in 0 until f.length()) {
                    val target = f.getString(j)
                    if (forms.length() >= MAX_FORMS || !seen.add(key(target))) continue
                    entries(target)?.let { forms.put(JSONObject().put("word", target).put("entries", ordered(it, target))) }
                }
            }
            return JSONObject().put("query", spaced).put("word", word).put("entries", list).put("forms", forms).toString()
        }
        return null
    }

    /** The word's own letter case first; symbols and single characters last. */
    private fun ordered(entries: JSONArray, word: String): JSONArray {
        val all = (0 until entries.length()).map { entries.getJSONObject(it) }
        fun rank(e: JSONObject) = when {
            e.optString("p") in setOf("symbol", "character") -> 2
            e.optString("w") == word -> 0
            else -> 1
        }
        return JSONArray(all.sortedBy(::rank))
    }

    private fun inflate(data: ByteArray): ByteArray {
        val inflater = Inflater()
        try {
            inflater.setInput(data)
            val out = ByteArrayOutputStream(data.size * 4)
            val buf = ByteArray(16 * 1024)
            while (!inflater.finished()) {
                val n = inflater.inflate(buf)
                if (n == 0 && (inflater.needsInput() || inflater.needsDictionary())) break
                out.write(buf, 0, n)
            }
            return out.toByteArray()
        } finally {
            inflater.end()
        }
    }

    companion object {
        const val ASSET = "dictionary/en-wiktionary.dict"
        private const val MAX_FORMS = 3
        private val EDGES = Regex("^[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+$")

        /** The same key tools/build-dictionary.py stores: lower case, straight apostrophes. */
        fun key(word: String): String =
            Normalizer.normalize(word, Normalizer.Form.NFC).replace('’', '\'').replace('‘', '\'').lowercase(Locale.ROOT)

        /** Unsigned byte order, the order `sort` gave the keys under LC_ALL=C. */
        private fun compare(a: ByteArray, from: Int, to: Int, b: ByteArray): Int {
            val n = minOf(to - from, b.size)
            for (i in 0 until n) {
                val x = a[from + i].toInt() and 0xff
                val y = b[i].toInt() and 0xff
                if (x != y) return x - y
            }
            return (to - from) - b.size
        }

        fun open(file: File): OfflineDictionary {
            val raf = RandomAccessFile(file, "r")
            return opened(raf) { OfflineDictionary(channelSource(raf, raf.channel, 0, raf.length())) }
        }

        /** Needs the file stored uncompressed in the APK (noCompress "dict" in build.gradle.kts). */
        fun open(assets: AssetManager): OfflineDictionary {
            val fd = assets.openFd(ASSET)
            return opened(fd) { OfflineDictionary(channelSource(fd, FileInputStream(fd.fileDescriptor).channel, fd.startOffset, fd.length)) }
        }

        /** Closes [owner] if the dictionary can't be made from it. */
        private inline fun opened(owner: Closeable, make: () -> OfflineDictionary): OfflineDictionary =
            try { make() } catch (e: Throwable) { try { owner.close() } catch (_: Exception) {}; throw e }

        /**
         * Reads [channel] between [start] and [start] + [length]. The source holds on to [owner],
         * which owns the file descriptor: an AssetFileDescriptor closes its descriptor when it is
         * garbage collected, which would break the channel under later lookups.
         */
        internal fun channelSource(owner: Closeable, channel: FileChannel, start: Long, length: Long) = object : Source {
            override val size = length
            override fun close() { try { channel.close() } finally { owner.close() } }
            override fun read(offset: Long, length: Int): ByteArray {
                val buf = ByteBuffer.allocate(length)
                var at = start + offset
                while (buf.hasRemaining()) {
                    val n = channel.read(buf, at)
                    if (n < 0) break
                    at += n
                }
                return buf.array()
            }
        }
    }
}
