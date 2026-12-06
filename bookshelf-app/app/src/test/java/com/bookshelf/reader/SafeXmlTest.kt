package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.w3c.dom.Element
import java.io.File
import java.io.RandomAccessFile
import java.nio.charset.Charset

class SafeXmlTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun file(text: String, charset: Charset = Charsets.UTF_8): File = tmp.newFile().apply { writeBytes(text.toByteArray(charset)) }
    private fun refused(f: File, why: String) { try { SafeXml.parse(f); fail("parsed: $why") } catch (_: SafeXml.Refused) {} }
    private fun refusedBy(parse: (File) -> Any, f: File) { try { parse(f); fail("parsed") } catch (_: SafeXml.Refused) {} }

    @Test fun aBooksXmlIsRead() {
        val doc = SafeXml.parse(file("""<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>"""))
        assertEquals("OEBPS/content.opf", (doc.getElementsByTagNameNS("*", "rootfile").item(0) as Element).getAttribute("full-path"))
        // A doctype with no entities, as older EPUB 2 package files have, is fine; the DTD isn't fetched.
        val opf = SafeXml.parse(file("""<?xml version="1.0"?><!DOCTYPE package PUBLIC "+//ISBN 0-9673008-1-9//DTD OEB 1.2 Package//EN" "http://openebook.org/dtds/oeb-1.2/oebpkg12.dtd"><package><metadata>Title</metadata></package>"""))
        assertEquals("Title", opf.documentElement.textContent)
        // UTF-16, which EPUB allows.
        assertEquals("text", SafeXml.parse(file("""<?xml version="1.0" encoding="UTF-16"?><c>text</c>""", Charsets.UTF_16)).documentElement.textContent)
    }

    @Test fun nestedEntitiesAreRefused() {
        val laughs = buildString {
            append("<?xml version=\"1.0\"?><!DOCTYPE lolz [<!ENTITY lol0 \"lol\">")
            for (i in 1..9) append("<!ENTITY lol$i \"${"&lol${i - 1};".repeat(10)}\">")
            append("]><container>&lol9;</container>")
        }
        refused(file(laughs), "UTF-8")
        refused(file(laughs.replace("version=\"1.0\"", "version=\"1.0\" encoding=\"UTF-16\""), Charsets.UTF_16), "UTF-16 with a byte order mark")
        refused(file(laughs, Charsets.UTF_16BE), "UTF-16BE")
        refused(file(laughs, Charsets.UTF_16LE), "UTF-16LE")
    }

    @Test fun externalEntitiesAreNeverRead() {
        val secret = tmp.newFile("secret.txt").apply { writeText("SECRET") }
        refused(file("""<?xml version="1.0"?><!DOCTYPE c [<!ENTITY x SYSTEM "${secret.toURI()}">]><c>&x;</c>"""), "an external entity")
        // A doctype that points at a file is not read either.
        assertEquals("text", SafeXml.parse(file("""<?xml version="1.0"?><!DOCTYPE c SYSTEM "${secret.toURI()}"><c>text</c>""")).documentElement.textContent)
    }

    @Test fun everyBookXmlParseGoesThroughSafeXml() {
        val others = File("src/main/java").walkTopDown()
            .filter { it.extension == "kt" && it.name != "SafeXml.kt" && it.readText().contains("DocumentBuilderFactory") }
            .map { it.name }.sorted().toList()
        assertEquals("files with their own XML parser", emptyList<String>(), others)
        // encryption.xml, read for scrambled fonts, goes through it too.
        refusedBy({ FontObfuscation.secureParse(it) }, file("""<?xml version="1.0"?><!DOCTYPE e [<!ENTITY a "x"><!ENTITY b "&a;&a;&a;">]><encryption>&b;</encryption>"""))
    }

    @Test fun aHugeFileIsRefused() {
        val big = tmp.newFile("big.xml")
        RandomAccessFile(big, "rw").use { it.setLength(SafeXml.MAX_BYTES + 1) }
        refused(big, "over the size limit")
    }
}
