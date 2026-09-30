package com.bookshelf.reader

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.TextWatcher
import android.util.TypedValue
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.TextView
import android.widget.Toast
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.view.Gravity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.floatingactionbutton.FloatingActionButton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var repo: BookRepository
    private lateinit var shelf: RecyclerView
    private lateinit var adapter: ShelfAdapter
    private lateinit var sortButton: TextView
    private lateinit var searchInput: EditText
    private val importMutex = Mutex()

    private val mainHandler = Handler(Looper.getMainLooper())
    private val coverCache = HashMap<String, Bitmap>()
    private var sortOrder = "recent"   // recent | title | author
    private lateinit var shelfStore: ShelfStore
    private var shelves: MutableList<Shelf> = mutableListOf()
    private var activeShelf: String? = null   // null = All books
    private var allBooks: List<BookMeta> = emptyList()
    private lateinit var chipsRow: LinearLayout

    private val pickEpub =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            if (uri != null) doImport(uri)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        sortOrder = getSharedPreferences("shelf", MODE_PRIVATE).getString("sort", "recent") ?: "recent"

        repo = BookRepository(this)
        shelfStore = ShelfStore(this)
        chipsRow = findViewById(R.id.shelf_chips)
        shelf = findViewById(R.id.shelf)
        shelf.layoutManager = GridLayoutManager(this, 3)
        adapter = ShelfAdapter(
            onClick = { openBook(it) },
            onLongClick = { bookActions(it) },
            coverLoader = ::loadCover,
        )
        shelf.adapter = adapter

        sortButton = findViewById(R.id.sort_button)
        sortButton.setOnClickListener { cycleSort() }
        updateSortLabel()
        searchInput = findViewById(R.id.search_input)
        searchInput.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) { adapter.filter(s?.toString() ?: "") }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })

        findViewById<FloatingActionButton>(R.id.fab_import).setOnClickListener {
            pickEpub.launch(arrayOf("application/epub+zip", "application/octet-stream", "application/zip"))
        }

        // opened via file manager (VIEW epub) - consume once only on fresh launch
        if (savedInstanceState == null) {
            intent?.data?.let { uri ->
                intent?.data = null
                doImport(uri)
            }
        }
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent?.data?.let { uri ->
            intent.data = null
            doImport(uri)
        }
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun refresh() {
        CoroutineScope(Dispatchers.IO).launch {
            val books = repo.all()
            allBooks = books
            shelves = shelfStore.all()
            val visible = if (activeShelf == null) books
                else books.filter { shelves.find { s -> s.id == activeShelf }?.books?.contains(it.id) == true }
            val sorted = sortBooks(visible)
            withContext(Dispatchers.Main) {
                adapter.submit(sorted)
                rebuildChips()
            }
        }
    }

    /* horizontal shelf chips: [All] [user shelves…] [+ New shelf] */
    private fun rebuildChips() {
        chipsRow.removeAllViews()
        fun chip(label: String, active: Boolean, tag: String?, longPress: (() -> Unit)? = null): android.widget.TextView {
            val t = android.widget.TextView(this)
            t.text = label
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            t.setPadding(36, 16, 36, 16)
            t.minHeight = 72
            t.gravity = Gravity.CENTER
            t.setTextColor(if (active) 0xff17130e.toInt() else 0xffb8a888.toInt())
            t.background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 40f
                setColor(if (active) 0xffc9973f.toInt() else 0xff2a2118.toInt())
                setStroke(2, if (active) 0xffc9973f.toInt() else 0xff4a3a26.toInt())
            }
            t.setOnClickListener { activeShelf = tag; refresh() }
            if (longPress != null) t.setOnLongClickListener { longPress(); true }
            return t
        }
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = 20; gravity = Gravity.CENTER_VERTICAL }
        chipsRow.addView(chip("All", activeShelf == null, null), lp)
        for (sh in shelves) {
            chipsRow.addView(chip(sh.name, activeShelf == sh.id, sh.id) { manageShelf(sh) },
                LinearLayout.LayoutParams(lp).apply { marginEnd = 20 })
        }
        val add = android.widget.TextView(this)
        add.text = "＋ Shelf"
        add.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        add.setPadding(36, 16, 36, 16)
        add.setTextColor(0xffc9973f.toInt())
        add.background = android.graphics.drawable.GradientDrawable().apply {
            cornerRadius = 40f; setColor(0x00000000)
            setStroke(2, 0xff6d5842.toInt())
        }
        add.setOnClickListener { createShelfDialog() }
        chipsRow.addView(add, LinearLayout.LayoutParams(lp))
    }

    private fun createShelfDialog() {
        val input = EditText(this).apply { hint = "Shelf name" }
        AlertDialog.Builder(this)
            .setTitle("New shelf")
            .setView(input)
            .setPositiveButton("Create") { _, _ ->
                val name = input.text.toString().trim()
                if (name.isNotEmpty()) {
                    shelves.add(Shelf("s" + System.currentTimeMillis(), name, mutableListOf()))
                    shelfStore.save(shelves)
                    refresh()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun manageShelf(target: Shelf) {
        val options = arrayOf("Rename shelf", "Delete shelf")
        AlertDialog.Builder(this)
            .setTitle(target.name)
            .setItems(options) { _, which ->
                when (which) {
                    0 -> {
                        val input = EditText(this).apply { setText(target.name) }
                        AlertDialog.Builder(this)
                            .setTitle("Rename shelf")
                            .setView(input)
                            .setPositiveButton("Rename") { _, _ ->
                                val n = input.text.toString().trim()
                                if (n.isNotEmpty()) {
                                    target.name = n
                                    shelfStore.save(shelves)
                                    refresh()
                                }
                            }
                            .setNegativeButton("Cancel", null)
                            .show()
                    }
                    1 -> {
                        shelves.remove(target)
                        if (activeShelf == target.id) activeShelf = null
                        shelfStore.save(shelves)
                        refresh()
                    }
                }
            }
            .show()
    }

    /* book actions: shelves membership + remove */
    private fun bookActions(meta: BookMeta) {
        val names = shelves.map { s -> s.name + (if (s.books.contains(meta.id)) "  ✓" else "") }.toTypedArray()
        val options = names + arrayOf("Remove from library")
        AlertDialog.Builder(this)
            .setTitle(meta.title)
            .setItems(options) { _, which ->
                if (which == options.size - 1) { confirmDelete(meta); return@setItems }
                val sh = shelves[which]
                if (sh.books.contains(meta.id)) sh.books.remove(meta.id)
                else sh.books.add(meta.id)
                shelfStore.save(shelves)
                Toast.makeText(this, sh.name, Toast.LENGTH_SHORT).show()
                refresh()
            }
            .show()
    }

    private fun sortBooks(books: List<BookMeta>): List<BookMeta> = when (sortOrder) {
        "title" -> books.sortedBy { it.title.lowercase() }
        "author" -> books.sortedBy { it.author.lowercase() }
        else -> books.sortedByDescending { progressOf(it) }  // recent/progress first
    }

    private fun progressOf(b: BookMeta): Double = try {
        val f = File(b.dir, "progress.json")
        if (f.isFile) JSONObject(f.readText()).optDouble("frac", 0.0) else 0.0
    } catch (_: Exception) { 0.0 }

    private fun cycleSort() {
        sortOrder = when (sortOrder) {
            "recent" -> "title"
            "title" -> "author"
            else -> "recent"
        }
        getSharedPreferences("shelf", MODE_PRIVATE).edit().putString("sort", sortOrder).apply()
        updateSortLabel()
        refresh()
    }

    private fun updateSortLabel() {
        sortButton.text = when (sortOrder) {
            "title" -> "A–Z"
            "author" -> "Author"
            else -> "Recent"
        }
    }

    private fun confirmDelete(meta: BookMeta) {
        AlertDialog.Builder(this)
            .setTitle("Remove book")
            .setMessage("Remove \"${meta.title}\" from the library? The imported copy is deleted; your epub file stays where it is.")
            .setPositiveButton("Remove") { _, _ ->
                CoroutineScope(Dispatchers.IO).launch {
                    val ok = repo.delete(meta.id)
                    withContext(Dispatchers.Main) {
                        if (ok) {
                            Toast.makeText(this@MainActivity, "Removed", Toast.LENGTH_SHORT).show()
                            refresh()
                        } else {
                            Toast.makeText(this@MainActivity, "Failed to remove book", Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    /* decode covers off-thread, downsampled to roughly thumbnail size —
     * full-size decodes on the UI thread dominated cold start (~1s) */
    private fun decodeSampled(path: String, reqW: Int, reqH: Int): Bitmap? {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, opts)
        var sample = 1
        while (opts.outWidth / (sample * 2) >= reqW && opts.outHeight / (sample * 2) >= reqH) sample *= 2
        return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
    }

    @Synchronized
    private fun loadCover(path: String, into: (Bitmap?) -> Unit) {
        coverCache[path]?.let { into(it); return }
        CoroutineScope(Dispatchers.IO).launch {
            val bmp = try { decodeSampled(path, 256, 384) } catch (e: Exception) { null }
            if (bmp != null) synchronized(this@MainActivity) { coverCache[path] = bmp }
            mainHandler.post { into(bmp) }
        }
    }

    private fun doImport(uri: android.net.Uri) {
        Toast.makeText(this, R.string.importing, Toast.LENGTH_SHORT).show()
        CoroutineScope(Dispatchers.IO).launch {
            val id = importMutex.withLock {
                try {
                    BookImporter.importFromUri(this@MainActivity, uri)
                } catch (e: Exception) {
                    if (BuildConfig.DEBUG) android.util.Log.e("ReaderImport", "EPUB import failed", e)
                    null
                }
            }
            withContext(Dispatchers.Main) {
                if (id != null) {
                    Toast.makeText(this@MainActivity, R.string.imported, Toast.LENGTH_SHORT).show()
                    refresh()
                } else {
                    Toast.makeText(this@MainActivity, R.string.import_failed, Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun openBook(meta: BookMeta) {
        val i = Intent(this, ReaderActivity::class.java)
        i.putExtra("book", meta.id)
        startActivity(i)
    }

    inner class ShelfAdapter(
        private val onClick: (BookMeta) -> Unit,
        private val onLongClick: (BookMeta) -> Unit,
        private val coverLoader: (String, (Bitmap?) -> Unit) -> Unit,
    ) : RecyclerView.Adapter<ShelfAdapter.VH>() {

        private var items: List<BookMeta> = emptyList()
        private var shown: List<BookMeta> = emptyList()
        private val progressCache = mutableMapOf<String, JSONObject?>()

        fun submit(list: List<BookMeta>) {
            items = list
            progressCache.clear()
            applyFilter()
        }

        fun filter(q: String) { applyFilter(q) }

        private fun applyFilter(q: String? = null) {
            val query = (q ?: searchInput.text.toString()).trim().lowercase()
            shown = if (query.isEmpty()) items
            else items.filter {
                it.title.lowercase().contains(query) || it.author.lowercase().contains(query)
            }
            notifyDataSetChanged()
        }

        override fun getItemCount() = shown.size

        override fun onCreateViewHolder(parent: android.view.ViewGroup, viewType: Int): VH {
            val v = layoutInflater.inflate(R.layout.item_book, parent, false)
            return VH(v)
        }

        override fun onBindViewHolder(holder: VH, position: Int) {
            val b = shown[position]
            holder.title.text = b.title
            holder.author.text = b.author
            val coverFile = b.cover
            holder.boundBookId = b.id
            holder.cover.setImageResource(android.R.color.darker_gray)
            if (coverFile != null && coverFile.isFile) {
                coverLoader(coverFile.absolutePath) { bmp ->
                    if (holder.boundBookId == b.id && holder.bindingAdapterPosition != RecyclerView.NO_POSITION) {
                        if (bmp == null) holder.cover.setImageResource(android.R.color.darker_gray)
                        else holder.cover.setImageBitmap(bmp)
                    }
                }
            }
            /* reading-progress badge from the reader's last onPause snapshot */
            val prog = progressCache.getOrPut(b.id) { readProgress(b) }
            if (prog != null && prog.optDouble("frac", 0.0) > 0.005) {
                val frac = prog.optDouble("frac", 0.0)
                val pct = (frac * 100).toInt().coerceIn(1, 100)
                holder.progressWrap.visibility = View.VISIBLE
                holder.progressLabel.text = String.format("%d%% · %s", pct,
                    prog.optString("title", ""))
                holder.progressBar.progress = pct
            } else {
                holder.progressWrap.visibility = View.GONE
            }
            holder.itemView.setOnClickListener { onClick(b) }
            holder.itemView.setOnLongClickListener { onLongClick(b); true }
        }

        private fun readProgress(b: BookMeta): JSONObject? = try {
            val f = File(b.dir, "progress.json")
            if (f.isFile) JSONObject(f.readText()) else null
        } catch (_: Exception) { null }

        inner class VH(v: View) : RecyclerView.ViewHolder(v) {
            var boundBookId: String? = null
            val cover: ImageView = v.findViewById(R.id.cover)
            val title: TextView = v.findViewById(R.id.book_title)
            val author: TextView = v.findViewById(R.id.book_author)
            val progressWrap: View = v.findViewById(R.id.progress_wrap)
            val progressLabel: TextView = v.findViewById(R.id.progress_label)
            val progressBar: android.widget.ProgressBar = v.findViewById(R.id.progress_bar)
        }
    }
}
