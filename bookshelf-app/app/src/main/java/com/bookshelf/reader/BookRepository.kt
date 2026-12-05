package com.bookshelf.reader

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class BookMeta(
    val id: String,
    val title: String,
    val author: String,
    val cover: File?,
    val dir: File,
    /** The imported content's revision (BookMetaRevision); "" for an older import. */
    val revision: String = "",
) {
    /** Names this book's cover picture in the Library's bitmap cache. A book imported
     * under a removed book's id can have the same cover path, but never its revision. */
    val coverKey: String? get() = cover?.let { it.absolutePath + "#" + revision }
}

/** Scans files/books/<id>/ for prepared (unpacked) epubs. */
class BookRepository internal constructor(private val booksDir: File) {
    constructor(context: Context) : this(File(context.filesDir, "books"))

    fun all(): List<BookMeta> {
        val dirs = booksDir.listFiles()?.filter { it.isDirectory } ?: return emptyList()
        return dirs.mapNotNull { dir ->
            val metaFile = File(dir, "meta.json")
            if (!metaFile.isFile) return@mapNotNull null
            try {
                val m = BookMetadata.read(metaFile) ?: return@mapNotNull null
                var cover = m.optString("cover").takeIf { it.isNotBlank() }?.let { File(dir, it).canonicalFile }
                    ?.takeIf { it.isFile && it.path.startsWith(dir.canonicalPath + File.separator) && EpubCover.isUsableRaster(it) }
                // Older imports retained the unpacked EPUB but never persisted its cover.
                if (cover == null) {
                    val repaired = EpubCover.find(dir, m.optString("opf"))
                    if (repaired != null) cover = repaired
                }
                // Android exposes the same private storage through /data/user/0
                // and /data/data. Persist a portable path, never a path between aliases.
                cover?.let { found ->
                    val relative = EpubCover.relativePath(dir, found)
                    if (m.optString("cover") != relative) {
                        // Reload under the shared writer's lock, changing only
                        // cover. A concurrent revision/title update must survive.
                        // Failed persistence still leaves this book and its
                        // discovered cover usable for the current scan.
                        BookMetadata.update(metaFile) { it.put("cover", relative) }
                    }
                }
                BookMeta(
                    id = dir.name,
                    title = m.optString("title", dir.name),
                    author = m.optString("author", ""),
                    cover = cover,
                    dir = dir,
                    revision = m.optString(BookMetaRevision.KEY),
                )
            } catch (e: Exception) {
                null
            }
        }.sortedBy { it.title }
    }

    fun find(id: String): BookMeta? = all().firstOrNull { it.id == id }

    fun delete(id: String): Boolean {
        return File(booksDir, id).deleteRecursively()
    }
}


data class Shelf(val id: String, var name: String, val books: MutableList<String>)

/** User shelves (collections), stored in files/shelves.json.
 *
 * Saves never truncate the live file: the new list goes to a synced
 * `shelves.json.tmp` that is renamed over it, so a crash, or a load running
 * at the same moment, sees the old list or the new one, never half of one.
 *
 * A file that exists but can't be read loads as no shelves, and is never
 * overwritten: the next save first renames it to
 * `shelves-unreadable-<time>.json`, so its bytes stay recoverable. */
class ShelfStore internal constructor(
    private val file: File,
    private val files: BookMetadata.AtomicFiles = BookMetadata.DiskFiles,
) {
    constructor(context: Context) : this(File(context.filesDir, "shelves.json"))

    private companion object { val lock = Any() }

    // Set when a load found the file but couldn't read it. The list the app
    // then holds doesn't contain the file's shelves, so the next save must
    // move the file aside even if it reads fine by then.
    @Volatile private var unreadableSeen = false

    fun all(): MutableList<Shelf> = synchronized(lock) {
        if (!file.exists()) return@synchronized mutableListOf()
        read() ?: run { unreadableSeen = true; mutableListOf() }
    }

    /** Returns false, leaving the file as it was, if the list couldn't be saved. */
    fun save(shelves: List<Shelf>): Boolean = synchronized(lock) {
        val staged = File(file.parentFile, file.name + ".tmp")
        try {
            if (file.exists() && (unreadableSeen || read() == null)) {
                val aside = File(file.parentFile, "shelves-unreadable-${System.currentTimeMillis()}.json")
                if (aside.exists() || !files.replace(file, aside)) return@synchronized false
            }
            unreadableSeen = false
            if (staged.exists() && !staged.delete()) return@synchronized false
            files.writeAndSync(staged, encode(shelves).toByteArray(Charsets.UTF_8))
            files.replace(staged, file)
        } catch (_: Exception) {
            false
        } finally {
            try { staged.delete() } catch (_: Exception) { }
        }
    }

    private fun read(): MutableList<Shelf>? = try {
        val arr = JSONArray(file.readText())
        (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Shelf(o.getString("id"), o.getString("name"),
                o.optJSONArray("books")?.let { b ->
                    (0 until b.length()).map { b.getString(it) }.toMutableList()
                } ?: mutableListOf())
        }.toMutableList()
    } catch (_: Exception) { null }

    private fun encode(shelves: List<Shelf>): String {
        val arr = JSONArray()
        for (s in shelves) {
            arr.put(JSONObject()
                .put("id", s.id)
                .put("name", s.name)
                .put("books", JSONArray(s.books)))
        }
        return arr.toString()
    }
}
