package com.bookshelf.reader

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.file.Files

/** Resolve real, distinct files through the production URI boundary. */
class BookResourcePathsTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun file(root: File, name: String, text: String = name): File =
        File(root, name).apply { parentFile?.mkdirs(); writeText(text) }.canonicalFile

    @Test fun encodedSpacesAndRawSpacesResolveTheSameFile() {
        val root = tmp.newFolder("book")
        val expected = file(root, "chapters/part one.xhtml")
        assertEquals(expected, BookResourcePaths.resolve(root, root, "chapters/part%20one.xhtml"))
        assertEquals(expected, BookResourcePaths.resolve(root, root, "chapters/part one.xhtml"))
    }

    @Test fun literalAndEncodedPlusNeverBecomeSpaces() {
        val root = tmp.newFolder("book")
        val plus = file(root, "plus+name.asset", "PLUS")
        file(root, "plus name.asset", "SPACE")
        for (path in listOf("plus+name.asset", "plus%2Bname.asset", "plus%2bname.asset")) {
            assertEquals(plus, BookResourcePaths.resolve(root, root, path))
            assertEquals("PLUS", BookResourcePaths.resolve(root, root, path)?.readText())
        }
    }

    @Test fun literalPercentEscapesAreNotDecodedTwice() {
        val root = tmp.newFolder("book")
        file(root, "part one.asset", "SPACE")
        val literal = file(root, "part%20one.asset", "PERCENT")
        assertEquals(literal, BookResourcePaths.resolve(root, root, "part%2520one.asset"))
        assertEquals("PERCENT", BookResourcePaths.resolve(root, root, "part%2520one.asset")?.readText())
        val percentPlus = file(root, "part%2Bone.asset")
        assertEquals(percentPlus, BookResourcePaths.resolve(root, root, "part%252Bone.asset"))
    }

    @Test fun unicodeResolvesFromRawOrUtf8EscapedPaths() {
        val root = tmp.newFolder("book")
        val unicode = file(root, "हिन्दी-é-名.asset")
        assertEquals(unicode, BookResourcePaths.resolve(root, root, "हिन्दी-é-名.asset"))
        assertEquals(unicode, BookResourcePaths.resolve(root, root,
            "%E0%A4%B9%E0%A4%BF%E0%A4%A8%E0%A5%8D%E0%A4%A6%E0%A5%80-%C3%A9-%E5%90%8D.asset"))
    }

    @Test fun requestAndManifestBasesResolveToOneCanonicalFile() {
        val books = tmp.newFolder("books")
        val root = File(books, "book+id").apply { mkdir() }
        val opfDir = File(root, "OPS").apply { mkdir() }
        val image = file(root, "images/icon+%20é.asset")
        assertEquals(image, BookResourcePaths.resolve(root, books, "book+id/images/icon+%2520%C3%A9.asset"))
        assertEquals(image, BookResourcePaths.resolve(root, opfDir, "../images/icon%2B%2520%C3%A9.asset"))
    }

    @Test fun encodedTraversalCannotEscapeRootOrReachPrefixSibling() {
        val books = tmp.newFolder("books")
        val root = File(books, "book").apply { mkdir() }
        file(books, "book-sibling/secret.asset", "OUTSIDE")
        for (path in listOf("book/../book-sibling/secret.asset", "book/%2e%2e%2fbook-sibling/secret.asset",
            "book/%2E%2E%2Fbook-sibling%2Fsecret.asset", "book/dir/%2e%2e%2f%2e%2e%2fbook-sibling/secret.asset")) {
            assertNull(path, BookResourcePaths.resolve(root, books, path))
        }
        assertNull(BookResourcePaths.resolve(root, root, "../book-sibling/secret.asset"))
        assertNull(BookResourcePaths.resolve(root, root, "%2e%2e%2fbook-sibling/secret.asset"))
    }

    @Test fun escapedTraversalTextIsALiteralContainedFilename() {
        val root = tmp.newFolder("book")
        val literal = file(root, "safe/%2e%2e%2finside.asset", "LITERAL")
        assertEquals(literal, BookResourcePaths.resolve(root, root, "safe/%252e%252e%252finside.asset"))
        assertEquals("LITERAL", BookResourcePaths.resolve(root, root, "safe/%252e%252e%252finside.asset")?.readText())
    }

    @Test fun canonicalContainmentRejectsSymlinkEscapes() {
        val books = tmp.newFolder("books")
        val root = File(books, "book").apply { mkdir() }
        val outside = file(books, "secret.asset", "OUTSIDE")
        Files.createSymbolicLink(File(root, "shortcut.asset").toPath(), outside.toPath())
        assertNull(BookResourcePaths.resolve(root, root, "shortcut.asset"))
    }

    @Test fun malformedEscapesAndNulAreRejectedWithoutFallback() {
        val root = tmp.newFolder("book")
        for (path in listOf("bad%", "bad%2", "bad%ZZ", "bad%00.asset")) {
            assertNull(path, BookResourcePaths.resolve(root, root, path))
        }
        val literal = file(root, "valid%.asset")
        assertEquals(literal, BookResourcePaths.resolve(root, root, "valid%25.asset"))
    }
}
