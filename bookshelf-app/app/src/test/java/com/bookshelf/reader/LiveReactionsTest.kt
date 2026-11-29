package com.bookshelf.reader

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Reactions are notes: tags, "Post to X" and the quote card in the note editor. The engine the app ships carries them. */
class LiveReactionsTest {
    private val engine = File("src/main/assets/engine")

    @Test fun theEngineShipsTheSplitterBeforeTheReader() {
        // The note editor calls window.XPost, so x-post.js has to be copied into the engine and loaded with reader.js.
        val splitter = File(engine, "x-post.js").readText()
        assertTrue(splitter.contains("root.XPost = api") && splitter.contains("function split("))
        val html = File(engine, "reader.html").readText()
        val splitterAt = html.indexOf("<script src=\"x-post.js\"></script>")
        assertTrue(splitterAt >= 0 && splitterAt < html.indexOf("<script src=\"reader.js\"></script>"))
        assertTrue(html.contains("id=\"note-tag-input\"") && html.contains("id=\"note-x\"") && html.contains("id=\"note-parts\""))
    }

    @Test fun theEngineShipsTheQuoteCardAndItsFonts() {
        // The note editor draws the card with window.QuoteCard, in fonts loaded from the engine's own fonts/ folder.
        val card = File(engine, "quote-card.js").readText()
        assertTrue(card.contains("root.QuoteCard = api") && card.contains("function brief("))
        val html = File(engine, "reader.html").readText()
        val cardAt = html.indexOf("<script src=\"quote-card.js\"></script>")
        assertTrue(cardAt >= 0 && cardAt < html.indexOf("<script src=\"reader.js\"></script>"))
        assertTrue(html.contains("id=\"note-card-canvas\"") && html.contains("id=\"note-card-shuffle\""))
        val fonts = Regex("""\["QC [^"]+", "([^"]+\.ttf)"""").findAll(card).map { it.groupValues[1] }.toList()
        assertTrue(fonts.toString(), fonts.size == 5)
        for (font in fonts) assertTrue(font, File(engine, "fonts/$font").isFile)
        // The rules look unknown words up with the dictionary bridge, by that name.
        val js = File(engine, "reader.js").readText()
        assertTrue(js.contains("NATIVE?.define?.(word)"))
        assertTrue(Regex("""@JavascriptInterface\s+fun define\(text: String\)""").containsMatchIn(File("src/main/java/com/bookshelf/reader/ReaderActivity.kt").readText()))
    }

    @Test fun theNoteEditorUsesBridgeMethodsTheAppHas() {
        // A JavaScript interface method is found by name only, so a rename on one side would fail silently.
        val js = File(engine, "reader.js").readText()
        val kotlin = File("src/main/java/com/bookshelf/reader/ReaderActivity.kt").readText()
        for (method in listOf("showKeyboard", "hideKeyboard")) {
            assertTrue(method, js.contains("NATIVE?.$method?.()"))
            assertTrue(method, Regex("""@JavascriptInterface\s+fun $method\(\)""").containsMatchIn(kotlin))
        }
    }
}
