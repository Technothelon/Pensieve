package com.bookshelf.reader

import java.io.File
import java.io.FileInputStream
import java.io.FilterInputStream
import java.io.InputStream
import java.security.MessageDigest
import org.w3c.dom.Document
import org.w3c.dom.Element

/** EPUB font obfuscation. Publishers scramble the first bytes of embedded fonts
 * (listed in META-INF/encryption.xml) with a key made from the book's
 * identifier; Chromium rejects the scrambled file, so the book's typeface
 * silently falls back. The reader unscrambles when serving, never on disk.
 *
 * - IDPF (http://www.idpf.org/2008/embedding): XOR the first 1040 bytes with
 *   SHA-1 of the package's unique identifier, whitespace removed.
 * - Adobe (http://ns.adobe.com/pdf/enc#RC): XOR the first 1024 bytes with the
 *   16 bytes of the book's UUID identifier.
 *
 * Some books list fonts that were never scrambled (the HP enhanced edition),
 * and the Adobe UUID is not always the unique identifier. So a font is changed
 * only when it is not already a font and one candidate key turns it into one. */
internal object FontObfuscation {
    const val IDPF = "http://www.idpf.org/2008/embedding"
    const val ADOBE = "http://ns.adobe.com/pdf/enc#RC"

    class Key(val bytes: ByteArray, val length: Int)

    /** Canonical path of each obfuscated font -> candidate keys, most likely first. */
    fun plan(bookDir: File, opf: Document): Map<String, List<Key>> {
        val encryption = File(bookDir, "META-INF/encryption.xml")
        if (!encryption.isFile) return emptyMap()
        val ids = identifiers(opf)
        val idpf = ids.unique?.let { listOf(Key(idpfKey(it), 1040)) }.orEmpty()
        val adobe = adobeCandidates(ids).map { Key(it, 1024) }
        val out = LinkedHashMap<String, List<Key>>()
        val data = secureParse(encryption).getElementsByTagNameNS("*", "EncryptedData")
        for (i in 0 until data.length) {
            val el = data.item(i) as? Element ?: continue
            val method = first(el, "EncryptionMethod")?.getAttribute("Algorithm")?.trim()
            val keys = when (method) { IDPF -> idpf; ADOBE -> adobe; else -> continue }
            if (keys.isEmpty()) continue
            val uri = first(el, "CipherReference")?.getAttribute("URI")?.substringBefore('#')?.takeIf { it.isNotBlank() } ?: continue
            // CipherReference URIs are relative to the container root and percent-encoded.
            val file = BookResourcePaths.resolve(bookDir, bookDir, uri) ?: continue
            out[file.path] = keys
        }
        return out
    }

    /** The font with its first bytes unscrambled, or null to serve it as stored. */
    fun open(file: File, keys: List<Key>): InputStream? {
        if (keys.isEmpty()) return null
        val head = ByteArray(minOf(file.length(), keys.maxOf { it.length }.toLong()).toInt())
        FileInputStream(file).use { input ->
            var n = 0
            while (n < head.size) { val r = input.read(head, n, head.size - n); if (r < 0) return null; n += r }
        }
        val fixed = unscramble(head, keys) ?: return null
        return PatchedHead(FileInputStream(file), fixed)
    }

    /** The file as stored, with its first bytes replaced. It reads the file
     * itself, so available() and skip() behave like a FileInputStream:
     * WebView sizes responses with available() and applies ranges by skipping. */
    private class PatchedHead(input: InputStream, private val head: ByteArray) : FilterInputStream(input) {
        private var pos = 0L

        override fun read(): Int {
            val b = `in`.read()
            if (b < 0) return b
            val p = pos++
            return if (p < head.size) head[p.toInt()].toInt() and 0xff else b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            val n = `in`.read(b, off, len)
            if (n > 0) {
                var i = 0
                while (i < n && pos + i < head.size) { b[off + i] = head[(pos + i).toInt()]; i++ }
                pos += n
            }
            return n
        }

        override fun skip(n: Long): Long {
            val s = `in`.skip(n)
            if (s > 0) pos += s
            return s
        }

        override fun markSupported() = false
    }

    /** [head] with the first matching key applied, or null when it is already a font or no key makes one. */
    fun unscramble(head: ByteArray, keys: List<Key>): ByteArray? {
        if (isFont(head)) return null
        for (key in keys) {
            val out = head.copyOf()
            for (i in 0 until minOf(key.length, out.size)) out[i] = (out[i].toInt() xor key.bytes[i % key.bytes.size].toInt()).toByte()
            if (isFont(out)) return out
        }
        return null
    }

    /** sfnt TrueType, CFF, Apple TrueType, collection, WOFF and WOFF2 signatures. */
    fun isFont(b: ByteArray): Boolean {
        if (b.size < 4) return false
        val tag = String(b, 0, 4, Charsets.ISO_8859_1)
        return (b[0].toInt() == 0 && b[1].toInt() == 1 && b[2].toInt() == 0 && b[3].toInt() == 0) ||
            tag == "OTTO" || tag == "true" || tag == "ttcf" || tag == "wOFF" || tag == "wOF2"
    }

    fun idpfKey(uniqueId: String): ByteArray =
        MessageDigest.getInstance("SHA-1").digest(uniqueId.filterNot { it == ' ' || it == '\t' || it == '\r' || it == '\n' }.toByteArray(Charsets.UTF_8))

    fun adobeKey(identifier: String): ByteArray? {
        val hex = identifier.trim().let { if (it.startsWith("urn:uuid:", ignoreCase = true)) it.substring(9) else it }.replace("-", "")
        if (!hex.matches(Regex("[0-9a-fA-F]{32}"))) return null
        return ByteArray(16) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }

    class Identifiers(val unique: String?, val all: List<String>)

    fun identifiers(opf: Document): Identifiers {
        val uniqueRef = opf.documentElement?.getAttribute("unique-identifier").orEmpty()
        val nodes = opf.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "identifier")
        var unique: String? = null
        val all = ArrayList<String>()
        for (i in 0 until nodes.length) {
            val el = nodes.item(i) as? Element ?: continue
            val text = el.textContent.trim()
            if (text.isEmpty()) continue
            all += text
            if (unique == null && uniqueRef.isNotEmpty() && el.getAttribute("id") == uniqueRef) unique = text
        }
        return Identifiers(unique, all)
    }

    /** urn:uuid identifiers first (the unique one before others), then bare UUIDs. */
    fun adobeCandidates(ids: Identifiers): List<ByteArray> {
        val urn = { s: String -> s.startsWith("urn:uuid:", ignoreCase = true) }
        val ordered = listOfNotNull(ids.unique?.takeIf(urn)) + ids.all.filter(urn) +
            listOfNotNull(ids.unique?.takeIf { !urn(it) }) + ids.all.filter { !urn(it) }
        val keys = ArrayList<ByteArray>()
        for (id in ordered) adobeKey(id)?.let { k -> if (keys.none { it.contentEquals(k) }) keys += k }
        return keys
    }

    private fun first(el: Element, name: String): Element? = el.getElementsByTagNameNS("*", name).item(0) as? Element

    internal fun secureParse(file: File): Document {
        val factory = javax.xml.parsers.DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        try { factory.setFeature("http://xml.org/sax/features/external-general-entities", false) } catch (_: Exception) {}
        try { factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false) } catch (_: Exception) {}
        val builder = factory.newDocumentBuilder()
        builder.setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) }
        return builder.parse(file)
    }
}
