package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.File
import java.util.Locale

/** Settings' Import data: reads a `pensieve.data` file (see [DataExport]) and
 * plans how it merges into this phone. Import only adds: highlights and
 * bookmarks the phone doesn't have, colours, shelves and shelf entries, and
 * for a book never opened here its reading place, settings and progress.
 * Conflicting highlights are the user's choice; nothing is deleted.
 *
 * Books are matched by the package-file fingerprint, so only the same edition
 * of a book in this library takes its data. Other editions, books not in the
 * library and ambiguous matches are listed and skipped. The storage part of
 * the merge runs in the engine (`AnnotationTools.importPlan`). */
internal object DataImport {
    const val MAX_BYTES = 32 * 1024 * 1024

    class Invalid(message: String) : Exception(message)

    class FileBook(
        val id: String,
        val title: String,
        val author: String,
        val identifier: String,
        val fingerprint: String,
        val lastOpened: Long,
        val progress: JSONObject?,
        val storage: JSONObject,
    )

    class FileShelf(val name: String, val books: List<String>)

    class FileData(val exported: String, val palette: JSONObject, val shelves: List<FileShelf>, val books: List<FileBook>)

    private const val NOT_PENSIEVE = "This isn't a Pensieve data file."

    /** The whole file is checked before anything is planned or written. */
    fun parse(text: String): FileData {
        val root = try { JSONTokener(text).nextValue() as? JSONObject } catch (_: Exception) { null }
            ?: throw Invalid(NOT_PENSIEVE)
        if (root.opt("format") != DataExport.FORMAT) throw Invalid(NOT_PENSIEVE)
        val version = root.opt("version") as? Int ?: throw Invalid(NOT_PENSIEVE)
        if (version > DataExport.VERSION) throw Invalid("This file was made by a newer version of Pensieve.")
        if (version != DataExport.VERSION) throw Invalid(NOT_PENSIEVE)
        val palette = try { AnnotationPalette.validated(root.getJSONObject("palette").toString()) }
            catch (_: Exception) { throw Invalid("The file's annotation colours are not valid.") }
        val list = root.optJSONArray("books") ?: throw Invalid(NOT_PENSIEVE)
        if (list.length() > 10000) throw Invalid("The file lists too many books.")
        val seen = mutableSetOf<String>()
        val books = (0 until list.length()).map { i ->
            val b = list.optJSONObject(i) ?: throw Invalid("Book ${i + 1} in the file is not valid.")
            fun text(key: String) = b.opt(key) as? String ?: throw Invalid("Book ${i + 1} in the file is not valid.")
            val title = text("title")
            val id = text("id")
            if (id.isEmpty() || id.length > 200 || ':' in id || !seen.add(id)) throw Invalid("“$title” in the file is not valid.")
            val storage = b.optJSONObject("storage") ?: throw Invalid("“$title” in the file is not valid.")
            for (key in storage.keys()) {
                if (key.isEmpty() || key.length > 300 || key.any { it < ' ' } || storage.opt(key) !is String)
                    throw Invalid("“$title” has saved data that is not valid.")
            }
            val opened = b.opt("lastOpened")
            val lastOpened = when (opened) { null -> 0L; is Number -> opened.toLong().coerceAtLeast(0); else -> throw Invalid("“$title” in the file is not valid.") }
            val progress = when (val p = b.opt("progress")) { null -> null; is JSONObject -> p; else -> throw Invalid("“$title” in the file is not valid.") }
            FileBook(id, title, text("author"), text("identifier"), text("fingerprint"), lastOpened, progress, storage)
        }
        val shelfList = root.optJSONArray("shelves") ?: JSONArray()
        val shelves = (0 until shelfList.length()).map { i ->
            val s = shelfList.optJSONObject(i) ?: throw Invalid("Shelf ${i + 1} in the file is not valid.")
            val name = (s.opt("name") as? String)?.trim().orEmpty()
            val ids = s.optJSONArray("books")
            if (name.isEmpty() || name.length > 200 || ids == null) throw Invalid("Shelf ${i + 1} in the file is not valid.")
            FileShelf(name, (0 until ids.length()).map { ids.opt(it) as? String ?: throw Invalid("Shelf “$name” in the file is not valid.") })
        }
        return FileData(root.opt("exported") as? String ?: "", palette, shelves, books)
    }

    /** SAME and OTHER_EDITION are imported; the rest are listed as skipped.
     * OWN_EDITION_TOO: another edition of a book whose own edition is also in
     * the file (that one is imported instead; user decision). ANOTHER_COPY:
     * another file book takes the same library book. */
    enum class Kind { SAME, OTHER_EDITION, MISSING, AMBIGUOUS, OWN_EDITION_TOO, ANOTHER_COPY }

    class Match(val book: FileBook, val kind: Kind, val target: DataExport.Book?)

    private fun norm(s: String) = s.lowercase(Locale.ROOT).replace(Regex("\\s+"), " ").trim()

    /** Same edition: the same package-file fingerprint. Another edition: no
     * fingerprint match, but the same identifier (preferred) or the same title
     * and author. Two library books matching equally: the one with the same id,
     * otherwise skipped as ambiguous. Each library book takes at most one file
     * book: its own edition if the file has it, otherwise the one with the
     * same id, otherwise none of them. */
    fun match(books: List<FileBook>, library: List<DataExport.Book>): List<Match> {
        fun pick(fb: FileBook, found: List<DataExport.Book>, kind: Kind) = when (found.size) {
            0 -> null
            1 -> Match(fb, kind, found[0])
            else -> found.firstOrNull { it.id == fb.id }?.let { Match(fb, kind, it) } ?: Match(fb, Kind.AMBIGUOUS, null)
        }
        val first = books.map { fb ->
            pick(fb, if (fb.fingerprint.isBlank()) emptyList() else library.filter { it.fingerprint == fb.fingerprint }, Kind.SAME)
                ?: pick(fb, library.filter { fb.identifier.isNotBlank() && it.identifier == fb.identifier }
                    .ifEmpty { library.filter { norm(it.title) == norm(fb.title) && norm(it.author) == norm(fb.author) } }, Kind.OTHER_EDITION)
                ?: Match(fb, Kind.MISSING, null)
        }
        fun keeps(m: Match, group: List<Match>) = group.size == 1 || m.book.id == m.target!!.id
        val sameBy = first.filter { it.kind == Kind.SAME }.groupBy { it.target!!.id }
        val resolved = first.map { m ->
            if (m.kind == Kind.SAME && !keeps(m, sameBy.getValue(m.target!!.id))) Match(m.book, Kind.ANOTHER_COPY, null) else m
        }
        val own = resolved.filter { it.kind == Kind.SAME }.map { it.target!!.id }.toSet()
        val otherBy = resolved.filter { it.kind == Kind.OTHER_EDITION && it.target!!.id !in own }.groupBy { it.target!!.id }
        return resolved.map { m ->
            when {
                m.kind != Kind.OTHER_EDITION -> m
                m.target!!.id in own -> Match(m.book, Kind.OWN_EDITION_TOO, m.target)
                keeps(m, otherBy.getValue(m.target.id)) -> m
                else -> Match(m.book, Kind.ANOTHER_COPY, null)
            }
        }
    }

    class Colours(val map: Map<String, String>, val palette: String?, val added: List<String>)

    /** Maps each file colour to one on this phone, adding the missing ones.
     * The phone's colour wins when the id exists; otherwise one with the same
     * hex is used. A colour removed here follows this phone's choice when its
     * highlights were moved; when they were deleted, the colour is added back
     * under a new id so imported highlights are kept (user decision). */
    fun colours(phone: String, file: JSONObject, newId: () -> String): Colours {
        val current = AnnotationPalette.validated(phone)
        val colors = current.getJSONArray("colors")
        val rules = current.getJSONObject("rules")
        val byId = LinkedHashMap<String, JSONObject>()
        repeat(colors.length()) { byId[colors.getJSONObject(it).getString("id")] = colors.getJSONObject(it) }
        val map = LinkedHashMap<String, String>()
        val added = mutableListOf<String>()
        val incoming = file.getJSONArray("colors")
        repeat(incoming.length()) { i ->
            val c = incoming.getJSONObject(i)
            val id = c.getString("id")
            val hex = c.getString("hex").lowercase(Locale.ROOT)
            map[id] = when {
                id in byId -> id
                rules.has(id) && !rules.isNull(id) -> rules.getString(id)
                else -> byId.values.firstOrNull { it.getString("hex").equals(hex, true) }?.getString("id") ?: run {
                    val target = if (rules.has(id)) newId() else id
                    val entry = JSONObject().put("id", target).put("name", c.getString("name")).put("hex", hex)
                    colors.put(entry); byId[target] = entry; added += target
                    target
                }
            }
        }
        if (colors.length() > 64) throw Invalid("Importing would need more than 64 annotation colours.")
        return Colours(map, if (added.isEmpty()) null else AnnotationPalette.validated(current.toString()).toString(), added)
    }

    /** The engine's input: the matched books under their ids on this phone;
     * other editions are marked, except those whose text here couldn't be read. */
    fun planInput(matches: List<Match>, file: FileData, colours: Colours, removed: String, choices: Collection<String>,
                  unread: Set<String> = emptySet()): JSONObject =
        JSONObject()
            .put("removed", try { JSONArray(removed) } catch (_: Exception) { JSONArray() })
            .put("palette", file.palette)
            .put("colours", JSONObject(colours.map as Map<*, *>))
            .put("choices", JSONArray(choices.toList()))
            .put("books", JSONArray().apply {
                matches.filter { it.kind == Kind.SAME || (it.kind == Kind.OTHER_EDITION && it.target!!.id !in unread) }.forEach { m ->
                    put(JSONObject().put("id", m.target!!.id).put("title", m.target.title).put("storage", m.book.storage)
                        .apply { if (m.kind == Kind.OTHER_EDITION) put("edition", "other") })
                }
            })

    private fun wrap(call: String) =
        "JSON.stringify((()=>{try{return $call}catch(e){return {ok:false,error:String(e&&e.message||e)}}})())"

    fun planScript(input: JSONObject) = wrap("AnnotationTools.importPlan(localStorage,JSON.parse(${JSONObject.quote(input.toString())}),window.BookContent?BookContent.editions:{})")
    fun applyScript(writes: JSONArray) = wrap("AnnotationTools.applyImport(localStorage,JSON.parse(${JSONObject.quote(writes.toString())}))")
    fun undoScript(storage: JSONObject) = wrap("AnnotationTools.undoImport(localStorage,JSON.parse(${JSONObject.quote(storage.toString())}))")

    /** Starts reading these library books' text (other editions) in the
     * storage page, or reports how far it got: run again until none is
     * "reading". Books already read in this import aren't read again. */
    fun editionsScript(ids: JSONArray) = wrap("BookContent.readEditions(JSON.parse(${JSONObject.quote(ids.toString())}),'../../book/')")
    fun forgetEditionsScript() = wrap("BookContent.forgetEditions()")

    /** Library ids of other-edition books whose file data has highlights to place. */
    fun editionIds(matches: List<Match>): List<String> =
        matches.filter { it.kind == Kind.OTHER_EDITION && it.book.storage.has("highlights") }.map { it.target!!.id }.distinct()

    /** The engine's answer as `evaluateJavascript` hands it over; null if none. */
    fun answer(raw: String?): JSONObject? = try {
        JSONObject(JSONTokener(raw ?: "").nextValue() as String)
    } catch (_: Exception) { null }

    class ShelfPlan(val shelves: List<Shelf>, val created: List<String>, val added: List<Pair<String, String>>) {
        val changed get() = created.isNotEmpty() || added.isNotEmpty()
    }

    /** Shelves merge by name (ignoring case); missing ones are created. Books
     * matched here are added, other editions too (user decision); nothing is
     * removed. `ids` maps file book ids to library ids. */
    fun shelves(phone: List<Shelf>, file: List<FileShelf>, ids: Map<String, String>, now: Long): ShelfPlan {
        val result = phone.map { Shelf(it.id, it.name, it.books.toMutableList()) }.toMutableList()
        val created = mutableListOf<String>()
        val added = mutableListOf<Pair<String, String>>()
        var next = now
        for (fs in file) {
            var shelf = result.firstOrNull { it.name.trim().equals(fs.name, ignoreCase = true) }
            if (shelf == null) {
                while (result.any { it.id == "s$next" }) next++
                shelf = Shelf("s${next++}", fs.name, mutableListOf())
                result += shelf; created += shelf.id
            }
            for (b in fs.books.mapNotNull { ids[it] }.distinct()) if (b !in shelf.books) { shelf.books += b; added += shelf.id to b }
        }
        return ShelfPlan(result, created, added)
    }

    /** Undo: takes out the shelf entries the import added, then the shelves it
     * created if they are empty. Anything added since stays. */
    /** What an Undo still has to do after its storage step ran: the shelves, if
     * they couldn't be saved, and the Library progress files that couldn't be
     * deleted. The storage step is emptied, so a retry doesn't run it again, and
     * [kept] (changed-since items already counted) carries over. Null when
     * nothing is left. */
    fun undoLeft(record: JSONObject, shelvesFailed: Boolean, progressLeft: List<JSONObject>, kept: Int): JSONObject? {
        if (!shelvesFailed && progressLeft.isEmpty()) return null
        val noShelves = JSONObject().put("created", JSONArray()).put("added", JSONArray())
        return JSONObject(record.toString())
            .put("storage", JSONObject())
            .put("shelves", if (shelvesFailed) record.optJSONObject("shelves") ?: noShelves else noShelves)
            .put("progress", JSONArray(progressLeft))
            .put("recency", JSONArray())
            .put("kept", kept)
    }

    fun undoShelves(phone: List<Shelf>, created: List<String>, added: List<Pair<String, String>>): List<Shelf> {
        val result = phone.map { Shelf(it.id, it.name, it.books.toMutableList()) }.toMutableList()
        for ((shelf, book) in added) result.firstOrNull { it.id == shelf }?.books?.remove(book)
        result.removeAll { it.id in created && it.books.isEmpty() }
        return result
    }

    class Fills(val progress: Map<String, String>, val recency: Map<String, Long>)

    /** For books never opened on this phone (as the engine found), the
     * Library-card progress and last-opened time, where the phone has none. */
    fun fills(plan: JSONObject, matches: List<Match>): Fills {
        val results = plan.getJSONArray("books")
        val unopened = (0 until results.length()).map { results.getJSONObject(it) }
            .filter { !it.getBoolean("opened") }.map { it.getString("id") }.toSet()
        val progress = LinkedHashMap<String, String>()
        val recency = LinkedHashMap<String, Long>()
        for (m in matches) {
            val target = m.target ?: continue
            if (m.kind != Kind.SAME || target.id !in unopened) continue
            if (target.progress == null) m.book.progress?.let { progress[target.id] = it.toString() }
            if (target.lastOpened <= 0 && m.book.lastOpened > 0) recency[target.id] = m.book.lastOpened
        }
        return Fills(progress, recency)
    }

    /** A library book's progress file; null for an id that isn't a plain folder name. */
    fun progressFile(booksDir: File, id: String): File? =
        if (id.isEmpty() || id == "." || id == ".." || id.any { it == '/' || it == '\\' || it < ' ' }) null
        else File(File(booksDir, id), "progress.json")

    fun writeProgress(file: File, json: String, files: BookMetadata.AtomicFiles = BookMetadata.DiskFiles): Boolean {
        if (file.parentFile?.isDirectory != true) return false
        val staged = File(file.parentFile, file.name + ".tmp")
        return try {
            files.writeAndSync(staged, JSONObject(json).toString().toByteArray(Charsets.UTF_8))
            files.replace(staged, file)
        } catch (_: Exception) { false } finally { try { staged.delete() } catch (_: Exception) {} }
    }

    class Conflict(val key: String, val book: String, val text: String, val phone: JSONObject, val imported: JSONObject)

    /** A book (or part of one) not imported, why, and for another edition the
     * opening words of each highlight that couldn't be placed. */
    class Skip(val title: String, val why: String, val passages: List<String> = emptyList())

    class Preview(
        val books: Int,
        val highlights: Int,
        val notes: Int,
        val bookmarks: Int,
        val presentHighlights: Int,
        val presentBookmarks: Int,
        val filled: Int,
        val shelvesCreated: Int,
        val shelfEntries: Int,
        val colours: Int,
        val conflicts: List<Conflict>,
        val skipped: List<Skip>,
        val otherEditions: Int = 0,
    ) {
        val nothing get() = highlights == 0 && bookmarks == 0 && filled == 0 && shelvesCreated == 0 &&
            shelfEntries == 0 && colours == 0 && conflicts.isEmpty()
    }

    /** Passages listed per book before "and N more". */
    const val PASSAGES = 10

    fun preview(plan: JSONObject, matches: List<Match>, shelves: ShelfPlan, colours: Colours, filledNative: Set<String>,
                unread: Set<String> = emptySet()): Preview {
        val titles = matches.filter { it.kind == Kind.SAME || it.kind == Kind.OTHER_EDITION }.associate { it.target!!.id to it.target.title }
        val unreadable = plan.optJSONArray("skipped") ?: JSONArray()
        val unreadableIds = (0 until unreadable.length()).map { unreadable.getString(it) }.toSet()
        val results = plan.getJSONArray("books")
        var highlights = 0; var notes = 0; var bookmarks = 0; var presentHighlights = 0; var presentBookmarks = 0
        val filled = filledNative.toMutableSet()
        val byId = (0 until results.length()).associate { results.getJSONObject(it).let { b -> b.getString("id") to b } }
        repeat(results.length()) { i ->
            val b = results.getJSONObject(i)
            val h = b.getJSONObject("highlights"); val m = b.getJSONObject("bookmarks")
            highlights += h.getInt("added"); notes += h.getInt("notes"); bookmarks += m.getInt("added")
            presentHighlights += h.getInt("present"); presentBookmarks += m.getInt("present")
            if (b.getJSONArray("filled").length() > 0) filled += b.getString("id")
        }
        val c = plan.getJSONArray("conflicts")
        val conflicts = (0 until c.length()).map { i ->
            val x = c.getJSONObject(i)
            Conflict(x.getString("key"), titles[x.getString("book")] ?: x.getString("book"), x.getString("text"),
                x.getJSONObject("phone"), x.getJSONObject("imported"))
        }
        val skipped = matches.mapNotNull { m ->
            val title = m.book.title
            when (m.kind) {
                Kind.SAME -> if (m.target!!.id in unreadableIds) Skip(title, "this phone's saved data for it can't be read") else null
                Kind.OTHER_EDITION -> when {
                    m.target!!.id in unreadableIds -> Skip(title, "this phone's saved data for it can't be read")
                    m.target.id in unread -> Skip(title, "another edition, and the book here couldn't be read to find its highlights")
                    else -> byId[m.target.id]?.let { otherEdition(title, it) }
                }
                Kind.MISSING -> Skip(title, "not in your library")
                Kind.AMBIGUOUS -> Skip(title, "matches more than one book here")
                Kind.OWN_EDITION_TOO -> Skip(title, "another edition; your edition, also in this file, is imported instead")
                Kind.ANOTHER_COPY -> Skip(title, "another book in this file matches the same book here")
            }
        }
        val others = (0 until results.length()).count { results.getJSONObject(it).optString("edition") == "other" }
        return Preview(results.length(), highlights, notes, bookmarks, presentHighlights, presentBookmarks, filled.size,
            shelves.created.size, shelves.added.size, colours.added.size, conflicts, skipped, others)
    }

    /** What of another edition isn't imported: highlights not found exactly
     * once in this phone's edition, and its bookmarks and place; null if nothing. */
    private fun otherEdition(title: String, result: JSONObject): Skip? {
        val missed = result.getJSONObject("highlights").optJSONArray("missed") ?: JSONArray()
        val left = result.optJSONObject("left") ?: JSONObject()
        val rest = listOfNotNull(
            if (left.optInt("bookmarks") > 0) count(left.optInt("bookmarks"), "bookmark") else null,
            if (left.optBoolean("place")) "reading place and settings" else null,
        )
        if (missed.length() == 0 && rest.isEmpty()) return null
        val why = "another edition: " + listOfNotNull(
            if (missed.length() > 0) count(missed.length(), "highlight") + " not found exactly once in yours" else null,
            if (rest.isNotEmpty()) "its " + rest.joinToString(", ") + " aren't imported" else null,
        ).joinToString("; ")
        val passages = (0 until missed.length()).map { missed.getJSONObject(it) }.take(PASSAGES).map { x ->
            val text = x.getString("text").replace(Regex("\\s+"), " ").trim()
            "“" + text.take(60).trimEnd() + (if (text.length > 60) "…" else "") + "” " + if (x.optInt("found") == 0) "(not found)" else "(found more than once)"
        } + listOfNotNull(if (missed.length() > PASSAGES) "and ${missed.length() - PASSAGES} more" else null)
        return Skip(title, why, passages)
    }

    private fun count(n: Int, one: String, many: String = one + "s") = "$n " + if (n == 1) one else many

    /** The preview's "what will be added" lines; empty when nothing would be. */
    fun lines(p: Preview): List<String> = buildList {
        if (p.highlights > 0) add(count(p.highlights, "highlight") + if (p.notes > 0) " (${count(p.notes, "note")})" else "")
        if (p.bookmarks > 0) add(count(p.bookmarks, "bookmark"))
        if (p.filled > 0) add("Reading place and settings for ${count(p.filled, "book")} not opened on this phone yet")
        if (p.shelvesCreated > 0) add(count(p.shelvesCreated, "new shelf", "new shelves"))
        if (p.shelfEntries > 0) add(count(p.shelfEntries, "book") + " added to shelves")
        if (p.colours > 0) add(count(p.colours, "annotation colour"))
    }

    /** "Already on this phone: 4 highlights and 1 bookmark"; null when nothing is. */
    fun present(p: Preview): String? = listOfNotNull(
        p.presentHighlights.takeIf { it > 0 }?.let { count(it, "highlight") },
        p.presentBookmarks.takeIf { it > 0 }?.let { count(it, "bookmark") },
    ).takeIf { it.isNotEmpty() }?.joinToString(" and ", "Already on this phone: ", ".")

    /** One side of a conflict's tags, as the conflict screen adds them:
     * "tags: Reaction, Funny", or "no tags" when only the other side has
     * some; null when neither side has tags. */
    fun tags(side: JSONObject, other: JSONObject): String? {
        val mine = tagNames(side)
        return when {
            mine.isNotEmpty() -> "tags: " + mine.joinToString(", ")
            tagNames(other).isNotEmpty() -> "no tags"
            else -> null
        }
    }

    private fun tagNames(side: JSONObject): List<String> {
        val list = side.optJSONArray("tags") ?: return emptyList()
        return (0 until list.length()).mapNotNull { list.opt(it) as? String }.map { it.trim() }.filter { it.isNotEmpty() }
    }

    /** What an import added, one line each, for the dialog shown afterwards. */
    fun result(p: Preview, replaced: Int): List<String> = lines(p) +
        listOfNotNull(replaced.takeIf { it > 0 }?.let { count(it, "highlight") + " replaced by the imported version" })

    /** "14 books in the file match your library." */
    fun matched(p: Preview) = count(p.books, "book") + " in the file match" + (if (p.books == 1) "es" else "") + " your library."

    /** For other editions, how their highlights are placed; null when there are none. */
    fun editions(p: Preview): String? = when (p.otherEditions) {
        0 -> null
        1 -> "1 of them is another edition: its highlights are placed where their text appears exactly once in yours."
        else -> "${p.otherEditions} of them are other editions: their highlights are placed where their text appears exactly once in yours."
    }
}

/** The last import's undo record, `files/import-undo.json`. It is written
 * before the import changes anything, so Undo also covers an import that
 * stopped halfway. The next import replaces it. */
class ImportUndo internal constructor(
    private val file: File,
    private val files: BookMetadata.AtomicFiles = BookMetadata.DiskFiles,
) {
    constructor(context: android.content.Context) : this(File(context.filesDir, "import-undo.json"))

    fun read(): JSONObject? = try { if (file.isFile) JSONObject(file.readText()) else null } catch (_: Exception) { null }

    fun save(record: JSONObject): Boolean {
        val staged = File(file.parentFile, file.name + ".tmp")
        return try {
            files.writeAndSync(staged, record.toString().toByteArray(Charsets.UTF_8))
            files.replace(staged, file)
        } catch (_: Exception) { false } finally { try { staged.delete() } catch (_: Exception) {} }
    }

    fun clear(): Boolean = !file.exists() || file.delete()
}
