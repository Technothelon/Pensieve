package com.bookshelf.reader

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException

class DataImportTest {
    @get:Rule val tmp = TemporaryFolder()

    private val palette = AnnotationPalette.defaults().toString()

    private fun book(id: String, title: String = "Title $id", author: String = "Ann", identifier: String = "urn:$id",
                     fingerprint: String = "sha256:$id", lastOpened: Long = 0, progress: JSONObject? = null) =
        DataExport.Book(id, title, author, identifier, fingerprint, lastOpened, progress)

    private fun fileText(books: List<DataExport.Book> = listOf(book("a")), storage: Map<String, Map<String, String>> = emptyMap(),
                         shelves: List<Shelf> = emptyList(), edit: (JSONObject) -> Unit = {}): String =
        DataExport.build(books, storage, shelves, palette, 0, "test").also(edit).toString()

    private fun invalid(text: String): String =
        try { DataImport.parse(text); fail("accepted"); "" } catch (e: DataImport.Invalid) { e.message!! }

    private fun fileBook(id: String, fingerprint: String = "sha256:$id", identifier: String = "urn:$id", title: String = "Title $id",
                         author: String = "Ann", lastOpened: Long = 0, progress: JSONObject? = null) =
        DataImport.FileBook(id, title, author, identifier, fingerprint, lastOpened, progress, JSONObject())

    // ---- parse

    @Test fun anExportedFileIsReadBack() {
        val text = fileText(listOf(book("a", lastOpened = 5, progress = JSONObject().put("chapter", 2)), book("b")),
            mapOf("a" to mapOf("highlights" to "[]", "theme" to "night")),
            listOf(Shelf("s1", "Fantasy", mutableListOf("a", "b"))))
        val data = DataImport.parse(text)
        assertEquals(listOf("a", "b"), data.books.map { it.id })
        val a = data.books[0]
        assertEquals("Title a", a.title); assertEquals("urn:a", a.identifier); assertEquals("sha256:a", a.fingerprint)
        assertEquals(5, a.lastOpened); assertEquals(2, a.progress!!.getInt("chapter"))
        assertEquals("night", a.storage.getString("theme"))
        assertEquals(0, data.books[1].lastOpened); assertNull(data.books[1].progress)
        assertEquals("Fantasy", data.shelves.single().name); assertEquals(listOf("a", "b"), data.shelves.single().books)
        assertEquals("1970-01-01T00:00:00Z", data.exported)
    }

    @Test fun aLongShelfNameIsReadBack() {
        // The app puts no limit on a shelf's name, so a file it made can have a long one.
        val name = "A shelf with a very long name ".repeat(10).trim()
        assertTrue(name.length > 200)
        val data = DataImport.parse(fileText(listOf(book("a")), shelves = listOf(Shelf("s1", name, mutableListOf("a")))))
        assertEquals(name, data.shelves.single().name)
        assertEquals(listOf("a"), data.shelves.single().books)
    }

    @Test fun otherFilesAreRefused() {
        val notOurs = "This isn't a Pensieve data file."
        assertEquals(notOurs, invalid("not json"))
        assertEquals(notOurs, invalid("[]"))
        assertEquals(notOurs, invalid("""{"format":"pensieve.annotations","version":1}"""))
        assertEquals(notOurs, invalid(fileText { it.put("version", "1") }))
        assertEquals(notOurs, invalid(fileText { it.remove("books") }))
        assertEquals("This file was made by a newer version of Pensieve.", invalid(fileText { it.put("version", 2) }))
        assertEquals("The file's annotation colours are not valid.", invalid(fileText { it.put("palette", JSONObject().put("version", 1)) }))
    }

    @Test fun aDamagedBookOrShelfRefusesTheWholeFile() {
        fun books(edit: (JSONObject) -> Unit) = fileText { edit(it.getJSONArray("books").getJSONObject(0)) }
        assertTrue(invalid(books { it.getJSONObject("storage").put("theme", 3) }).contains("saved data that is not valid"))
        assertTrue(invalid(books { it.getJSONObject("storage").put("", "x") }).contains("not valid"))
        assertTrue(invalid(books { it.getJSONObject("storage").put("a\u0001b", "x") }).contains("not valid"))
        assertTrue(invalid(books { it.put("id", "a:b") }).contains("not valid"))
        assertTrue(invalid(books { it.put("id", "") }).contains("not valid"))
        assertTrue(invalid(books { it.remove("fingerprint") }).contains("not valid"))
        assertTrue(invalid(books { it.put("lastOpened", "yesterday") }).contains("not valid"))
        assertTrue(invalid(books { it.put("progress", "half") }).contains("not valid"))
        assertTrue(invalid(books { it.remove("storage") }).contains("not valid"))
        assertTrue(invalid(fileText(listOf(book("a"), book("a")))).contains("not valid"))
        assertTrue(invalid(fileText { it.put("shelves", JSONArray().put(JSONObject().put("name", " ").put("books", JSONArray()))) }).contains("Shelf 1"))
        assertTrue(invalid(fileText { it.put("shelves", JSONArray().put(JSONObject().put("name", "A").put("books", JSONArray().put(3)))) }).contains("“A”"))
    }

    // ---- match

    @Test fun theSameEditionIsMatchedByFingerprintNotById() {
        val m = DataImport.match(listOf(fileBook("old-id", fingerprint = "sha256:x")), listOf(book("new-id", fingerprint = "sha256:x"), book("old-id")))
        assertEquals(DataImport.Kind.SAME, m.single().kind)
        assertEquals("new-id", m.single().target!!.id)
    }

    @Test fun anotherEditionIsMatchedByIdentifierOrTitleAndAuthor() {
        val library = listOf(book("a", identifier = "isbn-1", fingerprint = "sha256:a"), book("b", title = "The  Dragonbone Chair", author = "Tad Williams"))
        val m = DataImport.match(listOf(
            fileBook("a", identifier = "isbn-1", fingerprint = "sha256:other"),
            fileBook("b2", identifier = "", fingerprint = "sha256:b2", title = "the dragonbone chair", author = "TAD WILLIAMS"),
            fileBook("c"),
            fileBook("d", fingerprint = "", identifier = "")), library)
        assertEquals(listOf(DataImport.Kind.OTHER_EDITION, DataImport.Kind.OTHER_EDITION, DataImport.Kind.MISSING, DataImport.Kind.MISSING), m.map { it.kind })
        assertEquals("a", m[0].target!!.id); assertEquals("b", m[1].target!!.id)
    }

    @Test fun twoCopiesAreMatchedByIdOrSkipped() {
        val library = listOf(book("a", fingerprint = "sha256:x"), book("a-2", fingerprint = "sha256:x"))
        assertEquals("a-2", DataImport.match(listOf(fileBook("a-2", fingerprint = "sha256:x")), library).single().target!!.id)
        assertEquals(DataImport.Kind.AMBIGUOUS, DataImport.match(listOf(fileBook("zz", fingerprint = "sha256:x")), library).single().kind)
        // Two file books for one library book: the one with its id wins.
        val one = listOf(book("a", fingerprint = "sha256:x"))
        val m = DataImport.match(listOf(fileBook("a", fingerprint = "sha256:x"), fileBook("a-2", fingerprint = "sha256:x")), one)
        assertEquals(listOf(DataImport.Kind.SAME, DataImport.Kind.ANOTHER_COPY), m.map { it.kind })
        val neither = DataImport.match(listOf(fileBook("b", fingerprint = "sha256:x"), fileBook("c", fingerprint = "sha256:x")), one)
        assertEquals(listOf(DataImport.Kind.ANOTHER_COPY, DataImport.Kind.ANOTHER_COPY), neither.map { it.kind })
    }

    @Test fun otherEditionsTakeOneLibraryBookAndNeverOneWhoseOwnEditionIsInTheFile() {
        // The identifier is preferred over title and author; two equal matches go to the same id, otherwise none.
        val library = listOf(book("a", title = "Dune", identifier = "isbn-1"), book("b", title = "Dune", identifier = "isbn-2"),
            book("c", title = "Dune", identifier = "isbn-3"))
        assertEquals("b", DataImport.match(listOf(fileBook("x", title = "Dune", identifier = "isbn-2")), library).single().target!!.id)
        assertEquals("c", DataImport.match(listOf(fileBook("c", title = "Dune", identifier = "")), library).single().target!!.id)
        assertEquals(DataImport.Kind.AMBIGUOUS, DataImport.match(listOf(fileBook("x", title = "Dune", identifier = "")), library).single().kind)
        // The file also has this phone's own edition: that one is imported, the other edition isn't.
        val one = listOf(book("a", identifier = "isbn-1"))
        val own = DataImport.match(listOf(fileBook("x", fingerprint = "sha256:other", identifier = "isbn-1"), fileBook("y", fingerprint = "sha256:a")), one)
        assertEquals(listOf(DataImport.Kind.OWN_EDITION_TOO, DataImport.Kind.SAME), own.map { it.kind })
        // Two other editions for one library book: the one with its id, otherwise neither.
        val two = DataImport.match(listOf(fileBook("x", fingerprint = "sha256:x", identifier = "isbn-1"), fileBook("a", fingerprint = "sha256:y", identifier = "isbn-1")), one)
        assertEquals(listOf(DataImport.Kind.ANOTHER_COPY, DataImport.Kind.OTHER_EDITION), two.map { it.kind })
        val neither = DataImport.match(listOf(fileBook("x", fingerprint = "sha256:x", identifier = "isbn-1"), fileBook("z", fingerprint = "sha256:y", identifier = "isbn-1")), one)
        assertEquals(listOf(DataImport.Kind.ANOTHER_COPY, DataImport.Kind.ANOTHER_COPY), neither.map { it.kind })
    }

    // ---- colours

    private fun paletteWith(vararg colours: Triple<String, String, String>, rules: JSONObject = JSONObject()) =
        JSONObject().put("version", 1).put("rules", rules).put("colors", JSONArray().apply {
            colours.forEach { (id, name, hex) -> put(JSONObject().put("id", id).put("name", name).put("hex", hex)) }
        })

    @Test fun coloursMapToThisPhonesAndMissingOnesAreAdded() {
        val phone = paletteWith(Triple("hl-y", "Yellow", "#f7ed7c"), Triple("hl-sea", "Sea", "#44ffc7"), Triple("hl-r", "Red", "#ff0000"),
            rules = JSONObject().put("hl-old", "hl-r").put("hl-gone", JSONObject.NULL))
        val file = paletteWith(Triple("hl-y", "Gold", "#ffd700"), Triple("hl-t", "Turquoise", "#44FFC7"), Triple("hl-old", "Old", "#123456"),
            Triple("hl-gone", "Gone", "#654321"), Triple("hl-new", "New", "#abcdef"))
        val c = DataImport.colours(phone.toString(), file) { "hl-fresh" }
        assertEquals(mapOf("hl-y" to "hl-y", "hl-t" to "hl-sea", "hl-old" to "hl-r", "hl-gone" to "hl-fresh", "hl-new" to "hl-new"), c.map)
        assertEquals(listOf("hl-fresh", "hl-new"), c.added)
        val result = JSONObject(c.palette!!).getJSONArray("colors")
        assertEquals(5, result.length())
        assertEquals("#f7ed7c", result.getJSONObject(0).getString("hex"))   // this phone's colour wins
        assertEquals("Gone", result.getJSONObject(3).getString("name")); assertEquals("#654321", result.getJSONObject(3).getString("hex"))
        // Importing again adds nothing: the new colours are now found.
        val again = DataImport.colours(c.palette, file) { "hl-other" }
        assertTrue(again.added.isEmpty()); assertNull(again.palette)
        assertEquals("hl-fresh", again.map["hl-gone"])
    }

    @Test fun moreThan64ColoursAreRefused() {
        val phone = paletteWith(*Array(60) { Triple("hl-p$it", "P$it", "#0000%02x".format(it)) })
        val file = paletteWith(*Array(10) { Triple("hl-f$it", "F$it", "#ff00%02x".format(it)) })
        try { DataImport.colours(phone.toString(), file) { "hl-x" }; fail() }
        catch (e: DataImport.Invalid) { assertTrue(e.message!!.contains("64")) }
    }

    // ---- engine input and scripts

    @Test fun theEngineGetsMatchedBooksUnderThisPhonesIds() {
        val fb = DataImport.FileBook("old", "T", "A", "", "sha256:x", 0, null, JSONObject().put("theme", "night"))
        val matches = listOf(DataImport.Match(fb, DataImport.Kind.SAME, book("new")), DataImport.Match(fileBook("m"), DataImport.Kind.MISSING, null))
        val data = DataImport.parse(fileText())
        val colours = DataImport.Colours(mapOf("hl-y" to "hl-y"), null, emptyList())
        val input = DataImport.planInput(matches, data, colours, """["gone"]""", setOf("new\nh1"))
        assertEquals("""["gone"]""", input.getJSONArray("removed").toString())
        assertEquals("""["new\nh1"]""", input.getJSONArray("choices").toString())
        assertEquals("hl-y", input.getJSONObject("colours").getString("hl-y"))
        val books = input.getJSONArray("books")
        assertEquals(1, books.length())
        assertEquals("new", books.getJSONObject(0).getString("id"))
        assertEquals("night", books.getJSONObject(0).getJSONObject("storage").getString("theme"))
        assertFalse(books.getJSONObject(0).has("edition"))
        assertEquals("[]", DataImport.planInput(matches, data, colours, "nonsense", emptyList()).getJSONArray("removed").toString())
    }

    @Test fun otherEditionsAreMarkedAndOnlyThoseWithHighlightsAreRead() {
        val withHighlights = DataImport.FileBook("o", "T", "A", "", "sha256:o", 0, null, JSONObject().put("highlights", "[]").put("theme", "night"))
        val without = DataImport.FileBook("p", "T", "A", "", "sha256:p", 0, null, JSONObject().put("bookmarks", "[]"))
        val matches = listOf(DataImport.Match(fileBook("s"), DataImport.Kind.SAME, book("s")),
            DataImport.Match(withHighlights, DataImport.Kind.OTHER_EDITION, book("o-here")),
            DataImport.Match(without, DataImport.Kind.OTHER_EDITION, book("p-here")),
            DataImport.Match(fileBook("q"), DataImport.Kind.OWN_EDITION_TOO, book("s")))
        assertEquals(listOf("o-here"), DataImport.editionIds(matches))
        val data = DataImport.parse(fileText())
        val colours = DataImport.Colours(emptyMap(), null, emptyList())
        val books = DataImport.planInput(matches, data, colours, "[]", emptyList()).getJSONArray("books")
        assertEquals(listOf("s" to "", "o-here" to "other", "p-here" to "other"),
            (0 until books.length()).map { books.getJSONObject(it).let { b -> b.getString("id") to b.optString("edition") } })
        // A book whose text here couldn't be read isn't planned.
        val unread = DataImport.planInput(matches, data, colours, "[]", emptyList(), setOf("o-here")).getJSONArray("books")
        assertEquals(listOf("s", "p-here"), (0 until unread.length()).map { unread.getJSONObject(it).getString("id") })
    }

    @Test fun scriptsCarryTheirDataAsOneQuotedString() {
        val input = JSONObject().put("text", "quote \" and </script> and  ")
        val script = DataImport.planScript(input)
        assertTrue(script.startsWith("JSON.stringify((()=>{try{return AnnotationTools.importPlan(localStorage,JSON.parse(\""))
        val quoted = script.substringAfter("JSON.parse(").substringBefore("),window.BookContent?BookContent.editions:{})}catch")
        assertEquals(input.toString(), JSONTokener(quoted).nextValue() as String)
        val ids = JSONArray().put("a\"b</script>")
        val editions = DataImport.editionsScript(ids)
        assertTrue(editions.contains("return BookContent.readEditions(JSON.parse(" + JSONObject.quote(ids.toString()) + "),'../../book/')}catch"))
        assertTrue(DataImport.forgetEditionsScript().contains("return BookContent.forgetEditions()}catch"))
        assertTrue(DataImport.applyScript(JSONArray()).contains("AnnotationTools.applyImport(localStorage,JSON.parse(\"[]\"))"))
        assertTrue(DataImport.undoScript(JSONObject()).contains("AnnotationTools.undoImport(localStorage,JSON.parse(\"{}\"))"))
        assertEquals(true, DataImport.answer(JSONObject.quote("""{"ok":true}"""))!!.getBoolean("ok"))
        assertNull(DataImport.answer(null)); assertNull(DataImport.answer("null")); assertNull(DataImport.answer("\"nope\""))
    }

    // ---- shelves

    @Test fun shelvesMergeByNameAndNothingIsRemoved() {
        val phone = listOf(Shelf("s1", "Fantasy ", mutableListOf("x", "a")), Shelf("s100", "Other", mutableListOf("z")))
        val file = listOf(DataImport.FileShelf("fantasy", listOf("fa", "fb", "unmatched")), DataImport.FileShelf("New one", listOf("fb")),
            DataImport.FileShelf("Empty", emptyList()))
        val plan = DataImport.shelves(phone, file, mapOf("fa" to "a", "fb" to "b"), 100)
        assertEquals(listOf("x", "a", "b"), plan.shelves[0].books)
        assertEquals(listOf("z"), plan.shelves[1].books)
        assertEquals(listOf("New one", "Empty"), plan.shelves.drop(2).map { it.name })
        assertEquals(listOf("s101", "s102"), plan.created)             // s100 is taken
        assertEquals(listOf("b"), plan.shelves[2].books)
        assertEquals(listOf("s1" to "b", "s101" to "b"), plan.added)
        assertTrue(plan.changed)
        assertEquals(listOf("x", "a"), phone[0].books)                   // the phone's list isn't modified
        val again = DataImport.shelves(plan.shelves, file, mapOf("fa" to "a", "fb" to "b"), 200)
        assertFalse(again.changed)
    }

    @Test fun undoTakesOutOnlyWhatTheImportAdded() {
        val after = listOf(Shelf("s1", "Fantasy", mutableListOf("x", "a", "b")), Shelf("s101", "New one", mutableListOf("b")),
            Shelf("s102", "Kept", mutableListOf("b", "later")))
        val undone = DataImport.undoShelves(after, listOf("s101", "s102"), listOf("s1" to "b", "s101" to "b", "s102" to "b"))
        assertEquals(listOf(Shelf("s1", "Fantasy", mutableListOf("x", "a")), Shelf("s102", "Kept", mutableListOf("later"))), undone)
    }

    @Test fun undoKeepsWhatItCouldNotChangeBackForTheNextTry() {
        val progress = listOf(JSONObject().put("id", "a").put("after", "{}"), JSONObject().put("id", "b").put("after", "{}"))
        val record = JSONObject().put("version", 1).put("time", 5).put("source", "f.json")
            .put("storage", JSONObject().put("keys", JSONArray().put(JSONObject().put("key", "k"))))
            .put("shelves", JSONObject().put("created", JSONArray().put("s9")).put("added", JSONArray().put(JSONArray(listOf("s1", "a")))))
            .put("colours", JSONArray().put("#123456"))
            .put("progress", JSONArray(progress))
            .put("recency", JSONArray().put(JSONObject().put("id", "a").put("after", 3)))
        val before = record.toString()
        // Everything changed back: nothing is left to undo.
        assertNull(DataImport.undoLeft(record, false, emptyList(), 2))
        // The shelves couldn't be saved and one progress file couldn't be deleted.
        val left = DataImport.undoLeft(record, true, listOf(progress[1]), 2)!!
        assertEquals(0, left.getJSONObject("storage").length())
        assertTrue(record.getJSONObject("shelves").similar(left.getJSONObject("shelves")))
        assertEquals(listOf("b"), left.getJSONArray("progress").let { p -> (0 until p.length()).map { p.getJSONObject(it).getString("id") } })
        assertEquals(0, left.getJSONArray("recency").length())
        assertEquals(2, left.getInt("kept"))
        assertEquals("f.json", left.getString("source")); assertEquals(5, left.getLong("time"))
        // The shelves were saved: a second try leaves them alone.
        val shelvesDone = DataImport.undoLeft(record, false, listOf(progress[0]), 0)!!
        val sh = shelvesDone.getJSONObject("shelves")
        assertEquals(0, sh.getJSONArray("created").length()); assertEquals(0, sh.getJSONArray("added").length())
        assertEquals(0, shelvesDone.getInt("kept"))
        // An older record with no shelves step stays well-formed.
        val bare = DataImport.undoLeft(JSONObject().put("storage", JSONObject()), true, emptyList(), 0)!!
        assertEquals(0, bare.getJSONObject("shelves").getJSONArray("created").length())
        assertEquals(before, record.toString())
    }

    // ---- fills, progress, preview

    private fun planJson(vararg books: JSONObject, conflicts: JSONArray = JSONArray(), skipped: JSONArray = JSONArray()) =
        JSONObject().put("ok", true).put("books", JSONArray(books.toList())).put("conflicts", conflicts).put("skipped", skipped)
            .put("writes", JSONArray()).put("undo", JSONObject())

    private fun result(id: String, opened: Boolean, filled: List<String> = emptyList(), added: Int = 0, notes: Int = 0, present: Int = 0, marks: Int = 0) =
        JSONObject().put("id", id).put("opened", opened).put("filled", JSONArray(filled))
            .put("highlights", JSONObject().put("added", added).put("notes", notes).put("present", present).put("conflicts", 0).put("replaced", 0))
            .put("bookmarks", JSONObject().put("added", marks).put("present", 0))

    @Test fun progressAndLastOpenedAreFilledOnlyForUnopenedBooksThatHaveNone() {
        val p = JSONObject().put("chapter", 4)
        val matches = listOf(
            DataImport.Match(fileBook("a", lastOpened = 7, progress = p), DataImport.Kind.SAME, book("a")),
            DataImport.Match(fileBook("b", lastOpened = 7, progress = p), DataImport.Kind.SAME, book("b", lastOpened = 3, progress = JSONObject())),
            DataImport.Match(fileBook("c", lastOpened = 7, progress = p), DataImport.Kind.SAME, book("c")),
            DataImport.Match(fileBook("d", lastOpened = 7, progress = p), DataImport.Kind.OTHER_EDITION, book("d")))
        val fills = DataImport.fills(planJson(result("a", false), result("b", false), result("c", true)), matches)
        assertEquals(mapOf("a" to p.toString()), fills.progress)
        assertEquals(mapOf("a" to 7L), fills.recency)
    }

    @Test fun progressFilesStayInsideTheBookFolderAndAreReplacedWhole() {
        val books = tmp.newFolder("books")
        assertNull(DataImport.progressFile(books, "../x")); assertNull(DataImport.progressFile(books, "")); assertNull(DataImport.progressFile(books, ".."))
        val file = DataImport.progressFile(books, "a")!!
        assertFalse(DataImport.writeProgress(file, """{"chapter":1}"""))   // no book folder
        file.parentFile!!.mkdirs(); file.writeText("old")
        val failing = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) { file.writeBytes(bytes.copyOf(3)); throw IOException("disk full") }
            override fun replace(staged: File, target: File) = true
        }
        assertFalse(DataImport.writeProgress(file, """{"chapter":1}""", failing))
        assertEquals("old", file.readText())
        assertTrue(DataImport.writeProgress(file, """{"chapter":1}"""))
        assertEquals(1, JSONObject(file.readText()).getInt("chapter"))
        assertFalse(File(file.parentFile, "progress.json.tmp").exists())
    }

    @Test fun thePreviewCountsWhatIsAddedAndListsWhatIsSkipped() {
        val matches = listOf(
            DataImport.Match(fileBook("a"), DataImport.Kind.SAME, book("a", title = "Alpha")),
            DataImport.Match(fileBook("b"), DataImport.Kind.SAME, book("b")),
            DataImport.Match(fileBook("c", title = "Gamma"), DataImport.Kind.OTHER_EDITION, book("c")),
            DataImport.Match(fileBook("d", title = "Delta"), DataImport.Kind.MISSING, null),
            DataImport.Match(fileBook("e", title = "Echo"), DataImport.Kind.AMBIGUOUS, null),
            DataImport.Match(fileBook("f", title = "Foxtrot"), DataImport.Kind.SAME, book("f")))
        val conflict = JSONObject().put("key", "a\nh1").put("book", "a").put("text", "words")
            .put("phone", JSONObject().put("color", "hl-y")).put("imported", JSONObject().put("color", "hl-g"))
        val plan = planJson(result("a", true, added = 3, notes = 1, present = 2, marks = 1), result("b", false, listOf("theme")),
            conflicts = JSONArray().put(conflict), skipped = JSONArray().put("f"))
        val shelves = DataImport.ShelfPlan(emptyList(), listOf("s1"), listOf("s1" to "a", "s1" to "b"))
        val colours = DataImport.Colours(emptyMap(), "{}", listOf("hl-new"))
        val p = DataImport.preview(plan, matches, shelves, colours, setOf("a"))
        assertEquals(2, p.books); assertEquals(3, p.highlights); assertEquals(1, p.notes); assertEquals(1, p.bookmarks)
        assertEquals(2, p.presentHighlights); assertEquals(0, p.presentBookmarks); assertEquals(2, p.filled)
        assertEquals("Already on this phone: 2 highlights.", DataImport.present(p))
        assertEquals("Alpha", p.conflicts.single().book)
        assertEquals(listOf("Delta" to "not in your library",
            "Echo" to "matches more than one book here", "Foxtrot" to "this phone's saved data for it can't be read"), p.skipped.map { it.title to it.why })
        assertEquals(0, p.otherEditions); assertNull(DataImport.editions(p))
        assertEquals(listOf("3 highlights (1 note)", "1 bookmark", "Reading place and settings for 2 books not opened on this phone yet",
            "1 new shelf", "2 books added to shelves", "1 annotation colour"), DataImport.lines(p))
        assertFalse(p.nothing)
        assertEquals(DataImport.lines(p) + "1 highlight replaced by the imported version", DataImport.result(p, 1))
        assertEquals(DataImport.lines(p), DataImport.result(p, 0))
        assertEquals("2 books in the file match your library.", DataImport.matched(p))
    }

    @Test fun otherEditionsListWhatWasNotPlaced() {
        val matches = listOf(
            DataImport.Match(fileBook("g", title = "Gamma"), DataImport.Kind.OTHER_EDITION, book("g-here")),
            DataImport.Match(fileBook("h", title = "Hotel"), DataImport.Kind.OTHER_EDITION, book("h-here")),
            DataImport.Match(fileBook("i", title = "India"), DataImport.Kind.OTHER_EDITION, book("i-here")),
            DataImport.Match(fileBook("j", title = "Juliet"), DataImport.Kind.OWN_EDITION_TOO, book("a")),
            DataImport.Match(fileBook("k", title = "Kilo"), DataImport.Kind.ANOTHER_COPY, null))
        val missed = JSONArray().put(JSONObject().put("text", "Not\n here at   all, a passage of more than sixty characters in all, at least").put("found", 0))
        repeat(10) { missed.put(JSONObject().put("text", "the").put("found", 2)) }
        val gamma = result("g-here", true, added = 2, notes = 1).put("edition", "other")
            .put("left", JSONObject().put("bookmarks", 3).put("place", true))
        gamma.getJSONObject("highlights").put("missed", missed)
        val hotel = result("h-here", true, added = 1).put("edition", "other").put("left", JSONObject().put("bookmarks", 0).put("place", false))
        hotel.getJSONObject("highlights").put("missed", JSONArray())
        val p = DataImport.preview(planJson(gamma, hotel), matches, DataImport.ShelfPlan(emptyList(), emptyList(), emptyList()),
            DataImport.Colours(emptyMap(), null, emptyList()), emptySet(), setOf("i-here"))
        assertEquals(3, p.highlights); assertEquals(1, p.notes); assertEquals(2, p.otherEditions)
        assertEquals("2 of them are other editions: their highlights are placed where their text appears exactly once in yours.", DataImport.editions(p))
        assertEquals(listOf(
            "Gamma" to "another edition: 11 highlights not found exactly once in yours; its 3 bookmarks, reading place and settings aren't imported",
            "India" to "another edition, and the book here couldn't be read to find its highlights",
            "Juliet" to "another edition; your edition, also in this file, is imported instead",
            "Kilo" to "another book in this file matches the same book here"), p.skipped.map { it.title to it.why })
        val passages = p.skipped[0].passages
        assertEquals(11, passages.size)
        assertEquals("“Not here at all, a passage of more than sixty characters in…” (not found)", passages[0])
        assertEquals("“the” (found more than once)", passages[9])
        assertEquals("and 1 more", passages[10])
        assertTrue(p.skipped.drop(1).all { it.passages.isEmpty() })
    }

    @Test fun conflictsShowTagsOnlyWhenEitherSideHasSome() {
        fun side(vararg tags: Any) = JSONObject().put("color", "hl-y").put("tags", JSONArray().apply { tags.forEach { put(it) } })
        assertEquals("tags: Reaction, Funny", DataImport.tags(side("Reaction", "Funny"), side()))
        assertEquals("no tags", DataImport.tags(side(), side("Reaction")))
        assertNull(DataImport.tags(side(), side()))
        assertNull("a plan without tags (an older engine) adds nothing", DataImport.tags(JSONObject().put("color", "hl-y"), JSONObject()))
        assertEquals("tags: Idea", DataImport.tags(side("Idea", 5, "  "), JSONObject()))
        assertEquals("no tags", DataImport.tags(side(" "), side("Idea")))
    }

    @Test fun aFileAlreadyOnThePhoneHasNothingToImport() {
        val matches = listOf(DataImport.Match(fileBook("a"), DataImport.Kind.SAME, book("a")))
        val p = DataImport.preview(planJson(result("a", true, present = 4)), matches,
            DataImport.ShelfPlan(emptyList(), emptyList(), emptyList()), DataImport.Colours(emptyMap(), null, emptyList()), emptySet())
        assertTrue(p.nothing)
        assertTrue(DataImport.lines(p).isEmpty())
        assertEquals("Already on this phone: 4 highlights.", DataImport.present(p))
        val marks = DataImport.preview(planJson(result("a", true, present = 1, marks = 0).apply { getJSONObject("bookmarks").put("present", 1) }), matches,
            DataImport.ShelfPlan(emptyList(), emptyList(), emptyList()), DataImport.Colours(emptyMap(), null, emptyList()), emptySet())
        assertEquals("Already on this phone: 1 highlight and 1 bookmark.", DataImport.present(marks))
        val none = DataImport.preview(planJson(result("a", true)), matches,
            DataImport.ShelfPlan(emptyList(), emptyList(), emptyList()), DataImport.Colours(emptyMap(), null, emptyList()), emptySet())
        assertNull(DataImport.present(none))
        assertTrue(DataImport.result(p, 0).isEmpty())
        assertEquals("1 book in the file matches your library.", DataImport.matched(p))
    }

    // ---- undo record

    @Test fun theUndoRecordIsReplacedWholeOrNotAtAll() {
        val file = File(tmp.root, "import-undo.json")
        val undo = ImportUndo(file)
        assertNull(undo.read())
        assertTrue(undo.save(JSONObject().put("time", 1)))
        assertEquals(1, undo.read()!!.getInt("time"))
        val failing = object : BookMetadata.AtomicFiles {
            override fun writeAndSync(file: File, bytes: ByteArray) { file.writeBytes(bytes.copyOf(2)); throw IOException("disk full") }
            override fun replace(staged: File, target: File) = true
        }
        assertFalse(ImportUndo(file, failing).save(JSONObject().put("time", 2)))
        assertEquals(1, undo.read()!!.getInt("time"))
        assertFalse(File(tmp.root, "import-undo.json.tmp").exists())
        file.writeText("{broken"); assertNull(undo.read())
        assertTrue(undo.clear()); assertFalse(file.exists()); assertTrue(undo.clear())
    }
}
