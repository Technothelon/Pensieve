package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.Closeable
import java.io.File
import java.io.RandomAccessFile
import java.lang.ref.WeakReference
import java.nio.channels.ClosedChannelException

/**
 * Runs against the file the app downloads (Downloads.DICTIONARY), built from English Wiktionary;
 * app/build.gradle.kts fetches it for the tests.
 */
class OfflineDictionaryTest {
    private val file = File(System.getProperty("reader.dictionary") ?: error("run through Gradle, which fetches the dictionary"))
    private val dict by lazy { OfflineDictionary.open(file) }

    private fun card(selection: String) = dict.lookup(selection)?.let(::JSONObject)
    private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }
    private fun senses(e: JSONObject) = e.getJSONArray("s").let { s -> (0 until s.length()).map { s.getString(it) } }

    /** A dictionary whose file is owned by a Closeable nothing else holds. */
    private fun ownedDictionary(onClose: () -> Unit): Pair<OfflineDictionary, WeakReference<Closeable>> {
        val raf = RandomAccessFile(file, "r")
        val owner = Closeable { onClose(); raf.close() }
        return OfflineDictionary(OfflineDictionary.channelSource(owner, raf.channel, 0, raf.length())) to WeakReference(owner)
    }

    @Test fun theDictionaryKeepsWhatOwnsItsFileUntilClosed() {
        var closed = 0
        val (d, owner) = ownedDictionary { closed++ }
        repeat(5) { System.gc(); System.runFinalization(); Thread.sleep(20) }
        assertNotNull("the file's owner is still held", owner.get())
        assertEquals("swing", JSONObject(d.lookup("swung")!!).getJSONArray("forms").getJSONObject(0).getString("word"))
        assertEquals(0, closed)
        d.close()
        assertEquals(1, closed)
        try { d.lookup("swung"); fail("looked up after closing") } catch (_: ClosedChannelException) {}
    }

    @Test fun aDictionaryOpenedFromAFileCloses() {
        val d = OfflineDictionary.open(file)
        assertTrue(d.entries("swing") != null)
        d.close()
        try { d.entries("swing"); fail("looked up after closing") } catch (_: ClosedChannelException) {}
    }

    @Test fun theWholeOfEnglishWiktionaryIsThere() {
        assertTrue(dict.keyCount > 1_000_000)
        for (word in listOf("a", "the", "zymurgy", "blimey", "doomscrolling", "at sixes and sevens"))
            assertTrue(word, dict.entries(word) != null)
        assertNull(dict.entries("qqqzzx-not-a-word"))
        assertNull(dict.entries(""))
    }

    @Test fun anInflectionBringsItsBaseWord() {
        val c = card("swung")!!
        assertEquals("swung", c.getString("word"))
        assertTrue(senses(c.getJSONArray("entries").getJSONObject(0)).first().contains("past"))
        val forms = c.getJSONArray("forms").objects()
        assertEquals(listOf("swing"), forms.map { it.getString("word") })
        assertTrue(forms[0].getJSONArray("entries").length() > 0)
        // A word with a meaning of its own as well as an inflection keeps both.
        val p = card("petrified")!!
        assertTrue(p.getJSONArray("entries").objects().any { it.getString("p") == "adj" })
        assertEquals("petrify", p.getJSONArray("forms").getJSONObject(0).getString("word"))
    }

    @Test fun onlyInflectionsPointOn() {
        // Alternative spellings, dialect forms and initialisms say what they are; they are not followed.
        for (word in listOf("a", "blimey", "colour", "the"))
            assertEquals(word, 0, card(word)!!.getJSONArray("forms").length())
        // "saw" is the past of "see"; the initialism "SAW" brings nothing.
        assertEquals(listOf("see"), card("saw")!!.getJSONArray("forms").objects().map { it.getString("word") })
        assertEquals(listOf("leaf", "leave"), card("leaves")!!.getJSONArray("forms").objects().map { it.getString("word") })
    }

    @Test fun selectionsAreTidiedTheWayBooksPrintThem() {
        assertEquals("couldn't", card("couldn’t")!!.getJSONArray("entries").getJSONObject(0).getString("w"))
        assertEquals("Blimey", card("“Blimey!”")!!.getString("word"))
        assertEquals("Harry", card("Harry’s")!!.getString("word"))
        assertEquals("at sixes and sevens", card("at  sixes\nand sevens")!!.getString("word"))
        assertNull(card("   "))
        assertNull(card("Harry swung his legs up onto his bed and leaned back against his pillows, watching"))
    }

    @Test fun theSelectedLetterCaseComesFirst() {
        val upper = card("Muggle")!!.getJSONArray("entries").objects()
        assertEquals("Muggle", upper.first().getString("w"))
        assertTrue(senses(upper.first()).first().contains("magical"))
        assertEquals("muggle", card("muggle")!!.getJSONArray("entries").getJSONObject(0).getString("w"))
        // Letters and symbols go last, after the ordinary word.
        val a = card("a")!!.getJSONArray("entries").objects()
        assertEquals("a", a.first().getString("w"))
        assertTrue(a.dropWhile { it.getString("p") !in setOf("symbol", "character") }.all { it.getString("p") in setOf("symbol", "character") })
    }

    @Test fun sensesAreWholeAndCapped() {
        val prat = card("prat")!!.getJSONArray("entries").objects().flatMap(::senses)
        assertTrue(prat.toString(), prat.any { it.contains("fool", ignoreCase = true) })
        for (word in listOf("set", "run", "the", "take"))
            for (e in card(word)!!.getJSONArray("entries").objects()) {
                val s = senses(e)
                assertTrue(word, s.size in 1..12)
                assertTrue(word, s.none { it.startsWith("...") || it.startsWith("…") || it.length > 320 })
            }
    }

    @Test fun lookupsAreQuick() {
        val words = listOf("swung", "glinting", "pillows", "petrified", "Muggle", "blimey", "couldn’t", "tower", "moon", "dead")
        dict.lookup("warm up")
        val start = System.nanoTime()
        repeat(5) { for (w in words) dict.lookup(w) }
        val perLookupMs = (System.nanoTime() - start) / 1e6 / (5 * words.size)
        assertTrue("$perLookupMs ms", perLookupMs < 25)
    }

    @Test fun theDictionaryCarriesItsLicence() {
        val licence = File("../../licenses/Offline-dictionary.txt").readText()
        assertTrue(licence.contains("CC BY-SA 4.0") && licence.contains("Wiktionary"))
        assertTrue(File("src/main/assets/engine/reader.html").readText().contains("Definitions from Wiktionary, CC BY-SA 4.0"))
    }

    @Test fun theAppDownloadsTheFileTheTestsRead() {
        val part = Downloads.DICTIONARY.parts.single()
        val build = File("build.gradle.kts").readText()
        assertTrue("the build fetches the app's file", build.contains(part.url) && build.contains(part.sha256))
        assertEquals(part.bytes, file.length())
        assertFalse("the APK doesn't carry it", File("src/main/assets/dictionary/en-wiktionary.dict").exists())
        assertTrue(File("src/main/AndroidManifest.xml").readText().contains("android.permission.ACCESS_NETWORK_STATE"))
        assertFalse(file.length() > 60_000_000)
    }
}
