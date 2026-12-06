package com.bookshelf.reader

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ReaderBridgeTest {
    /**
     * Every chapter's own scripts can call the reader's bridge too, so a method nothing in the
     * reader calls is only surface. (The old search() read every chapter file while the page
     * waited; the reader searches in the page.)
     */
    @Test fun everyBridgeMethodIsCalledByTheReader() {
        val kotlin = File("src/main/java/com/bookshelf/reader/ReaderActivity.kt").readText()
        val methods = Regex("""@JavascriptInterface\s+fun (\w+)\(""").findAll(kotlin).map { it.groupValues[1] }.toList()
        assertTrue("the bridge's methods were found", methods.size > 10)
        val engine = File("src/main/assets/engine").walkTopDown().filter { it.extension in setOf("js", "html") }
            .joinToString("\n") { it.readText() }
        val called = Regex("""\b(?:NATIVE|BookshelfNative|native)\??\.(\w+)""").findAll(engine).map { it.groupValues[1] }.toSet()
        assertEquals("bridge methods the reader never calls", emptyList<String>(), methods.filter { it !in called })
    }
}
