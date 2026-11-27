package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.net.URI
import java.net.URLDecoder

class WebSearchTest {
    @Test fun thePassageBecomesOneGoogleQuery() {
        assertEquals(
            "https://www.google.com/search?q=They+couldn%E2%80%99t+agree+on+a+well-known+answer+%26+%E2%80%9Cmore%E2%80%9D",
            WebSearch.googleUrl("  They couldn’t agree on a well-known answer & “more”  ")
        )
    }

    @Test fun theTextCannotChangeWhereTheSearchGoes() {
        val text = "a&q=b#frag https://evil.example/?x=1"
        val uri = URI(WebSearch.googleUrl(text))
        assertEquals("https", uri.scheme)
        assertEquals("www.google.com", uri.host)
        assertEquals("/search", uri.path)
        assertNull(uri.rawFragment)
        val params = uri.rawQuery.split("&")
        assertEquals(1, params.size)
        assertEquals(text, URLDecoder.decode(params[0].removePrefix("q="), "UTF-8"))
    }

    @Test fun thePageAndTheAppUseTheSameBridgeName() {
        // A JavaScript interface method is found by name only, so a rename on one side would fail silently.
        val js = File("src/main/assets/engine/reader.js").readText()
        val kotlin = File("src/main/java/com/bookshelf/reader/ReaderActivity.kt").readText()
        assertTrue(js.contains("NATIVE.searchWeb(query)"))
        assertTrue(Regex("""@JavascriptInterface\s+fun searchWeb\(text: String\)""").containsMatchIn(kotlin))
        assertTrue(File("src/main/assets/engine/reader.html").readText().contains("data-selact=\"google\""))
    }
}
