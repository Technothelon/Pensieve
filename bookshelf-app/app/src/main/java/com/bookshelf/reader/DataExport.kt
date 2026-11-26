package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.File
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Settings' Export data file (`pensieve.data`, version 1).
 *
 * It holds what can't be recreated from the EPUBs: for every library book,
 * its highlights, notes, bookmarks, reading place and per-book settings as
 * the reader stored them, its Library-card progress and when it was last
 * opened; and the shelves and annotation colours. App settings are left out,
 * and so are the books themselves.
 *
 * Each book is described, not just named by id: ids come from titles and
 * can differ between phones, so an import matches books by title, author,
 * the EPUB's unique identifier and a fingerprint of its package file. */
internal object DataExport {
    const val FORMAT = "pensieve.data"
    const val VERSION = 1
    const val MIME = "application/json"

    class Book(
        val id: String,
        val title: String,
        val author: String,
        val identifier: String,
        val fingerprint: String,
        val lastOpened: Long,
        val progress: JSONObject?,
    )

    class Summary(val books: Int, val highlights: Int, val notes: Int, val bookmarks: Int)

    /** The book's identity, read from its folder. A missing or unreadable
     * package file leaves identifier and fingerprint empty. */
    fun describe(meta: BookMeta, lastOpened: Long): Book {
        val dir = meta.dir.canonicalFile
        val opfPath = BookMetadata.read(File(dir, "meta.json"))?.optString("opf").orEmpty()
        val opf = opfPath.takeIf { it.isNotBlank() }?.let { File(dir, it).canonicalFile }
            ?.takeIf { it.isFile && it.path.startsWith(dir.path + File.separator) }
        val bytes = try { opf?.readBytes() } catch (_: Exception) { null }
        val identifier = try {
            opf?.let { FontObfuscation.identifiers(FontObfuscation.secureParse(it)) }
                ?.let { it.unique ?: it.all.firstOrNull() }
        } catch (_: Exception) { null }
        val progress = try {
            File(dir, "progress.json").takeIf { it.isFile }?.let { JSONObject(it.readText()) }
        } catch (_: Exception) { null }
        return Book(meta.id, meta.title, meta.author, identifier.orEmpty(),
            bytes?.let { "sha256:" + sha256(it) }.orEmpty(), lastOpened.coerceAtLeast(0), progress)
    }

    /** The script Settings runs in its storage page (annotation-store.html):
     * pending removals first, then every listed book's stored data. */
    fun script(ids: List<String>, removed: String): String {
        val pending = try { JSONArray(removed) } catch (_: Exception) { JSONArray() }
        return "JSON.stringify((()=>{try{return {ok:true,books:AnnotationTools.exportBookData(localStorage," +
            JSONArray(ids) + "," + pending + ")}}catch(_){return {ok:false}}})())"
    }

    /** The page's answer, as `evaluateJavascript` hands it over: book id to
     * (key suffix to stored value). Null if the page failed; only the books
     * asked for and string values are kept. */
    fun storage(answer: String?, ids: Set<String>): Map<String, Map<String, String>>? = try {
        val page = JSONObject(JSONTokener(answer ?: "").nextValue() as String)
        if (!page.optBoolean("ok")) null else {
            val books = page.getJSONObject("books")
            ids.associateWith { id ->
                val stored = books.optJSONObject(id)
                stored?.keys()?.asSequence()?.mapNotNull { k -> (stored.opt(k) as? String)?.let { k to it } }
                    ?.toMap(sortedMapOf()) ?: emptyMap()
            }
        }
    } catch (_: Exception) { null }

    fun build(
        books: List<Book>,
        storage: Map<String, Map<String, String>>,
        shelves: List<Shelf>,
        palette: String,
        exported: Long,
        appVersion: String,
    ): JSONObject {
        val ids = books.map { it.id }.toSet()
        return JSONObject()
            .put("format", FORMAT)
            .put("version", VERSION)
            .put("exported", utc(exported))
            .put("app", JSONObject().put("version", appVersion))
            .put("palette", JSONObject(palette))
            .put("shelves", JSONArray().apply {
                shelves.forEach { s ->
                    put(JSONObject().put("name", s.name)
                        .put("books", JSONArray(s.books.filter { it in ids }.distinct())))
                }
            })
            .put("books", JSONArray().apply {
                books.forEach { b ->
                    put(JSONObject()
                        .put("id", b.id)
                        .put("title", b.title)
                        .put("author", b.author)
                        .put("identifier", b.identifier)
                        .put("fingerprint", b.fingerprint)
                        .apply { if (b.lastOpened > 0) put("lastOpened", b.lastOpened) }
                        .apply { b.progress?.let { put("progress", it) } }
                        .put("storage", JSONObject().apply { storage[b.id]?.forEach { (k, v) -> put(k, v) } }))
                }
            })
    }

    fun summary(file: JSONObject): Summary {
        val books = file.getJSONArray("books")
        var highlights = 0; var notes = 0; var bookmarks = 0
        repeat(books.length()) { i ->
            val stored = books.getJSONObject(i).getJSONObject("storage")
            fun records(key: String) = try { JSONArray(stored.optString(key, "[]")) } catch (_: Exception) { JSONArray() }
            val h = records("highlights")
            highlights += h.length()
            repeat(h.length()) { j -> if (h.optJSONObject(j)?.optString("note").orEmpty().isNotBlank()) notes++ }
            bookmarks += records("bookmarks").length()
        }
        return Summary(books.length(), highlights, notes, bookmarks)
    }

    /** Suggested name, by the phone's local date: pensieve-data-2026-11-27.json. */
    fun fileName(time: Long, zone: TimeZone = TimeZone.getDefault()): String =
        "pensieve-data-" + SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply { timeZone = zone }.format(Date(time)) + ".json"

    private fun utc(time: Long): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(time))

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
