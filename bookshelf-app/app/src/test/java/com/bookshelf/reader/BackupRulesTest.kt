package com.bookshelf.reader

import org.junit.Assert.*
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/** Auto Backup must leave out only the imported books: with them the app is
 * far over the 25 MB cloud limit and nothing at all is backed up, while the
 * reader's WebView storage (highlights, notes, bookmarks, positions), shelves
 * and preferences are small and can't be recreated. */
class BackupRulesTest {
    private val res = File("src/main/res/xml")

    private fun xml(file: File): Element =
        DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
            .newDocumentBuilder().parse(file).documentElement

    private fun rules(parent: Element): List<Triple<String, String, String>> =
        (0 until parent.childNodes.length).mapNotNull { parent.childNodes.item(it) as? Element }
            .map { Triple(it.tagName, it.getAttribute("domain"), it.getAttribute("path")) }

    private val booksOnly = listOf(Triple("exclude", "file", "books/"))

    @Test fun legacyRulesExcludeOnlyTheImportedBooks() {
        val root = xml(File(res, "backup_rules.xml"))
        assertEquals("full-backup-content", root.tagName)
        assertEquals(booksOnly, rules(root))
    }

    @Test fun cloudBackupExcludesOnlyTheImportedBooks() {
        val root = xml(File(res, "data_extraction_rules.xml"))
        assertEquals("data-extraction-rules", root.tagName)
        val sections = rules(root).map { it.first }
        assertEquals(listOf("cloud-backup"), sections)
        val cloud = root.getElementsByTagName("cloud-backup").item(0) as Element
        assertEquals(booksOnly, rules(cloud))
        // No device-transfer section: a phone-to-phone transfer has no size
        // limit and moves everything, books included.
        assertEquals(0, root.getElementsByTagName("device-transfer").length)
    }

    @Test fun theBooksFolderIsTheOneTheLibraryUses() {
        val repo = File("src/main/java/com/bookshelf/reader/BookRepository.kt").readText()
        assertTrue(repo.contains("""File(context.filesDir, "books")"""))
    }

    @Test fun manifestUsesBothRuleFiles() {
        val app = xml(File("src/main/AndroidManifest.xml")).getElementsByTagName("application").item(0) as Element
        val ns = "http://schemas.android.com/apk/res/android"
        assertEquals("true", app.getAttributeNS(ns, "allowBackup"))
        assertEquals("@xml/backup_rules", app.getAttributeNS(ns, "fullBackupContent"))
        assertEquals("@xml/data_extraction_rules", app.getAttributeNS(ns, "dataExtractionRules"))
    }
}
