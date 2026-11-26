package com.bookshelf.reader

import java.io.File
import java.security.MessageDigest
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.w3c.dom.Document

internal class FontObfuscationTest {
    @get:Rule val tmp = TemporaryFolder()

    private val urn = "urn:uuid:7752fb31-2a15-4197-92d8-5d3cfb6a6544"
    private val adobeKey = hex("7752fb312a15419792d85d3cfb6a6544")

    private fun hex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    private fun font(tag: String, size: Int): ByteArray {
        val b = ByteArray(size) { ((it * 31 + 7) % 251).toByte() }
        if (tag == "sfnt") { b[0] = 0; b[1] = 1; b[2] = 0; b[3] = 0 } else tag.toByteArray(Charsets.ISO_8859_1).copyInto(b)
        return b
    }
    private fun scramble(b: ByteArray, key: ByteArray, n: Int) = b.copyOf().also { for (i in 0 until minOf(n, it.size)) it[i] = (it[i].toInt() xor key[i % key.size].toInt()).toByte() }

    private fun book(ids: String, uniqueRef: String, entries: List<Pair<String, String>>?): File {
        val dir = tmp.newFolder()
        File(dir, "content.opf").writeText("""<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="$uniqueRef">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">$ids</metadata></package>""")
        if (entries != null) File(dir, "META-INF").apply { mkdirs() }.resolve("encryption.xml").writeText(
            """<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">""" +
                entries.joinToString("") { (alg, uri) -> """<enc:EncryptedData><enc:EncryptionMethod Algorithm="$alg"/><enc:CipherData><enc:CipherReference URI="$uri"/></enc:CipherData></enc:EncryptedData>""" } +
                "</encryption>")
        return dir.canonicalFile
    }
    private fun opf(dir: File): Document = javax.xml.parsers.DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }.newDocumentBuilder().parse(File(dir, "content.opf"))
    private fun put(dir: File, rel: String, bytes: ByteArray) = File(dir, rel).apply { parentFile!!.mkdirs(); writeBytes(bytes) }.canonicalFile
    private fun served(dir: File, f: File): ByteArray? = FontObfuscation.plan(dir, opf(dir))[f.path]?.let { FontObfuscation.open(f, it) }?.use { it.readBytes() }

    @Test fun adobeFontWithUuidUniqueIdentifierIsUnscrambled() {
        val dir = book("""<dc:identifier id="uuid_id" opf:scheme="uuid">$urn</dc:identifier><dc:identifier opf:scheme="ISBN">9780345539847</dc:identifier>""", "uuid_id",
            listOf(FontObfuscation.ADOBE to "fonts/00001.otf"))
        val original = font("OTTO", 5000)
        val f = put(dir, "fonts/00001.otf", scramble(original, adobeKey, 1024))
        assertArrayEquals(original, served(dir, f))
    }

    @Test fun adobeUsesTheUrnUuidWhenTheUniqueIdentifierIsNotAUuid() {
        // The Fork, the Witch, and the Worm: unique id is a number; a bare calibre UUID comes first.
        val dir = book("""<dc:identifier id="uid">3925731485</dc:identifier><dc:identifier opf:scheme="calibre">28c32975-d6db-4a6c-a797-3a9a93e3eb30</dc:identifier>""" +
            """<dc:identifier opf:scheme="UUID">urn:uuid:aa8034d3-9297-412f-a812-45e92ac4039c</dc:identifier>""", "uid",
            listOf(FontObfuscation.ADOBE to "OEBPS/Fonts/font00118.otf"))
        val original = font("OTTO", 8392)
        val f = put(dir, "OEBPS/Fonts/font00118.otf", scramble(original, hex("aa8034d39297412fa81245e92ac4039c"), 1024))
        assertArrayEquals(original, served(dir, f))
    }

    @Test fun adobeFallsBackToABareUuidWhenItIsTheKey() {
        val dir = book("""<dc:identifier id="uid">3925731485</dc:identifier><dc:identifier opf:scheme="UUID">urn:uuid:aa8034d3-9297-412f-a812-45e92ac4039c</dc:identifier>""" +
            """<dc:identifier opf:scheme="calibre">28c32975-d6db-4a6c-a797-3a9a93e3eb30</dc:identifier>""", "uid", listOf(FontObfuscation.ADOBE to "f.otf"))
        val original = font("sfnt", 3000)
        val f = put(dir, "f.otf", scramble(original, hex("28c32975d6db4a6ca7973a9a93e3eb30"), 1024))
        assertArrayEquals(original, served(dir, f))
    }

    @Test fun idpfFontUsesSha1OfTheUniqueIdentifierWithoutWhitespace() {
        val dir = book("<dc:identifier id=\"uid\">\n  urn:isbn: 978 0 7475\t3269 9\n</dc:identifier>", "uid", listOf(FontObfuscation.IDPF to "OPS/fonts/Body.ttf"))
        val key = MessageDigest.getInstance("SHA-1").digest("urn:isbn:9780747532699".toByteArray())
        val original = font("sfnt", 4000)
        val f = put(dir, "OPS/fonts/Body.ttf", scramble(original, key, 1040))
        val got = served(dir, f)
        assertArrayEquals(original, got)
        assertEquals(1040, FontObfuscation.plan(dir, opf(dir))[f.path]!!.single().length)
    }

    @Test fun listedFontThatIsAlreadyPlainIsServedAsStored() {
        // Harry Potter enhanced edition: encryption.xml lists fonts that were never scrambled.
        val dir = book("""<dc:identifier id="uid">DBA01EB6-08B2-4F49-82FB-2B1E4155AF9C</dc:identifier>""", "uid",
            listOf(FontObfuscation.IDPF to "OPS/assets/fonts/A.otf", FontObfuscation.IDPF to "OPS/assets/fonts/B.ttf"))
        val a = put(dir, "OPS/assets/fonts/A.otf", font("OTTO", 2000))
        val b = put(dir, "OPS/assets/fonts/B.ttf", font("sfnt", 2000))
        assertNull(served(dir, a)); assertNull(served(dir, b))
    }

    @Test fun fontThatNoKeyTurnsIntoAFontIsServedAsStored() {
        val dir = book("""<dc:identifier id="u">$urn</dc:identifier>""", "u", listOf(FontObfuscation.ADOBE to "f.otf"))
        val f = put(dir, "f.otf", scramble(font("OTTO", 3000), hex("00112233445566778899aabbccddeeff"), 1024))
        assertNull(served(dir, f))
    }

    @Test fun fontShorterThanTheScrambledLengthIsUnscrambledWhole() {
        val dir = book("""<dc:identifier id="u">$urn</dc:identifier>""", "u", listOf(FontObfuscation.ADOBE to "f.otf"))
        val original = font("OTTO", 500)
        val f = put(dir, "f.otf", scramble(original, adobeKey, 1024))
        assertArrayEquals(original, served(dir, f))
    }

    @Test fun streamReportsTheWholeFileAndSupportsWebViewRanges() {
        val dir = book("""<dc:identifier id="u">$urn</dc:identifier>""", "u", listOf(FontObfuscation.ADOBE to "f.otf"))
        val original = font("OTTO", 70_000)
        val f = put(dir, "f.otf", scramble(original, adobeKey, 1024))
        val keys = FontObfuscation.plan(dir, opf(dir))[f.path]!!
        FontObfuscation.open(f, keys)!!.use { assertEquals(70_000, it.available()) }
        // WebView sizes with available(), skips to the range start and reads to the end.
        for ((start, end) in listOf(0L to 99L, 1000L to 1100L, 1023L to 1024L, 500L to 69_999L)) {
            ByteRanges.prefix(FontObfuscation.open(f, keys)!!, end).use { s ->
                var left = start; while (left > 0) left -= s.skip(left)
                assertArrayEquals("range $start-$end", original.copyOfRange(start.toInt(), end.toInt() + 1), s.readBytes())
            }
        }
        // Single-byte reads patch the head too.
        FontObfuscation.open(f, keys)!!.use { s -> assertEquals('O'.code, s.read()); assertEquals('T'.code, s.read()) }
    }

    @Test fun onlyObfuscationAlgorithmsAndSafePathsArePlanned() {
        val dir = book("""<dc:identifier id="u">$urn</dc:identifier>""", "u", listOf(
            "http://www.w3.org/2001/04/xmlenc#aes128-cbc" to "OEBPS/drm.xhtml",
            FontObfuscation.ADOBE to "../outside.otf",
            FontObfuscation.ADOBE to "fonts/My%20Font.otf"))
        val plan = FontObfuscation.plan(dir, opf(dir))
        assertEquals(setOf(File(dir, "fonts/My Font.otf").path), plan.keys)
    }

    @Test fun bookWithoutEncryptionXmlHasNoPlan() {
        val dir = book("""<dc:identifier id="u">$urn</dc:identifier>""", "u", null)
        assertTrue(FontObfuscation.plan(dir, opf(dir)).isEmpty())
    }

    @Test fun recognisesFontSignatures() {
        for (tag in listOf("OTTO", "true", "ttcf", "wOFF", "wOF2", "sfnt")) assertTrue(tag, FontObfuscation.isFont(font(tag, 8)))
        assertFalse(FontObfuscation.isFont("<?xm".toByteArray())); assertFalse(FontObfuscation.isFont(ByteArray(3)))
    }
}
