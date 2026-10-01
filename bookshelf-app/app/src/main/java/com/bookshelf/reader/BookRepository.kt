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
)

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

/** user shelves (collections), stored in files/shelves.json */
class ShelfStore(context: Context) {
    private val file = File(context.filesDir, "shelves.json")

    fun all(): MutableList<Shelf> {
        if (!file.isFile) return mutableListOf()
        return try {
            val arr = JSONArray(file.readText())
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Shelf(o.getString("id"), o.getString("name"),
                    o.optJSONArray("books")?.let { b ->
                        (0 until b.length()).map { b.getString(it) }.toMutableList()
                    } ?: mutableListOf())
            }.toMutableList()
        } catch (e: Exception) { mutableListOf() }
    }

    fun save(shelves: List<Shelf>) {
        val arr = JSONArray()
        for (s in shelves) {
            arr.put(JSONObject()
                .put("id", s.id)
                .put("name", s.name)
                .put("books", JSONArray(s.books)))
        }
        file.writeText(arr.toString())
    }
}
