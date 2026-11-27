package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.pow

class AppThemeTest {
    private fun luminance(color: Int): Double {
        fun channel(shift: Int): Double {
            val c = (color shr shift and 0xff) / 255.0
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }
    private fun contrast(a: Int, b: Int): Double {
        val (hi, lo) = listOf(luminance(a), luminance(b)).sortedDescending()
        return (hi + 0.05) / (lo + 0.05)
    }

    @Test fun classicKeepsEveryOriginalColour() {
        val c = AppTheme.classic
        // The values the screens used before themes existed.
        assertEquals(0xff14151d.toInt(), c.ground)
        assertEquals(0xfff8f1e8.toInt(), c.text)
        assertEquals(0xffa9acc3.toInt(), c.sub)
        assertEquals(0xffff9478.toInt(), c.accent)
        assertEquals(0xff93d5d5.toInt(), c.link)
        assertEquals(0xffff9478.toInt(), c.danger)
        assertEquals(c.ground, c.onAccent)
        assertEquals(c.ground, c.onLink)
        assertEquals(0xff252738.toInt(), c.bar)
        assertEquals(0xff242637.toInt(), c.card)
        assertNull(c.cardEdge)
        assertEquals(0xff343749.toInt(), c.control)
        assertEquals(0xff303246.toInt(), c.tile)
        assertEquals(0xff414458.toInt(), c.edge)
        assertEquals(0xff45485d.toInt(), c.choiceEdge)
        assertEquals(0xff53566d.toInt(), c.field)
        assertEquals(0xff666a80.toInt(), c.ring)
        assertEquals(0xff263d43.toInt(), c.picked)
        assertEquals(0xff20212c.toInt(), c.coverBlank)
        assertEquals(0x24ffffff, c.coverWash)
        assertEquals(0x36ffffff, c.track)
        assertEquals(0x24ffffff, c.ripple)
        assertEquals(0xff183b3d.toInt(), c.hero)
        assertEquals(listOf(0xff202e36.toInt(), 0xff302639.toInt()), c.stats)
        assertEquals(listOf(0xff292447.toInt(), 0xff352329.toInt(), 0xff302a20.toInt(), 0xff25313b.toInt()), c.tiles)
        assertNull(c.titleFont); assertNull(c.uiFont)
    }

    @Test fun unknownOrMissingIdsReadAsClassic() {
        assertSame(AppTheme.classic, AppTheme.byId(null))
        assertSame(AppTheme.classic, AppTheme.byId(""))
        assertSame(AppTheme.classic, AppTheme.byId("Ink"))
        assertSame(AppTheme.ink, AppTheme.byId(AppTheme.INK))
        assertSame(AppTheme.paper, AppTheme.byId(AppTheme.PAPER))
        assertEquals(listOf("classic", "ink", "paper"), AppTheme.all.map { it.id })
    }

    @Test fun textIsReadableOnEverySurfaceItSitsOn() {
        for (t in AppTheme.all) {
            for (fg in listOf(t.text, t.sub, t.quiet, t.link, t.danger))
                for (bg in listOf(t.ground, t.card, t.bar, t.hero, t.control, t.tile) + t.stats + t.tiles)
                    assertTrue("${t.id}: ${Integer.toHexString(fg)} on ${Integer.toHexString(bg)}", contrast(fg, bg) >= 4.5)
            assertTrue("${t.id}: inactive tabs", contrast(t.faint, t.ground) >= 4.5)
            assertTrue("${t.id}: on accent", contrast(t.onAccent, t.accent) >= 4.5)
            assertTrue("${t.id}: on link", contrast(t.onLink, t.link) >= 4.5)
            assertTrue("${t.id}: destructive button", contrast(t.onAccent, t.danger) >= 4.5)
        }
    }

    @Test fun inkAndPaperOutlinesAreVisible() {
        // Classic's outlines are kept as they were; the new themes meet 3:1.
        for (t in listOf(AppTheme.ink, AppTheme.paper)) {
            assertTrue(t.id, contrast(t.field, t.card) >= 3.0)
            assertTrue(t.id, contrast(t.ring, t.card) >= 3.0)
        }
    }

    @Test fun inkAndPaperLetCoversCarryTheColour() {
        for (t in listOf(AppTheme.ink, AppTheme.paper))
            assertEquals(t.id, setOf(t.hero), (t.stats + t.tiles).toSet())
    }

    @Test fun lightAndDarkMatchTheGround() {
        for (t in AppTheme.all) assertEquals(t.id, luminance(t.ground) < 0.2, t.dark)
    }

    @Test fun classicKeepsTheReaderInterfaceChoice() {
        // The values ReaderActivity used before themes existed.
        assertEquals(ReaderChrome("current", 0xff1c3254.toInt(), false), AppTheme.classic.readerChrome(false))
        assertEquals(ReaderChrome("original", 0xffffffff.toInt(), true), AppTheme.classic.readerChrome(true))
        for (original in listOf(false, true)) {
            assertEquals(ReaderChrome("ink", AppTheme.ink.ground, false), AppTheme.ink.readerChrome(original))
            assertEquals(ReaderChrome("paper", AppTheme.paper.ground, true), AppTheme.paper.readerChrome(original))
        }
    }

    private val engine = File("src/main/assets/engine")

    @Test fun readerPageKnowsEveryChrome() {
        val html = File(engine, "reader.html").readText()
        // "current" is the page's default; every other value must be named in its head script.
        for (t in AppTheme.all) for (original in listOf(false, true)) {
            val param = t.readerChrome(original).param
            if (param != "current") assertTrue(param, html.contains("\"$param\""))
        }
        assertTrue(html.contains("reader-app.css"))
        // The board layout script comes after the engine and its interface layer, which it rearranges.
        assertTrue(html.indexOf("reader-app.js") > html.indexOf("reader-ui.js"))
    }

    @Test fun boardLayoutLeavesClassicAlone() {
        val js = File(engine, "reader-app.js").readText()
        // It must stop at once without Ink's or Paper's data-app, so Classic's two interfaces never change.
        val guard = js.indexOf("if (app !== \"ink\" && app !== \"paper\") return;")
        assertTrue(guard > 0)
        assertTrue(guard < js.indexOf("document.createElement") && guard < js.indexOf("innerHTML"))
    }

    @Test fun readerThemeSheetUsesTheBundledFonts() {
        val css = File(engine, "reader-app.css").readText()
        val urls = Regex("""url\("([^"]+)"\)""").findAll(css).map { it.groupValues[1] }.toList()
        assertEquals(4, urls.size)
        for (url in urls) assertTrue(url, File(engine, url).canonicalFile.length() > 100_000)
    }

    @Test fun readerToolbarsMatchTheAppTheme() {
        val css = File(engine, "reader-app.css").readText()
        fun hex(color: Int) = "#%06X".format(color and 0xffffff)
        for (t in listOf(AppTheme.ink, AppTheme.paper)) {
            val block = Regex("""html\[data-app="${t.id}"\] \{([^}]*)\}""").find(css)!!.groupValues[1]
            fun token(name: String) = Regex("""--$name:\s*(#[0-9A-Fa-f]{6});""").find(block)!!.groupValues[1].uppercase()
            // The system bars sit right against the toolbars, so they must be the same colour.
            assertEquals(t.id, hex(t.readerChrome(false).bar), token("chrome-bg"))
            assertEquals(t.id, hex(t.text), token("chrome-fg"))
            assertEquals(t.id, hex(t.sub), token("chrome-muted"))
            assertEquals(t.id, hex(t.accent), token("chrome-accent"))
            // The selection bar's bin uses the theme's own danger colour, as the app's dialogs do.
            assertEquals(t.id, hex(t.danger), token("app-danger"))
        }
    }

    @Test fun selectionBarNeverGetsABlurredShadow() {
        // A blurred shadow on the bar drew a black rectangle on a Mi Pad 6 while a selection was resized
        // (verification/selection-shadow-2026-10-06.md). Rings and inset edges without blur are fine.
        for (name in listOf("reader.css", "reader-original.css", "reader-app.css")) {
            val css = File(engine, name).readText().replace(Regex("/\\*.*?\\*/", RegexOption.DOT_MATCHES_ALL), "")
            for (rule in Regex("([^{}]+)\\{([^{}]*)\\}").findAll(css)) {
                val selector = rule.groupValues[1]
                if (!selector.contains("#sel-bar") || selector.contains(".swatch")) continue
                val shadow = Regex("box-shadow:\\s*([^;]+);").find(rule.groupValues[2])?.groupValues?.get(1)?.trim() ?: continue
                assertEquals("$name: ${selector.trim()}", "none", shadow)
            }
        }
    }

    @Test fun engineCopiesMatchTheirSource() {
        // tools/build-reader.sh copies HP-Library into the app; the theme sheet travels with it.
        val source = File("../../HP-Library")
        for (name in listOf("reader.html", "reader-app.css", "reader-app.js", "reader.js", "reader.css", "reader-original.css"))
            assertTrue(name, File(source, name).readBytes().contentEquals(File(engine, name).readBytes()))
        // The White & green copy runs the same engine.
        assertTrue(File("../../original-theme/reader.js").readBytes().contentEquals(File(engine, "reader.js").readBytes()))
        assertTrue(File("../../original-theme/reader.css").readBytes().contentEquals(File(engine, "reader-original.css").readBytes()))
        val build = File("../../tools/build-reader.sh").readText()
        assertTrue(build.contains(" reader-app.css ") && build.contains(" reader-app.js "))
    }

    @Test fun everyFontFileIsBundledWithItsLicence() {
        val assets = File("src/main/assets")
        for (t in AppTheme.all) for (path in listOfNotNull(t.titleFont, t.uiFont, t.titleItalicFont)) {
            val font = File(assets, path)
            assertTrue(path, font.isFile && font.length() > 100_000)
            val family = font.name.substringBefore('.').substringBefore('-')
            assertTrue("$family licence", File(font.parentFile, "$family-OFL.txt").isFile)
        }
    }
}
