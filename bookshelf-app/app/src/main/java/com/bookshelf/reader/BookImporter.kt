package com.bookshelf.reader

import android.content.Context
import org.json.JSONObject
import org.w3c.dom.Document
import org.w3c.dom.Element
import java.io.File
import java.util.zip.ZipInputStream
import javax.xml.parsers.DocumentBuilderFactory

/** Imports unchanged EPUB content. Enhanced editions are converted separately. */
object BookImporter {
    private fun xml(file: File): Document {
        val factory = DocumentBuilderFactory.newInstance()
        factory.isNamespaceAware = true
        // Android's parser does not support every SAX feature. The resolver
        // independently blocks all external DTD/entity access.
        for (feature in listOf("http://xml.org/sax/features/external-general-entities", "http://xml.org/sax/features/external-parameter-entities")) {
            try { factory.setFeature(feature, false) } catch (_: javax.xml.parsers.ParserConfigurationException) { }
        }
        val builder = factory.newDocumentBuilder()
        builder.setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) }
        return builder.parse(file)
    }
    private fun elements(doc: Document, name: String): List<Element> {
        val nodes = doc.getElementsByTagNameNS("*", name)
        return (0 until nodes.length).map { nodes.item(it) as Element }
    }
    private fun within(root: File, relative: String): File {
        val target = File(root, relative).canonicalFile
        require(target.path.startsWith(root.canonicalPath + File.separator)) { "Invalid path in EPUB" }
        return target
    }
    fun import(context: Context, epub: File): String? {
        val books = File(context.filesDir, "books").apply { mkdirs() }
        val temp = File.createTempFile("epub-", "", context.cacheDir).apply { delete(); mkdir() }
        try {
            var bytes = 0L
            ZipInputStream(epub.inputStream().buffered()).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    val dest = within(temp, entry.name)
                    if (entry.isDirectory) { dest.mkdirs(); continue }
                    dest.parentFile?.mkdirs()
                    dest.outputStream().use { output ->
                        val buffer = ByteArray(65536)
                        while (true) {
                            val n = zip.read(buffer); if (n < 0) break
                            bytes += n
                            require(bytes <= 2L * 1024 * 1024 * 1024) { "EPUB exceeds 2 GB unpacked" }
                            output.write(buffer, 0, n)
                        }
                    }
                }
            }
            val container = within(temp, "META-INF/container.xml")
            if (!container.isFile) return null
            val path = elements(xml(container), "rootfile").firstOrNull()?.getAttribute("full-path") ?: return null
            val opfFile = within(temp, path)
            val opf = xml(opfFile)
            val title = elements(opf, "title").firstOrNull()?.textContent?.trim().orEmpty().ifBlank { epub.nameWithoutExtension }
            val author = elements(opf, "creator").firstOrNull()?.textContent?.trim().orEmpty()
            val slug = title.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').take(40).ifBlank { "book" }
            var id = slug; var suffix = 2
            while (File(books, id).exists()) id = "$slug-${suffix++}"
            val coverFile = EpubCover.find(temp, path)
            val coverPath = coverFile?.takeIf { it.isFile }?.let { EpubCover.relativePath(temp, it) }
            // Content revision: a fresh id per import. Imported content is
            // never modified in place, so the id doubles as the revision —
            // the reader trusts derived caches (word/page counts) only for
            // the revision they were computed from. ANY future in-place
            // replacement/update path must mint a new revision here, or
            // stale counts will be trusted for new content.
            val revision = java.util.UUID.randomUUID().toString()
            File(temp, "meta.json").writeText(JSONObject().put("id",id).put("title",title).put("author",author).put("opf",path).put("cover", coverPath).put("revision",revision).toString())
            val dest = File(books, id)
            if (!temp.renameTo(dest)) {
                try { temp.copyRecursively(dest, false) }
                catch (e: Exception) { dest.deleteRecursively(); throw e }
            }
            return id
        } finally { temp.deleteRecursively() }
    }
    fun importFromUri(context: Context, uri: android.net.Uri): String? {
        val temp = File.createTempFile("epub-import-", ".epub", context.cacheDir)
        try {
            context.contentResolver.openInputStream(uri)?.use { input -> temp.outputStream().use { input.copyTo(it) } } ?: return null
            return import(context, temp)
        } finally { temp.delete() }
    }
}
