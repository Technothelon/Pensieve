package com.bookshelf.reader

import android.content.res.ColorStateList
import android.graphics.Color
import android.net.Uri
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.text.DateFormat
import java.util.Date
import java.util.UUID

/** Settings' Import data and Undo last import screens (see [DataImport]).
 * `store` runs a script in Settings' storage page once it is ready. */
internal class DataImportFlow(
    private val activity: AppCompatActivity,
    private val settings: AppSettings,
    private val scope: CoroutineScope,
    private val store: suspend (String) -> String?,
    private val undoChanged: () -> Unit,
) {
    var busy = false
        private set

    private companion object { const val EDITIONS_TIMEOUT_MS = 120_000L }

    private class Session(
        val name: String,
        val data: DataImport.FileData,
        val library: List<BookMeta>,
        val matches: List<DataImport.Match>,
        val colours: DataImport.Colours,
        val plan: JSONObject,
        val editions: List<String>,
        val unread: Set<String>,
    )

    private fun toast(message: String) = Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
    private fun problem(title: String, message: String) = LibraryDialog(activity, title).apply {
        body.addView(label(message, 16f, t.text).apply { setLineSpacing(dp(4).toFloat(), 1f) })
        buttons("OK", cancel = false) { dismiss() }
        show()
    }

    fun begin() { busy = true }
    fun cancelled() { busy = false }

    /** The picked file: read, checked, matched and planned; then the preview. */
    fun read(uri: Uri) {
        busy = true
        scope.launch {
            try {
                val (name, data) = withContext(Dispatchers.IO) { displayName(uri) to DataImport.parse(readText(uri)) }
                val library = withContext(Dispatchers.IO) { BookRepository(activity).all() }
                val described = withContext(Dispatchers.IO) {
                    val recency = BookRecency(activity)
                    library.map { DataExport.describe(it, recency.time(it.id)) }
                }
                val matches = DataImport.match(data.books, described)
                val colours = DataImport.colours(settings.annotationPalette, data.palette) { "hl-" + UUID.randomUUID() }
                val editions = DataImport.editionIds(matches)
                store(DataImport.forgetEditionsScript())
                val unread = if (editions.isEmpty()) emptySet() else readEditions(editions, show = true)
                val removed = withContext(Dispatchers.IO) { RemovedBooks(activity).takeJson() }
                val plan = DataImport.answer(store(DataImport.planScript(DataImport.planInput(matches, data, colours, removed, emptyList(), unread))))
                if (plan?.optBoolean("ok") != true) {
                    problem("Can't import this file", plan?.optString("error")?.takeIf { it.isNotBlank() } ?: "The file couldn't be checked.")
                    release(); busy = false; return@launch
                }
                preview(Session(name, data, library, matches, colours, plan, editions, unread))
            } catch (e: DataImport.Invalid) {
                problem("Can't import this file", e.message ?: "")
                release(); busy = false
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                problem("Can't import this file", "It couldn't be read. Choose a Pensieve data file (UTF-8 JSON, up to 32 MB).")
                release(); busy = false
            }
        }
    }

    /** Reads this phone's editions of other-edition books in the storage page
     * (kept there until [release]); returns the ids whose text couldn't be read. */
    private suspend fun readEditions(ids: List<String>, show: Boolean): Set<String> {
        val wait = if (!show) null else LibraryDialog(activity, "Import data").apply {
            body.addView(label("Finding highlights from other editions in your books…", 16f, t.text))
            setCancelable(false); show()
        }
        try {
            val started = System.currentTimeMillis()
            while (true) {
                val books = DataImport.answer(store(DataImport.editionsScript(JSONArray(ids))))?.optJSONArray("books") ?: return ids.toSet()
                val states = (0 until books.length()).map { books.getJSONObject(it) }
                if (states.none { it.optString("state") == "reading" } || System.currentTimeMillis() - started > EDITIONS_TIMEOUT_MS)
                    return ids.toSet() - states.filter { it.optString("state") == "ready" }.map { it.getString("id") }.toSet()
                delay(150)
            }
        } finally { wait?.dismiss() }
    }

    /** Frees the editions' text held in the storage page. */
    private fun release() { scope.launch { try { store(DataImport.forgetEditionsScript()) } catch (_: Exception) {} } }

    private fun displayName(uri: Uri): String = try {
        activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: Exception) { null } ?: "the chosen file"

    private fun readText(uri: Uri): String {
        val bytes = activity.contentResolver.openInputStream(uri)?.use { input ->
            val out = ByteArrayOutputStream(); val buffer = ByteArray(65536)
            while (true) {
                val n = input.read(buffer); if (n < 0) break
                if (out.size() + n > DataImport.MAX_BYTES) throw DataImport.Invalid("The file is larger than 32 MB.")
                out.write(buffer, 0, n)
            }
            out.toByteArray()
        } ?: error("No input stream")
        return Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString()
    }

    private fun importedIds(s: Session) = s.matches
        .filter { it.kind == DataImport.Kind.SAME || it.kind == DataImport.Kind.OTHER_EDITION }.associate { it.book.id to it.target!!.id }

    private fun colourName(id: String, palette: JSONObject): String {
        val colors = palette.getJSONArray("colors")
        return (0 until colors.length()).map { colors.getJSONObject(it) }.firstOrNull { it.getString("id") == id }?.getString("name") ?: "Other colour"
    }

    private fun describe(side: JSONObject, other: JSONObject, palette: JSONObject): String {
        val note = side.optString("note").trim()
        return colourName(side.getString("color"), palette) + " " + (if (side.optString("style") == "underline") "underline" else "highlight") +
            (if (note.isEmpty()) ", no note" else ", note: “" + note.take(140) + (if (note.length > 140) "…" else "") + "”") +
            (DataImport.tags(side, other)?.let { "; $it" } ?: "")
    }

    private suspend fun shelves(s: Session) = withContext(Dispatchers.IO) {
        DataImport.shelves(ShelfStore(activity).all(), s.data.shelves, importedIds(s), System.currentTimeMillis())
    }

    private suspend fun preview(s: Session) {
        val shelfPlan = shelves(s)
        val fills = DataImport.fills(s.plan, s.matches)
        val p = DataImport.preview(s.plan, s.matches, shelfPlan, s.colours, fills.progress.keys + fills.recency.keys, s.unread)
        // The file's UTC time, shown as the phone's local date.
        val exported = try {
            java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", java.util.Locale.ROOT).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }
                .parse(s.data.exported)?.let { ", exported " + DateFormat.getDateInstance(DateFormat.MEDIUM).format(it) }
        } catch (_: Exception) { null }.orEmpty()
        val dialog = LibraryDialog(activity, "Import data", s.name + exported)
        dialog.setOnDismissListener { if (busy && !importing) { busy = false; release() } }
        val muted = dialog.t.sub
        fun line(text: String, color: Int = dialog.t.text, size: Float = 15f, gap: Int = 6) =
            dialog.body.addView(dialog.label(text, size, color).apply { setLineSpacing(dialog.dp(2).toFloat(), 1f) },
                LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dialog.dp(gap) })
        val lines = DataImport.lines(p)
        if (p.nothing) line("Nothing to import: everything in this file that matches your library" +
            (if (p.skipped.any { it.passages.isNotEmpty() }) " and can be placed" else "") + " is already on this phone.", gap = 12)
        else if (lines.isNotEmpty()) {
            dialog.section("Adds to this phone")
            lines.forEach { line("• $it") }
        }
        line(DataImport.matched(p), muted, 13f)
        DataImport.editions(p)?.let { line(it, muted, 13f) }
        DataImport.present(p)?.let { line(it, muted, 13f) }
        val picks = mutableMapOf<String, RadioButton>()
        if (p.conflicts.isNotEmpty()) {
            val palette = JSONObject(s.colours.palette ?: settings.annotationPalette)
            dialog.section(if (p.conflicts.size == 1) "1 highlight differs" else "${p.conflicts.size} highlights differ")
            line("Choose the version to keep. This phone's is kept unless you choose the imported one.", muted, 13f, 10)
            val all = LinearLayout(activity).apply { gravity = Gravity.CENTER_VERTICAL }
            fun bulk(label: String, imported: Boolean) = dialog.label(label, 14f, dialog.t.link).apply {
                gravity = Gravity.CENTER; minHeight = dialog.dp(48); isFocusable = true
                background = dialog.shape(dialog.t.tile, 24)
                setOnClickListener { picks.values.forEach { b -> (b.parent as RadioGroup).check(if (imported) b.id else (b.parent as RadioGroup).getChildAt(0).id) } }
            }
            all.addView(bulk("Keep all from phone", false), LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dialog.dp(8) })
            all.addView(bulk("Use all imported", true), LinearLayout.LayoutParams(0, -2, 1f))
            dialog.body.addView(all, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dialog.dp(8) })
            for (c in p.conflicts) {
                line(c.book, muted, 12f, 2)
                line("“" + c.text.trim().take(160) + (if (c.text.trim().length > 160) "…" else "") + "”", size = 15f, gap = 4)
                val group = RadioGroup(activity)
                fun option(label: String) = RadioButton(activity).apply {
                    id = View.generateViewId(); text = label; textSize = 14f; setTextColor(dialog.t.text); dialog.t.ui(activity)?.let { typeface = it }
                    buttonTintList = ColorStateList.valueOf(dialog.t.link); minHeight = dialog.dp(48)
                }
                val phone = option("This phone: " + describe(c.phone, c.imported, palette))
                val imported = option("Imported: " + describe(c.imported, c.phone, palette))
                group.addView(phone); group.addView(imported); group.check(phone.id)
                picks[c.key] = imported
                dialog.body.addView(group, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dialog.dp(12) })
            }
        }
        if (p.skipped.isNotEmpty()) {
            dialog.section("Not imported (${p.skipped.size})")
            p.skipped.forEach { skip ->
                line("${skip.title}: ${skip.why}", muted, 13f, if (skip.passages.isEmpty()) 4 else 2)
                skip.passages.forEachIndexed { i, passage ->
                    dialog.body.addView(dialog.label(passage, 13f, muted), LinearLayout.LayoutParams(-1, -2).apply {
                        marginStart = dialog.dp(12); bottomMargin = dialog.dp(if (i == skip.passages.lastIndex) 6 else 2)
                    })
                }
            }
        }
        if (p.nothing) dialog.buttons("OK", cancel = false) { dialog.dismiss() }
        else dialog.buttons("Import") {
            val chosen = picks.filterValues { it.isChecked }.keys
            importing = true
            dialog.dismiss()
            apply(s, chosen)
        }
        dialog.show()
    }

    private var importing = false

    private fun apply(s: Session, chosen: Set<String>) = scope.launch {
        try {
            val again = chosen.isNotEmpty() && (s.editions.isEmpty() || readEditions(s.editions, show = false) == s.unread)
            val plan = if (chosen.isEmpty()) s.plan else (if (!again) null else
                DataImport.answer(store(DataImport.planScript(DataImport.planInput(s.matches, s.data, s.colours, "[]", chosen, s.unread)))))
                    ?.takeIf { it.optBoolean("ok") } ?: run { problem("Nothing was imported", "The file couldn't be checked again."); return@launch }
            val shelfPlan = shelves(s)
            val fills = DataImport.fills(plan, s.matches)
            val p = DataImport.preview(plan, s.matches, shelfPlan, s.colours, fills.progress.keys + fills.recency.keys, s.unread)
            val results = plan.getJSONArray("books")
            val replaced = (0 until results.length()).sumOf { results.getJSONObject(it).getJSONObject("highlights").getInt("replaced") }
            val writes = plan.getJSONArray("writes")
            if (writes.length() == 0 && !shelfPlan.changed && s.colours.added.isEmpty() && fills.progress.isEmpty() && fills.recency.isEmpty()) {
                toast("Nothing was imported: it's already on this phone"); return@launch
            }
            val record = JSONObject().put("version", 1).put("time", System.currentTimeMillis()).put("source", s.name)
                .put("storage", plan.getJSONObject("undo"))
                .put("shelves", JSONObject().put("created", JSONArray(shelfPlan.created))
                    .put("added", JSONArray(shelfPlan.added.map { JSONArray(listOf(it.first, it.second)) })))
                .put("colours", JSONArray(s.colours.added))
                .put("progress", JSONArray(fills.progress.map { (id, v) -> JSONObject().put("id", id).put("after", v) }))
                .put("recency", JSONArray(fills.recency.map { (id, t) -> JSONObject().put("id", id).put("after", t) }))
            // The previous import's Undo, put back if this one stops before changing anything.
            val previousUndo = withContext(Dispatchers.IO) { ImportUndo(activity).read() }
            suspend fun keepPreviousUndo() = withContext(Dispatchers.IO) {
                previousUndo?.let { ImportUndo(activity).save(it) } ?: ImportUndo(activity).clear()
            }
            if (!withContext(Dispatchers.IO) { ImportUndo(activity).save(record) }) {
                problem("Nothing was imported", "Undo couldn't be prepared, so nothing was changed."); return@launch
            }
            val paletteBefore = settings.annotationPalette
            s.colours.palette?.let {
                try { settings.appendImportedColours(it) } catch (_: Exception) {
                    keepPreviousUndo()
                    problem("Nothing was imported", "The colours couldn't be saved, so nothing was changed."); return@launch
                }
            }
            val applied = DataImport.answer(store(DataImport.applyScript(writes)))
            if (applied?.optBoolean("ok") != true) {
                if (s.colours.palette != null) try { settings.annotationPalette = paletteBefore } catch (_: Exception) {}
                keepPreviousUndo()
                problem("Nothing was imported", if (applied?.optString("error") == "changed")
                    "Your reading data changed while importing. Try again." else "The reading data couldn't be saved, so nothing was changed.")
                return@launch
            }
            var failed = 0
            withContext(Dispatchers.IO) {
                if (shelfPlan.changed && !ShelfStore(activity).save(shelfPlan.shelves)) failed++
                val books = File(activity.filesDir, "books")
                fills.progress.forEach { (id, json) ->
                    val file = DataImport.progressFile(books, id)
                    if (file == null || !DataImport.writeProgress(file, json)) failed++
                }
                val recency = BookRecency(activity)
                fills.recency.forEach { (id, t) -> recency.opened(id, t) }
            }
            val added = DataImport.result(p, replaced).joinToString("\n") { "• $it" }
            problem("Data imported", added + (if (failed > 0) "\n\nSome shelves or Library progress couldn't be saved." else "") +
                "\n\nUndo last import, below Import data, takes it back.")
            undoChanged()
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            problem("Import stopped", "Something went wrong. Anything already imported can be taken back with Undo last import.")
            undoChanged()
        } finally { importing = false; busy = false; release() }
    }

    /** "Imported 27 Nov 2026, 03:40 from pensieve-data-2026-11-27.json"; null when there is nothing to undo. */
    fun undoLabel(): String? = ImportUndo(activity).read()?.let { r ->
        "Imported " + DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(r.optLong("time"))) +
            " from " + r.optString("source", "a file")
    }

    fun undo() {
        val record = ImportUndo(activity).read() ?: return
        if (busy) return
        LibraryDialog.confirm(activity, "Undo last import?",
            "${undoLabel()}. This removes the highlights, bookmarks, reading places, settings and shelf entries it added, " +
                "and puts back highlights it replaced. Anything you've changed since is kept. Colours it added stay.", "Undo") {
            busy = true
            scope.launch {
                try {
                    val result = DataImport.answer(store(DataImport.undoScript(record.getJSONObject("storage"))))
                    if (result?.optBoolean("ok") != true) { problem("Couldn't undo", "Nothing was changed. Try again."); return@launch }
                    var kept = result.optInt("kept") + record.optInt("kept")
                    val left = withContext(Dispatchers.IO) {
                        val sh = record.optJSONObject("shelves") ?: JSONObject()
                        val created = sh.optJSONArray("created") ?: JSONArray()
                        val added = sh.optJSONArray("added") ?: JSONArray()
                        val store = ShelfStore(activity)
                        val current = store.all()
                        val next = DataImport.undoShelves(current, (0 until created.length()).map { created.getString(it) },
                            (0 until added.length()).map { added.getJSONArray(it).let { a -> a.getString(0) to a.getString(1) } })
                        val shelvesFailed = next != current && !store.save(next)
                        val progressLeft = mutableListOf<JSONObject>()
                        val books = File(activity.filesDir, "books")
                        val progress = record.optJSONArray("progress") ?: JSONArray()
                        repeat(progress.length()) { i ->
                            val e = progress.getJSONObject(i)
                            val file = DataImport.progressFile(books, e.getString("id"))
                            val now = try { file?.takeIf { it.isFile }?.let { JSONObject(it.readText()).toString() } } catch (_: Exception) { null }
                            if (file != null && now == JSONObject(e.getString("after")).toString()) { if (!file.delete()) progressLeft += e }
                            else if (now != null) kept++
                        }
                        val recency = BookRecency(activity)
                        val times = record.optJSONArray("recency") ?: JSONArray()
                        repeat(times.length()) { i ->
                            val e = times.getJSONObject(i)
                            if (recency.time(e.getString("id")) == e.getLong("after")) recency.remove(e.getString("id")) else kept++
                        }
                        // Anything that couldn't be changed back stays for Undo to try again.
                        DataImport.undoLeft(record, shelvesFailed, progressLeft, kept).also { left ->
                            if (left == null) ImportUndo(activity).clear() else ImportUndo(activity).save(left)
                        }
                    }
                    if (left != null) {
                        problem("Undo isn't finished", "The highlights, bookmarks and reading places were taken back, but some " +
                            "shelves or Library progress couldn't be changed back. Undo last import, below Import data, tries again.")
                        return@launch
                    }
                    toast(if (kept == 0) "Import undone" else "Import undone; $kept item${if (kept == 1) "" else "s"} changed since ${if (kept == 1) "was" else "were"} kept")
                } catch (e: Exception) {
                    if (e is CancellationException) throw e
                    problem("Couldn't undo", "Something went wrong. Try again.")
                } finally { busy = false; undoChanged() }
            }
        }
    }
}
