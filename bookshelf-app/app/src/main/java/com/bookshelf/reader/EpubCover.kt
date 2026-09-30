package com.bookshelf.reader

import org.w3c.dom.Document
import org.w3c.dom.Element
import java.io.File
import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import javax.xml.parsers.DocumentBuilderFactory

/** Finds an EPUB's authored cover without guessing from an arbitrary image. */
object EpubCover {
    private val raster = setOf("jpg", "jpeg", "png", "webp", "gif", "bmp")

    private fun xml(file: File): Document {
        val f = DocumentBuilderFactory.newInstance().apply {
            isNamespaceAware = true
            try { setFeature("http://xml.org/sax/features/external-general-entities", false) } catch (_: Exception) { }
            try { setFeature("http://xml.org/sax/features/external-parameter-entities", false) } catch (_: Exception) { }
            try { setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false) } catch (_: Exception) { }
        }
        return f.newDocumentBuilder().apply {
            setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) }
        }.parse(file)
    }

    private fun elements(doc: Document, name: String): List<Element> {
        val n = doc.getElementsByTagNameNS("*", name)
        return (0 until n.length).mapNotNull { n.item(it) as? Element }
    }

    private fun inside(root: File, uri: URI): File? = try {
        val f = File(uri).canonicalFile
        if (f.path == root.canonicalPath || f.path.startsWith(root.canonicalPath + File.separator)) f else null
    } catch (_: Exception) { null }

    private fun resolve(root: File, base: File, href: String): File? {
        if (href.isBlank()) return null
        return try {
            val path = href.substringBefore('#').substringBefore('?')
            // EPUB hrefs are URI escaped, while a few real books contain raw spaces.
            val decoded = URLDecoder.decode(path.replace("+", "%2B"), StandardCharsets.UTF_8.name())
            inside(root, File(base.parentFile, decoded).toURI())
        } catch (_: Exception) { null }
    }

    private fun href(e: Element): String = e.getAttribute("href")
        .ifBlank { e.getAttributeNS("http://www.w3.org/1999/xlink", "href") }
        .ifBlank { e.getAttribute("src") }
    private fun imageRefs(file: File): List<Element> = try {
        val d = xml(file)
        elements(d, "image") + elements(d, "img")
    } catch (_: Exception) { emptyList() }
    private fun isRaster(file: File) = file.isFile &&
        (file.extension.lowercase() in raster || file.name.equals("iTunesArtwork", true))

    fun isUsableRaster(file: File): Boolean = isRaster(file)

    fun relativePath(root: File, file: File): String = file.canonicalFile.relativeTo(root.canonicalFile).invariantSeparatorsPath

    /** Returns the raster cover asset, including a raster referenced by an SVG wrapper. */
    fun find(root: File, opfPath: String): File? {
        val rootCanon = root.canonicalFile
        var opf = resolve(rootCanon, File(rootCanon, "placeholder"), opfPath)
        if (opf == null || !opf.isFile) {
            val container = File(rootCanon, "META-INF/container.xml")
            opf = try {
                elements(xml(container), "rootfile").asSequence()
                    .mapNotNull { resolve(rootCanon, File(rootCanon, "placeholder"), it.getAttribute("full-path")) }
                    .firstOrNull { it.isFile }
            } catch (_: Exception) { null }
        }
        if (opf == null || !opf.isFile) {
            return rootCanon.walkTopDown().filter { isRaster(it) }.firstOrNull {
                it.nameWithoutExtension.equals("cover", true) ||
                    it.nameWithoutExtension.equals("front-cover", true) ||
                    it.name.equals("iTunesArtwork", true)
            }
        }
        val doc = try { xml(opf) } catch (_: Exception) { return null }
        val items = elements(doc, "item")
        val byId = items.associateBy { it.getAttribute("id") }
        val legacyId = elements(doc, "meta").firstOrNull { it.getAttribute("name").equals("cover", true) }
            ?.getAttribute("content")
        val ordered = buildList {
            items.firstOrNull { it.getAttribute("properties").split(Regex("\\s+")).any { p -> p.equals("cover-image", true) } }?.let(::add)
            byId[legacyId]?.let(::add)
        }.distinct()
        for (item in ordered) {
            val file = resolve(rootCanon, opf, item.getAttribute("href")) ?: continue
            if (isRaster(file)) return file
            if (file.extension.equals("svg", true) || file.extension.equals("xhtml", true) || file.extension.equals("html", true)) {
                imageRefs(file).asSequence().mapNotNull { resolve(rootCanon, file, href(it)) }.firstOrNull(::isRaster)?.let { return it }
            }
        }
        // EPUB2 guide cover references often point at a titlepage XHTML file.
        for (ref in elements(doc, "reference").filter { it.getAttribute("type").equals("cover", true) }) {
            val page = resolve(rootCanon, opf, ref.getAttribute("href")) ?: continue
            if (isRaster(page)) return page
            imageRefs(page).asSequence().mapNotNull { resolve(rootCanon, page, href(it)) }.firstOrNull(::isRaster)?.let { return it }
        }
        // Filename fallback is deliberately limited to explicit cover names.
        return rootCanon.walkTopDown().filter { isRaster(it) }.firstOrNull {
            it.nameWithoutExtension.equals("cover", true) ||
                it.nameWithoutExtension.equals("front-cover", true) ||
                it.name.equals("iTunesArtwork", true)
        }
    }
}
