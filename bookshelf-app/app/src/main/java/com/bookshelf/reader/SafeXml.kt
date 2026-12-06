package com.bookshelf.reader

import org.w3c.dom.Document
import org.xml.sax.InputSource
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.io.StringReader
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Parses the XML files a book carries (container.xml, the package file, encryption.xml).
 * External DTDs and entities are never fetched. A file that declares entities of its own
 * is refused: no EPUB's metadata needs them, and nested ones can expand into gigabytes
 * ("billion laughs"), which Android's parser doesn't cap. Files over [MAX_BYTES] are refused too.
 */
internal object SafeXml {
    const val MAX_BYTES = 16L * 1024 * 1024

    class Refused(message: String) : IOException(message)

    fun parse(file: File): Document {
        if (file.length() > MAX_BYTES) throw Refused("${file.name} is too large")
        return parse(file.readBytes(), file.name)
    }

    fun parse(bytes: ByteArray, name: String = "XML"): Document {
        if (bytes.size > MAX_BYTES) throw Refused("$name is too large")
        if (declaresEntities(bytes)) throw Refused("$name declares entities")
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        // Android's parser doesn't support every feature; the resolver blocks external access either way.
        for (feature in listOf(
            "http://xml.org/sax/features/external-general-entities",
            "http://xml.org/sax/features/external-parameter-entities",
            "http://apache.org/xml/features/nonvalidating/load-external-dtd",
        )) try { factory.setFeature(feature, false) } catch (_: Exception) {}
        val builder = factory.newDocumentBuilder()
        builder.setEntityResolver { _, _ -> InputSource(StringReader("")) }
        return builder.parse(ByteArrayInputStream(bytes))
    }

    /** An entity declaration anywhere in the file, in UTF-8 or UTF-16 (the encodings EPUB allows). */
    internal fun declaresEntities(bytes: ByteArray): Boolean {
        val utf16 = bytes.size >= 2 && ((bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()) ||
            (bytes[0] == 0xFF.toByte() && bytes[1] == 0xFE.toByte()) ||
            (bytes[0] == 0.toByte() && bytes[1] == '<'.code.toByte()) || (bytes[0] == '<'.code.toByte() && bytes[1] == 0.toByte()))
        val text = if (!utf16) String(bytes, Charsets.ISO_8859_1)
            else if (bytes[0] == 0xFF.toByte() || bytes[1] == 0.toByte()) String(bytes, Charsets.UTF_16LE) else String(bytes, Charsets.UTF_16BE)
        return text.contains("<!ENTITY")
    }
}
