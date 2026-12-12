package com.bookshelf.reader

import android.animation.ValueAnimator
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.text.TextUtils
import android.util.LruCache
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.*
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.PagerSnapHelper
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Native launch dashboard and a separate, cover-led library. */
class MainActivity : AppCompatActivity() {
    /** The theme this activity was built with; a change in Settings rebuilds it. */
    private lateinit var t: AppTheme
    /** Ink and Paper lay Home, Library and Shelves out as their Round 1 boards do. */
    private val ink get() = t.id == AppTheme.INK
    private val paper get() = t.id == AppTheme.PAPER
    /** What the two board layouts share: a flat tab bar, a serif title, ruled shelf rows. */
    private val boards get() = ink || paper
    private lateinit var headingSub: TextView
    private lateinit var searchButton: ImageView
    private lateinit var headerRule: View
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var refreshJob: Job? = null
    private val importMutex = Mutex()
    private val covers = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    private lateinit var repo: BookRepository
    private lateinit var shelfStore: ShelfStore
    private lateinit var recency: BookRecency
    private var shelves: MutableList<Shelf> = mutableListOf()
    private var books: List<LibraryBook> = emptyList()
    private var dataLoaded = false
    private var shown: List<LibraryBook> = emptyList()
    private var activeShelf: String? = null
    private var status = "all"
    private var sortOrder = "recent"
    private var page = "home"
    private var selectedId: String? = null
    private var searchVisible = false
    private var gridMode = false
    /** Ink's Library shows a grid or a ruled list, as on its board; Paper's is always the list. */
    private var inkList = false
    private var gridAnchorId: String? = null
    private var gridAnchorOffset = 0
    private var gridAnchorColumns = 0
    private var gridCoverMaxHeight = Int.MAX_VALUE
    private lateinit var host: FrameLayout
    private lateinit var heading: TextView
    private lateinit var home: ScrollView
    private lateinit var homeContent: LinearLayout
    private lateinit var galleryPage: LinearLayout
    private lateinit var galleryStage: LinearLayout
    private lateinit var bookGrid: RecyclerView
    private lateinit var gridAdapter: BookGridAdapter
    private lateinit var coverViewButton: ImageView
    private lateinit var gridViewButton: ImageView
    private lateinit var collections: ScrollView
    private lateinit var collectionContent: LinearLayout
    private lateinit var searchInput: EditText
    private lateinit var chips: LinearLayout
    private lateinit var sortButton: TextView
    private lateinit var carousel: RecyclerView
    private lateinit var galleryAdapter: CoverAdapter
    private lateinit var galleryTitle: TextView
    private lateinit var galleryAuthor: TextView
    private lateinit var galleryLocation: TextView
    private lateinit var galleryProgress: ProgressBar
    private lateinit var galleryIndex: TextView
    private lateinit var galleryEmpty: LinearLayout
    private lateinit var galleryDetails: LinearLayout
    private lateinit var readButton: TextView
    private val nav = mutableMapOf<String, LinearLayout>()
    private val navIcons = mutableMapOf<String, ImageView>()
    private val snap = PagerSnapHelper()
    private var itemWidth = 0
    private var resumeCover: ImageView? = null
    private var coverTransition: ValueAnimator? = null
    private var transitionOverlay: ImageView? = null
    private var transitionTarget: ImageView? = null
    private var transitionGeneration = 0
    private val pickEpub = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) doImport(uri)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        t = AppTheme.of(this)
        if (!t.dark) setTheme(R.style.Theme_Bookshelf_Library_Paper)
        super.onCreate(savedInstanceState)
        t.applyTo(this)
        repo = BookRepository(this)
        shelfStore = ShelfStore(this)
        recency = BookRecency(this)
        sortOrder = getSharedPreferences("shelf", MODE_PRIVATE).getString("sort", "recent") ?: "recent"
        // Ink and Paper have no cover carousel: their Library is a grid or a list. Classic keeps its own choice.
        gridMode = boards || getSharedPreferences("shelf", MODE_PRIVATE).getString("library_view", "covers") == "grid"
        inkList = getSharedPreferences("shelf", MODE_PRIVATE).getString("ink_library_view", "grid") == "list"
        gridAnchorId = savedInstanceState?.getString("gridAnchor")
        gridAnchorOffset = savedInstanceState?.getInt("gridOffset") ?: 0
        gridAnchorColumns = savedInstanceState?.getInt("gridColumns") ?: 0
        page = savedInstanceState?.getString("page") ?: "home"
        activeShelf = savedInstanceState?.getString("shelf")
        status = savedInstanceState?.getString("status") ?: "all"
        selectedId = savedInstanceState?.getString("selected")
        searchVisible = savedInstanceState?.getBoolean("searchVisible") ?: false
        buildUi()
        searchInput.setText(savedInstanceState?.getString("query") ?: "")
        showPage(page, false)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    page == "library" && (searchVisible || searchInput.text.isNotEmpty()) -> {
                        searchInput.setText(""); searchVisible = false; updateSearch(); hideKeyboard()
                    }
                    page != "home" -> showPage("home")
                    else -> { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
                }
            }
        })
        if (savedInstanceState == null) intent?.data?.let { intent.data = null; doImport(it) }
        offerDownloads()
    }

    /**
     * Once, on the first launch: the downloads some features need (Downloads.kt). Whatever the
     * answer, they stay in Settings, under Downloads. Turning the phone asks again.
     */
    private fun offerDownloads() {
        val settings = AppSettings(this)
        if (settings.downloadsOffered) return
        val downloads = Downloads.of(this)
        val missing = Downloads.all.filter { !downloads.isReady(it) && !downloads.isActive(it) }
        if (missing.isEmpty()) { settings.downloadsOffered = true; return }
        val ask = LibraryDialog(this, "Download for offline use?")
        fun line(value: String, size: Float = 15f, color: Int = ask.t.text, gap: Int = 12) =
            ask.body.addView(ask.label(value, size, color).apply { setLineSpacing(ask.dp(3).toFloat(), 1f) },
                LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = ask.dp(gap) })
        line("Some features need a one-time download. After that they work without internet.", 16f)
        for (item in missing) {
            line("${item.title} · ${Downloads.megabytes(downloads.bytesLeft(item))}", 15f, ask.t.text, 2)
            line(item.about, 14f, ask.t.sub)
        }
        if (downloads.isMetered()) line("You’re on mobile data, so Wi-Fi may be better.", 14f, ask.t.sub)
        line("You can also download ${if (missing.size > 1) "them" else "it"} later in Settings, under Downloads.", 14f, ask.t.sub, 0)
        ask.buttons(if (missing.size > 1) "Download all" else "Download", cancelLabel = "Later") {
            for (item in missing) downloads.start(item)
            ask.dismiss()
            Toast.makeText(this, "Downloading. Settings, under Downloads, shows how far it’s got.", Toast.LENGTH_LONG).show()
        }
        ask.setOnDismissListener { if (!isChangingConfigurations) settings.downloadsOffered = true }
        ask.show()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        captureGridAnchor()
        outState.putString("page", page)
        outState.putString("shelf", activeShelf)
        outState.putString("status", status)
        outState.putString("selected", selectedId)
        outState.putString("query", searchInput.text.toString())
        outState.putBoolean("searchVisible", searchVisible)
        outState.putString("gridAnchor", gridAnchorId)
        outState.putInt("gridOffset", gridAnchorOffset)
        outState.putInt("gridColumns", gridAnchorColumns)
        super.onSaveInstanceState(outState)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent); setIntent(intent)
        intent?.data?.let { intent.data = null; doImport(it) }
    }
    override fun onResume() {
        super.onResume()
        if (AppTheme.of(this) !== t) { recreate(); return }
        refresh()
        Downloads.of(this).resumeWanted()
    }
    override fun onPause() { captureGridAnchor(); super.onPause() }
    override fun onDestroy() { cancelTransition(); scope.cancel(); super.onDestroy() }

    private fun dp(value: Int) = (value * resources.displayMetrics.density + .5f).toInt()
    private fun column() = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    private fun row() = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    private fun text(value: String, size: Float = 14f, color: Int = t.text, serif: Boolean = false) = TextView(this).apply {
        text = value; textSize = size; setTextColor(color)
        if (serif) typeface = t.title(this@MainActivity) else t.ui(this@MainActivity)?.let { typeface = it }
    }
    private fun shape(color: Int, radius: Int = 24, border: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        if (border != null) setStroke(dp(1), border)
    }
    private fun clickable(view: View, color: Int, radius: Int = 24, action: () -> Unit) {
        view.background = RippleDrawable(ColorStateList.valueOf(t.ripple), shape(color, radius), shape(Color.WHITE, radius))
        view.isFocusable = true; view.setOnClickListener { action() }
    }
    private fun lp(w: Int = -1, h: Int = -2, gap: Int = 0) = LinearLayout.LayoutParams(w, h).apply { bottomMargin = dp(gap) }
    private fun button(label: String, color: Int = t.accent, action: () -> Unit) = text(label, 14f, t.onAccent).apply {
        gravity = Gravity.CENTER; minHeight = dp(48); setPadding(dp(18), dp(8), dp(18), dp(8))
        typeface = t.strong(this@MainActivity)
        clickable(this, color, if (ink) 12 else 24, action)
    }
    private fun icon(drawable: Int, description: String, action: () -> Unit) = ImageView(this).apply {
        setImageResource(drawable); imageTintList = ColorStateList.valueOf(t.sub)
        contentDescription = description; setPadding(dp(12), dp(12), dp(12), dp(12))
        clickable(this, t.ground, 24, action)
    }
    private fun progress(color: Int = t.link) = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
        max = 1000; progressTintList = ColorStateList.valueOf(color)
        progressBackgroundTintList = ColorStateList.valueOf(t.track)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    private fun cover(book: LibraryBook, w: Int, h: Int): ImageView = ImageView(this).apply {
        layoutParams = lp(dp(w), dp(h)); scaleType = ImageView.ScaleType.FIT_CENTER
        background = shape(t.coverWash, 6); clipToOutline = true
        contentDescription = "Cover of ${book.meta.title}"
        bindCover(this, book)
    }
    /** The boards' covers stand off the page on a soft shadow; Ink's also carry a faint light edge. */
    private fun liftCover(view: ImageView, radius: Int, small: Boolean = false) {
        if (!boards) return
        // A tappable cover keeps its ripple, whose shape gives the same outline.
        if (view.background !is RippleDrawable) view.background = shape(t.coverWash, radius)
        view.clipToOutline = true
        view.elevation = dp(if (small) 2 else if (ink) 10 else 7).toFloat()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            view.outlineAmbientShadowColor = Color.BLACK; view.outlineSpotShadowColor = Color.BLACK
        }
        if (ink && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) view.foreground = shape(Color.TRANSPARENT, radius, 0x14ffffff)
    }
    private fun bindCover(view: ImageView, book: LibraryBook) {
        // The cover's cache key, so a load still running for a recycled view, or for a
        // removed book with the same id, can't put its picture here.
        val key = book.meta.coverKey ?: book.meta.id
        view.tag = key
        val file = book.meta.cover
        if (boards) {
            // Ink and Paper: a cover fills its frame as on the boards, and a book without one
            // gets a typeset cover; one still loading shows the frame's own wash.
            view.scaleType = ImageView.ScaleType.CENTER_CROP
            view.imageTintList = null
            if (file == null) view.setImageDrawable(TypesetCover(book.meta.title, book.meta.author, t.title(this), t.medium(this)))
            else view.setImageDrawable(null)
        } else {
            view.setImageResource(R.drawable.ic_library)
            view.imageTintList = ColorStateList.valueOf(t.sub)
        }
        if (file == null) return
        val cached = covers.get(key)
        if (cached != null) { view.imageTintList = null; view.setImageBitmap(cached); return }
        scope.launch {
            val bmp = withContext(Dispatchers.IO) {
                try {
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeFile(file.absolutePath, bounds)
                    var sample = 1
                    while (bounds.outWidth / (sample * 2) >= 480 && bounds.outHeight / (sample * 2) >= 720) sample *= 2
                    BitmapFactory.decodeFile(file.absolutePath, BitmapFactory.Options().apply { inSampleSize = sample })
                } catch (_: Exception) { null }
            }
            if (bmp != null) covers.put(key, bmp)
            if (view.tag == key && bmp != null) { view.imageTintList = null; view.setImageBitmap(bmp) }
            // A cover file that won't decode is drawn as a book without one.
            else if (view.tag == key && boards)
                view.setImageDrawable(TypesetCover(book.meta.title, book.meta.author, t.title(this@MainActivity), t.medium(this@MainActivity)))
        }
    }

    private fun buildUi() {
        val landscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val root = LinearLayout(this).apply {
            orientation = if (landscape) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            setBackgroundColor(t.ground)
        }
        val content = column()
        root.addView(content, if (landscape) LinearLayout.LayoutParams(0, -1, 1f) else LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        val header = row().apply { setPadding(dp(22), dp(if(landscape) 4 else 12), dp(12), dp(if(landscape) 4 else 10)) }
        val titles = column()
        if (!landscape && !boards) titles.addView(text("PENSIEVE", 10f, t.sub).apply { letterSpacing = .18f })
        heading = text("Home", if(landscape) 24f else 28f, serif = boards).apply { id = R.id.page_heading }
        titles.addView(heading)
        headingSub = text("", 13f, t.sub).apply { id = R.id.page_subheading; visibility = View.GONE }
        titles.addView(headingSub, lp(-1, -2).apply { topMargin = dp(2) })
        header.addView(titles, LinearLayout.LayoutParams(0, -2, 1f))
        searchButton = icon(R.drawable.ic_search, "Search books") {
            showLibrary()
            // Paper's Library always shows its search field; elsewhere the icon opens and closes it.
            if (!paper) { searchVisible = !searchVisible; updateSearch() }
            if (paper || searchVisible) {
                searchInput.requestFocus()
                (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(searchInput, InputMethodManager.SHOW_IMPLICIT)
            } else hideKeyboard()
        }.apply { id = R.id.search_button; if (boards) imageTintList = ColorStateList.valueOf(t.text) }
        header.addView(searchButton, lp(dp(48), dp(48)))
        header.addView(icon(R.drawable.ic_add, "Import EPUB") { importBook() }.apply {
            id = R.id.import_button; if (boards) imageTintList = ColorStateList.valueOf(t.text)
        }, lp(dp(48), dp(48)))
        content.addView(header)
        // Paper rules its Home masthead off from the page.
        headerRule = View(this).apply { setBackgroundColor(t.hairline); visibility = View.GONE }
        content.addView(headerRule, lp(-1, dp(1)).apply { marginStart = dp(20); marginEnd = dp(20) })
        host = FrameLayout(this).apply { id = R.id.library_host }
        content.addView(host, LinearLayout.LayoutParams(-1, 0, 1f))
        homeContent = column().apply { if (boards) setPadding(dp(20), dp(8), dp(20), dp(24)) else setPadding(dp(18), dp(4), dp(18), dp(12)) }
        home = ScrollView(this).apply { isFillViewport = true; isVerticalScrollBarEnabled = false; addView(homeContent) }
        host.addView(home, FrameLayout.LayoutParams(-1, -1))
        buildGallery()
        collectionContent = column().apply { if (boards) setPadding(dp(20), dp(8), dp(20), dp(24)) else setPadding(dp(18), dp(4), dp(18), dp(12)) }
        collections = ScrollView(this).apply { isVerticalScrollBarEnabled = false; addView(collectionContent) }
        host.addView(collections, FrameLayout.LayoutParams(-1, -1))
        val navigation = LinearLayout(this).apply {
            orientation = if (landscape) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            // Ink and Paper: a flat bar on the page colour, ruled off by a hairline.
            if (boards) setBackgroundColor(t.ground)
            else { background = shape(t.bar, 40); setPadding(dp(8), dp(6), dp(8), dp(6)); elevation = dp(6).toFloat() }
        }
        val destinations = if (boards) listOf(Triple("home", "Home", R.drawable.ic_board_home), Triple("library", "Library", R.drawable.ic_board_library),
                Triple("shelves", "Shelves", R.drawable.ic_board_shelves), Triple("settings", "Settings", R.drawable.ic_board_settings))
            else listOf(Triple("home", "Home", R.drawable.ic_home), Triple("library", "Library", R.drawable.ic_library), Triple("shelves", "Shelves", R.drawable.ic_shelves), Triple("settings", "Settings", R.drawable.ic_settings))
        for ((key, label, drawable) in destinations) {
            val tab = column().apply {
                gravity = Gravity.CENTER; setPadding(dp(2), dp(4), dp(2), dp(4))
                contentDescription = label; isFocusable = true
                id = when(key) { "home" -> R.id.nav_home; "library" -> R.id.nav_library; "shelves" -> R.id.nav_shelves; else -> R.id.nav_settings }
                setOnClickListener {
                    when (key) {
                        "settings" -> startActivity(Intent(this@MainActivity, SettingsActivity::class.java))
                        "library" -> showLibrary()
                        else -> showPage(key)
                    }
                }
            }
            val image = ImageView(this).apply { setImageResource(drawable); if (boards) setPadding(dp(12), dp(4), dp(12), dp(4)) else setPadding(dp(12), dp(8), dp(12), dp(8)) }
            tab.addView(image, lp(dp(48), if (boards) dp(32) else dp(36), 4))
            tab.addView(text(label, if (boards) 12f else 11f, t.sub).apply {
                gravity = Gravity.CENTER; includeFontPadding = false
                if (boards) typeface = t.medium(this@MainActivity)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, lp(-1, dp(18)))
            nav[key] = tab; navIcons[key] = image
            navigation.addView(tab, if (landscape) lp(dp(70), dp(70)) else LinearLayout.LayoutParams(0, dp(if (boards) 74 else 66), 1f))
        }
        if (boards) {
            root.addView(View(this).apply { setBackgroundColor(t.hairline) }, if (landscape) LinearLayout.LayoutParams(dp(1), -1) else LinearLayout.LayoutParams(-1, dp(1)))
            root.addView(navigation, if (landscape) LinearLayout.LayoutParams(dp(84), -1) else LinearLayout.LayoutParams(-1, -2))
        } else root.addView(navigation, LinearLayout.LayoutParams(if (landscape) -2 else minOf(resources.displayMetrics.widthPixels - dp(36), dp(420)), -2).apply {
            gravity = Gravity.CENTER
            if (landscape) { marginEnd = dp(12); marginStart = dp(8) }
            else { topMargin = dp(8); bottomMargin = dp(12) }
        })
    }

    private fun buildGallery() {
        galleryPage = column()
        val landscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        searchInput = EditText(this).apply {
            id = R.id.search_input; hint = "Search title or author"; setSingleLine(); textSize = 15f
            setTextColor(t.text); setHintTextColor(t.sub); setPadding(dp(18), 0, dp(18), 0)
            background = shape(t.bar, 24); t.ui(this@MainActivity)?.let { typeface = it }
            imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH
            setOnEditorActionListener { _, _, _ -> hideKeyboard(); clearFocus(); true }
            if (paper) {
                // Paper's board: a quiet field that is always there, with a leading search icon.
                hint = "Search titles and authors"; background = shape(t.bar, 10); setPadding(dp(14), 0, dp(14), 0)
                compoundDrawablePadding = dp(10)
                setCompoundDrawablesRelative(getDrawable(R.drawable.ic_search)?.mutate()?.apply {
                    setBounds(0, 0, dp(18), dp(18)); setTint(t.sub)
                }, null, null, null)
            }
        }
        if (paper) galleryPage.addView(searchInput, lp(-1, dp(44), 4).apply { marginStart = dp(20); marginEnd = dp(20); topMargin = dp(12) })
        else galleryPage.addView(searchInput, lp(-1, dp(48), 8).apply { marginStart = dp(18); marginEnd = dp(18) })
        searchInput.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) { if (::galleryAdapter.isInitialized && dataLoaded) updateGallery() }
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
        })
        chips = row().apply { id = R.id.library_tabs; if (boards) setPadding(dp(20), 0, dp(20), 0) else setPadding(dp(18), 0, dp(18), 0) }
        val scroller = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(chips) }
        if (!landscape) galleryPage.addView(scroller, lp(-1, dp(if (ink) 44 else if (paper) 52 else 42), if (boards) 0 else 4))
        // Ink: the filters are tabs over a hairline, as on its Library board.
        if (!landscape && ink) galleryPage.addView(View(this).apply { setBackgroundColor(t.hairline) }, lp(-1, dp(1)))
        val sortRow = row().apply { if (boards) setPadding(dp(20), dp(if (ink) 6 else 0), dp(12), 0) else setPadding(dp(22), 0, dp(18), 0) }
        galleryIndex = text("", 12f, t.sub).apply { id = R.id.gallery_index; maxLines = 1; ellipsize = TextUtils.TruncateAt.END }
        val sortColor = if (ink) t.quiet else if (paper) t.text else t.link
        sortButton = text("Recent ↓", if (boards) 13f else 12f, sortColor).apply {
            id = R.id.sort_button; gravity = Gravity.CENTER
            if (boards) {
                typeface = t.medium(this@MainActivity); setPadding(0, 0, dp(4), 0); compoundDrawablePadding = dp(6)
                setCompoundDrawablesRelativeWithIntrinsicBounds(null, null, getDrawable(R.drawable.ic_chevron_down)?.mutate()?.apply {
                    setBounds(0, 0, dp(16), dp(16)); setTint(sortColor)
                }, null)
            } else setPadding(dp(12), 0, dp(12), 0)
            clickable(this, t.ground) { chooseSort() }
        }
        if (boards) {
            // The book count sits under the page title instead.
            galleryIndex.visibility = View.GONE
            sortRow.addView(sortButton, lp(-2, dp(44)))
            sortRow.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        } else {
            sortRow.addView(galleryIndex, LinearLayout.LayoutParams(0, -2, 1f))
            sortRow.addView(sortButton, lp(-2, dp(44)))
        }
        val viewSwitch = row().apply { if (!boards) background = shape(t.bar, 22) }
        // Ink's board offers a grid and a list; Classic its cover carousel and a grid.
        coverViewButton = icon(if (ink) R.drawable.ic_board_grid else R.drawable.ic_cover_view, if (ink) "Show as grid" else "Cover view") {}
            .apply { id = R.id.library_cover_view }
        gridViewButton = icon(if (ink) R.drawable.ic_list else R.drawable.ic_grid, if (ink) "Show as list" else "Grid view") {}
            .apply { id = R.id.library_grid_view }
        viewSwitch.addView(coverViewButton, lp(dp(44), dp(44)))
        viewSwitch.addView(gridViewButton, lp(dp(44), dp(44)))
        // Paper's Library is only the list; its sort row names the column on the right instead.
        if (paper) sortRow.addView(text("Progress", 12f, t.sub).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO },
            lp(-2, -2).apply { marginEnd = dp(8) })
        else sortRow.addView(viewSwitch, lp(-2, dp(44)).apply { marginStart = dp(6) })
        if (landscape) {
            val controls = row()
            controls.addView(scroller, LinearLayout.LayoutParams(0, dp(42), 1f))
            controls.addView(sortRow, lp(dp(280), dp(44)))
            galleryPage.addView(controls)
        } else galleryPage.addView(sortRow)
        // Paper: a strong rule under the sort row heads the list.
        if (paper) galleryPage.addView(View(this).apply { setBackgroundColor(t.text) }, lp(-1, dp(1)).apply { marginStart = dp(20); marginEnd = dp(20) })
        val contentHost = FrameLayout(this)
        galleryPage.addView(contentHost, LinearLayout.LayoutParams(-1, 0, 1f))
        galleryStage = LinearLayout(this).apply { orientation = if (landscape) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL }
        val stage = galleryStage
        contentHost.addView(stage, FrameLayout.LayoutParams(-1, -1))
        val coverHost = FrameLayout(this)
        stage.addView(coverHost, if (landscape) LinearLayout.LayoutParams(0, -1, 1f) else LinearLayout.LayoutParams(-1, 0, 1f))
        carousel = object : RecyclerView(this) {
            override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
                super.onSizeChanged(w, h, oldw, oldh)
                val width = (w * .68f).toInt().coerceAtMost(dp(360))
                if (w > 0 && width != itemWidth) {
                    itemWidth = width
                    setPadding((w - width) / 2, dp(4), (w - width) / 2, dp(8))
                    // Use the actual viewport, not intermediate weighted-layout measures.
                    post { galleryAdapter.notifyDataSetChanged(); positionGallery() }
                }
            }
        }.apply {
            id = R.id.cover_gallery; layoutManager = LinearLayoutManager(this@MainActivity, RecyclerView.HORIZONTAL, false)
            clipToPadding = false; overScrollMode = View.OVER_SCROLL_NEVER; itemAnimator = null
            setPadding(0, dp(4), 0, dp(8))
        }
        galleryAdapter = CoverAdapter(); carousel.adapter = galleryAdapter; snap.attachToRecyclerView(carousel)
        coverHost.addView(carousel, FrameLayout.LayoutParams(-1, -1))
        galleryEmpty = column().apply { gravity = Gravity.CENTER; setPadding(dp(30), dp(24), dp(30), dp(24)) }
        carousel.setOnTouchListener { _, event ->
            if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN) cancelTransition()
            false
        }
        carousel.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(view: RecyclerView, dx: Int, dy: Int) { scaleCovers() }
            override fun onScrollStateChanged(view: RecyclerView, state: Int) {
                if (gridMode) return
                if (state == RecyclerView.SCROLL_STATE_IDLE) {
                    val center = snap.findSnapView(carousel.layoutManager) ?: return
                    val index = carousel.getChildAdapterPosition(center)
                    shown.getOrNull(index)?.let { selectedId = it.meta.id; updateDetails(it, index) }
                }
            }
        })
        galleryDetails = column().apply { gravity = Gravity.CENTER_HORIZONTAL; setPadding(dp(26), dp(10), dp(26), dp(4)) }
        if (landscape) {
            stage.addView(ScrollView(this).apply { isFillViewport = true; addView(galleryDetails) }, LinearLayout.LayoutParams(0, -1, 1f))
        } else stage.addView(galleryDetails, lp())
        galleryTitle = text("", 22f, t.text, true).apply { id = R.id.book_title; gravity = Gravity.CENTER; maxLines = 3; ellipsize = TextUtils.TruncateAt.END }
        galleryAuthor = text("", 13f, t.sub).apply { gravity = Gravity.CENTER; maxLines = 2; ellipsize = TextUtils.TruncateAt.END }
        galleryLocation = text("", 12f, t.link).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END; gravity = Gravity.CENTER }
        galleryProgress = progress()
        galleryDetails.addView(galleryTitle, lp(-1, -2, 5)); galleryDetails.addView(galleryAuthor, lp(-1, -2, 12))
        galleryDetails.addView(galleryLocation, lp(-1, -2, 5)); galleryDetails.addView(galleryProgress, lp(dp(160), dp(4), 16))
        val actions = row().apply { gravity = Gravity.CENTER }
        readButton = button("Read") { currentBook()?.let { openBook(it.meta) } }.apply { id = R.id.read_book }
        // Inter runs wider than the phone's font: let the button grow to fit "Continue reading".
        if (t.uiFont != null) { readButton.minWidth = dp(160); readButton.maxLines = 1; actions.addView(readButton, lp(-2, dp(48))) }
        else actions.addView(readButton, lp(dp(160), dp(48)))
        actions.addView(icon(R.drawable.ic_more, "Book options") { currentBook()?.let { bookActions(it.meta) } }
            .apply { id = R.id.book_options }, lp(dp(48), dp(48)).apply { marginStart = dp(10) })
        galleryDetails.addView(actions)
        bookGrid = object : RecyclerView(this) {
            override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                val height = View.MeasureSpec.getSize(heightMeasureSpec)
                if (height > 0) gridCoverMaxHeight = (height * .54f).toInt().coerceAtLeast(dp(96))
                super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            }
            override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
                super.onSizeChanged(w, h, oldw, oldh)
                val columns = gridColumns(w)
                val manager = layoutManager as? GridLayoutManager ?: return
                if (gridAnchorColumns > 0 && gridAnchorColumns != columns) gridAnchorOffset = 0
                gridAnchorColumns = columns
                if (manager.spanCount != columns || h != oldh) {
                    manager.spanCount = columns
                    post { gridAdapter.notifyDataSetChanged(); positionGrid() }
                }
            }
        }.apply {
            id = R.id.book_grid; layoutManager = GridLayoutManager(this@MainActivity, 2)
            clipToPadding = false; itemAnimator = null
            if (!paper) addItemDecoration(object : RecyclerView.ItemDecoration() {
                override fun getItemOffsets(outRect: Rect, view: View, parent: RecyclerView, state: RecyclerView.State) {
                    if (ink && inkList) outRect.setEmpty() else if (ink) outRect.set(dp(7), 0, dp(7), dp(22)) else outRect.set(dp(6), 0, dp(6), dp(18))
                }
            })
            addOnScrollListener(object : RecyclerView.OnScrollListener() {
                override fun onScrollStateChanged(view: RecyclerView, state: Int) {
                    if (state == RecyclerView.SCROLL_STATE_IDLE) captureGridAnchor()
                }
            })
        }
        gridAdapter = BookGridAdapter(); bookGrid.adapter = gridAdapter
        applyGridPadding()
        contentHost.addView(bookGrid, FrameLayout.LayoutParams(-1, -1))
        contentHost.addView(galleryEmpty, FrameLayout.LayoutParams(-1, -1))
        applyLibraryPresentation()
        host.addView(galleryPage, FrameLayout.LayoutParams(-1, -1))
    }

    private fun captureGridAnchor() {
        if (!gridMode || !::bookGrid.isInitialized || shown.isEmpty()) return
        val manager = bookGrid.layoutManager as GridLayoutManager
        val first = manager.findFirstVisibleItemPosition()
        val book = shown.getOrNull(first) ?: return
        gridAnchorId = book.meta.id
        gridAnchorOffset = (manager.findViewByPosition(first)?.top ?: bookGrid.paddingTop) - bookGrid.paddingTop
        gridAnchorColumns = manager.spanCount
    }
    /** Rows of the boards' ruled list instead of cover tiles. */
    private val listRows get() = paper || (ink && inkList)
    private fun gridColumns(width: Int): Int {
        if (listRows) return 1
        val minimum = (dp(if (ink) 100 else 148) * resources.configuration.fontScale.coerceAtLeast(1f)).toInt()
        return ((width - bookGrid.paddingLeft - bookGrid.paddingRight) / minimum.coerceAtLeast(1)).coerceIn(1, 6)
    }
    private fun applyGridPadding() {
        // Ink's grid: 20 dp edges, 14 dp between columns and 22 dp between rows, as on its board.
        // The ruled lists: one row per book on the page's 20 dp edges.
        if (listRows) bookGrid.setPadding(dp(20), 0, dp(20), dp(20))
        else if (ink) bookGrid.setPadding(dp(13), dp(8), dp(13), dp(20))
        else bookGrid.setPadding(dp(12), dp(8), dp(12), dp(20))
    }
    private fun setInkList(list: Boolean) {
        if (inkList == list) return
        bookGrid.stopScroll(); captureGridAnchor(); gridAnchorOffset = 0
        inkList = list
        getSharedPreferences("shelf", MODE_PRIVATE).edit().putString("ink_library_view", if (list) "list" else "grid").apply()
        applyGridPadding()
        (bookGrid.layoutManager as GridLayoutManager).spanCount = gridColumns(bookGrid.width)
        bookGrid.invalidateItemDecorations()
        gridAdapter.notifyDataSetChanged(); applyLibraryPresentation(); bookGrid.post { positionGrid() }
    }
    private fun setLibraryView(grid: Boolean) {
        if (gridMode == grid) return
        cancelTransition(); carousel.stopScroll(); bookGrid.stopScroll()
        if (gridMode) { captureGridAnchor(); gridAnchorId?.let { selectedId = it } }
        else { gridAnchorId = selectedId; gridAnchorOffset = 0 }
        gridMode = grid
        getSharedPreferences("shelf", MODE_PRIVATE).edit().putString("library_view", if(grid) "grid" else "covers").apply()
        applyLibraryPresentation(); positionGallery()
    }
    private fun applyLibraryPresentation() {
        val empty = shown.isEmpty()
        galleryStage.visibility = if (!gridMode && !empty) View.VISIBLE else View.GONE
        bookGrid.visibility = if (gridMode && !empty) View.VISIBLE else View.GONE
        galleryEmpty.visibility = if (empty) View.VISIBLE else View.GONE
        val choices = if (ink) listOf(coverViewButton to !inkList, gridViewButton to inkList) else listOf(coverViewButton to !gridMode, gridViewButton to gridMode)
        for ((button, selected) in choices) {
            button.isSelected = selected
            if (boards) {
                button.imageTintList = ColorStateList.valueOf(if(selected) t.accent else t.faint)
                clickable(button, Color.TRANSPARENT, 22) { setInkList(button === gridViewButton) }
            } else {
                button.imageTintList = ColorStateList.valueOf(if(selected) t.onLink else t.sub)
                clickable(button, if(selected) t.link else Color.TRANSPARENT, 22) { setLibraryView(button === gridViewButton) }
            }
        }
        if (gridMode) galleryIndex.text = "${shown.size} ${if(shown.size == 1) "book" else "books"}"
    }
    private fun positionGrid() {
        if (!gridMode || shown.isEmpty()) return
        val index = shown.indexOfFirst { it.meta.id == gridAnchorId }.coerceAtLeast(0)
        (bookGrid.layoutManager as GridLayoutManager).scrollToPositionWithOffset(index, gridAnchorOffset)
    }

    private fun currentBook() = shown.firstOrNull { it.meta.id == selectedId }
    private fun hideKeyboard() {
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(searchInput.windowToken, 0)
        searchInput.clearFocus()
    }
    private fun updateSearch() { searchInput.visibility = if (searchVisible || paper) View.VISIBLE else View.GONE }
    private fun showLibrary(focusId: String? = null, shelfId: String? = null, filter: String = "all") {
        activeShelf = shelfId; status = filter
        if (page != "library") searchVisible = false
        if (page != "library" || focusId != null || shelfId != null || filter != "all") searchInput.setText("")
        if (focusId != null) { selectedId = focusId; gridAnchorId = focusId; gridAnchorOffset = 0 }
        if (page != "library" && focusId == null) selectedId = LibraryCatalog.resume(books)?.meta?.id ?: selectedId
        updateGallery(resetGrid = focusId == null); showPage("library")
    }
    private fun showPage(destination: String, animate: Boolean = true) {
        home.animate().cancel(); galleryPage.animate().cancel(); collections.animate().cancel()
        home.alpha = 1f; galleryPage.alpha = 1f; collections.alpha = 1f
        val old = page
        val from = Rect()
        val canExpand = !gridMode && old == "home" && destination == "library" && resumeCover?.getGlobalVisibleRect(from) == true
        cancelTransition(); hideKeyboard(); page = destination
        heading.text = when(page) { "library" -> "Library"; "shelves" -> "Shelves"; else -> if (boards) "Pensieve" else "Home" }
        val portrait = resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
        if (ink && portrait) heading.textSize = if (page == "home") 24f else 30f
        if (paper) {
            // Paper's masthead: the name in italic on Home, large roman page titles elsewhere.
            heading.typeface = if (page == "home") t.titleItalic(this) else t.title(this)
            if (portrait) heading.textSize = if (page == "home") 27f else 36f
            headerRule.visibility = if (page == "home") View.VISIBLE else View.GONE
            // The Library has its own search field, so the header icon would only repeat it.
            searchButton.visibility = if (page == "library") View.GONE else View.VISIBLE
        }
        updateHeadingSub()
        home.visibility = if (page == "home") View.VISIBLE else View.GONE
        galleryPage.visibility = if (page == "library") View.VISIBLE else View.GONE
        collections.visibility = if (page == "shelves") View.VISIBLE else View.GONE
        updateSearch()
        for ((key, tab) in nav) {
            val selected = key == page; tab.isSelected = selected
            val image = navIcons.getValue(key)
            if (boards) {
                image.imageTintList = ColorStateList.valueOf(if (selected) t.accent else t.faint)
                val label = tab.getChildAt(1) as TextView
                label.setTextColor(if (selected) t.accent else t.faint)
                if (paper) label.typeface = if (selected) t.strong(this) else t.medium(this)
            } else {
                image.background = shape(if (selected) t.accent else Color.TRANSPARENT, 30)
                image.imageTintList = ColorStateList.valueOf(if (selected) t.onAccent else t.sub)
                (tab.getChildAt(1) as TextView).setTextColor(if (selected) t.text else t.sub)
            }
        }
        if (animate && old != page) {
            val target: View = when(page) { "library" -> galleryPage; "shelves" -> collections; else -> home }
            target.alpha = 0f; target.animate().alpha(1f).setDuration(180).start()
            if (canExpand && selectedId == LibraryCatalog.resume(books)?.meta?.id) expandResumeCover(from)
        }
    }

    /** Ink's and Paper's page titles carry the counts: "14 books · 13 opened", "2 shelves · 9 books shelved". */
    private fun updateHeadingSub() {
        val show = boards && (page == "library" || page == "shelves") && dataLoaded
        headingSub.visibility = if (show) View.VISIBLE else View.GONE
        fun bookCount(n: Int) = "$n ${if (n == 1) "book" else "books"}"
        if (show && page == "library") headingSub.text = "${bookCount(books.size)} · ${books.count { it.started }} opened"
        if (show && page == "shelves") {
            val shelved = books.count { b -> shelves.any { b.meta.id in it.books } }
            headingSub.text = "${shelves.size} ${if (shelves.size == 1) "shelf" else "shelves"} · ${bookCount(shelved)} shelved"
        }
    }

    private fun refresh() {
        refreshJob?.cancel()
        refreshJob = scope.launch {
            val result = withContext(Dispatchers.IO) {
                val items = repo.all().map { LibraryCatalog.read(it, recency.time(it.id)) }
                items to shelfStore.all()
            }
            books = result.first; shelves = result.second; dataLoaded = true
            if (activeShelf != null && shelves.none { it.id == activeShelf }) activeShelf = null
            buildHome(); buildCollections(); updateGallery(resetGrid = false); updateHeadingSub()
        }
    }
    private fun section(label: String, action: (() -> Unit)? = null): LinearLayout = row().apply {
        setPadding(dp(4), dp(6), dp(4), dp(10))
        addView(text(label, 18f, t.text, true), LinearLayout.LayoutParams(0, -2, 1f))
        if (action != null) addView(text("View all →", 12f, t.link).apply {
            gravity = Gravity.CENTER; minHeight = dp(44); clickable(this, t.ground, action = action)
        })
    }
    private fun buildHome() {
        homeContent.removeAllViews(); resumeCover = null
        if (books.isEmpty()) {
            homeContent.addView(emptyState("Your next chapter starts here", "Import an EPUB to start your personal library.", "Import EPUB", ::importBook), lp(-1, dp(300), 12))
            return
        }
        val resume = LibraryCatalog.resume(books) ?: LibraryCatalog.select(books).first()
        if (ink) { buildInkHome(resume); return }
        if (paper) { buildPaperHome(resume); return }
        val hero = row().apply { setPadding(dp(16), dp(18), dp(14), dp(18)); id = R.id.resume_card }
        clickable(hero, t.hero) { openBook(resume.meta) }
        hero.setOnLongClickListener { bookActions(resume.meta); true }
        val image = cover(resume, 70, 108); resumeCover = image
        hero.addView(image)
        val info = column().apply { setPadding(dp(14), 0, dp(8), 0) }
        info.addView(text(if (resume.started) "Pick up where you left off" else "Your next read", 11f, t.link), lp(-1, -2, 6))
        info.addView(text(resume.meta.title, 19f, t.text, true).apply { maxLines = 3; ellipsize = TextUtils.TruncateAt.END }, lp(-1, -2, 7))
        info.addView(text(resume.locationLabel, 11f, t.link).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }, lp(-1, -2, 8))
        info.addView(progress().apply { progress = resume.chapterProgress }, lp(-1, dp(4)))
        hero.addView(info, LinearLayout.LayoutParams(0, -2, 1f))
        hero.addView(icon(R.drawable.ic_arrow, "Continue ${resume.meta.title}") { openBook(resume.meta) }.apply {
            imageTintList = ColorStateList.valueOf(t.onLink); background = shape(t.link, 24)
        }, lp(dp(42), dp(42)))
        homeContent.addView(hero, lp(-1, -2, 10))
        val stats = row()
        stats.addView(countTile(books.size.toString(), "books in your library", t.stats[0]) { showLibrary() }, LinearLayout.LayoutParams(0, dp(76), 1f).apply { marginEnd = dp(8) })
        stats.addView(countTile(books.count { it.started }.toString(), "books opened", t.stats[1]) { showLibrary(filter = "reading") }, LinearLayout.LayoutParams(0, dp(76), 1f))
        homeContent.addView(stats, lp(-1, -2, 6))
        homeContent.addView(section("On your bookshelf") { showLibrary() })
        val picks = LibraryCatalog.select(books, sort = "recent").filter { it.meta.id != resume.meta.id }.take(3)
        if (picks.isNotEmpty()) {
            val bento = row().apply { gravity = Gravity.TOP }
            bento.addView(featureTile(picks.first()), LinearLayout.LayoutParams(0, dp(256), 1f).apply { marginEnd = dp(8) })
            val side = column()
            picks.drop(1).forEachIndexed { i, b -> side.addView(compactTile(b, t.tiles[i + 1]), lp(-1, dp(124), 8)) }
            if (picks.size < 3) side.addView(countTile("Explore", "Browse every cover", t.tiles[2]) { showLibrary() }, lp(-1, dp(124)))
            bento.addView(side, LinearLayout.LayoutParams(0, -2, 1f)); homeContent.addView(bento, lp(-1, -2, 8))
        }
        homeContent.addView(section("Your shelves") { showPage("shelves") })
        val shelfRow = row()
        val unread = books.count { !it.started }
        shelfRow.addView(countTile("Unread", "$unread ${if(unread == 1) "book" else "books"}", t.tiles[2]) { showLibrary(filter = "unread") }, LinearLayout.LayoutParams(0, dp(86), 1f).apply { marginEnd = dp(8) })
        val firstShelf = shelves.firstOrNull()
        shelfRow.addView(if (firstShelf != null) countTile(firstShelf.name, "${LibraryCatalog.shelfCount(books, firstShelf)} books", t.stats[1]) { showLibrary(shelfId = firstShelf.id) }
            else countTile("Make a shelf", "Organize your books", t.stats[1]) { createShelfDialog() }, LinearLayout.LayoutParams(0, dp(86), 1f))
        homeContent.addView(shelfRow, lp(-1, -2, 8))
    }
    /* Ink, from its Round 1 boards: covers carry the colour, lists are ruled by hairlines. */
    private fun inkSection(label: String, link: String?, linkId: Int = View.NO_ID, action: (() -> Unit)?) = row().apply {
        minimumHeight = dp(44)
        addView(text(label, 19f, t.text, true).apply { androidx.core.view.ViewCompat.setAccessibilityHeading(this, true) },
            LinearLayout.LayoutParams(0, -2, 1f))
        if (link != null && action != null) addView(text(link, 14f, t.accent).apply {
            id = linkId; typeface = t.medium(this@MainActivity); gravity = Gravity.CENTER; minHeight = dp(44); setPadding(dp(8), 0, 0, 0)
            clickable(this, Color.TRANSPARENT, 8, action)
        })
    }
    private fun buildInkHome(resume: LibraryBook) {
        homeContent.addView(text(if (resume.started) "Continue reading" else "Your next read", 13f, t.sub), lp(-1, -2, 12))
        val hero = row().apply { gravity = Gravity.TOP; id = R.id.resume_card }
        val image = cover(resume, 104, 156).apply {
            resumeCover = this
            clickable(this, t.coverWash, 4) { openBook(resume.meta) }
            liftCover(this, 4)
            setOnLongClickListener { bookActions(resume.meta); true }
            contentDescription = "Open ${resume.meta.title}"
        }
        hero.addView(image)
        val info = column().apply { setPadding(dp(18), 0, 0, 0) }
        info.addView(text(resume.meta.title, 21f, t.text, true).apply { maxLines = 3; ellipsize = TextUtils.TruncateAt.END })
        info.addView(text(resume.meta.author, 14f, t.sub).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END }, lp(-1, -2).apply { topMargin = dp(4) })
        info.addView(View(this), LinearLayout.LayoutParams(-1, 0, 1f))
        info.addView(text(resume.locationLabel, 13f, t.quiet).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END })
        info.addView(progress(t.accent).apply { progress = resume.progress }, lp(-1, dp(3)).apply { topMargin = dp(10) })
        // The board's "34%" and "2 h 10 min left", once the reader has counted the book's words;
        // until then the section count says where you are.
        val percent = resume.percentLabel
        if (percent != null) info.addView(row().apply {
            addView(text(percent, 12f, t.sub).apply { fontFeatureSettings = "tnum" }, LinearLayout.LayoutParams(0, -2, 1f))
            resume.timeLeftLabel?.let { addView(text(it, 12f, t.sub)) }
        }, lp(-1, -2).apply { topMargin = dp(7) })
        else if (resume.started && resume.chapters > 0 && resume.chapterTitle.isNotBlank())
            info.addView(text("Section ${resume.chapter + 1} of ${resume.chapters}", 12f, t.sub), lp(-1, -2).apply { topMargin = dp(7) })
        hero.addView(info, LinearLayout.LayoutParams(0, -1, 1f))
        homeContent.addView(hero, lp(-1, -2))
        val resumeButton = row().apply {
            id = R.id.continue_book; gravity = Gravity.CENTER; isFocusable = true
            contentDescription = (if (resume.started) "Resume " else "Start ") + resume.meta.title
            clickable(this, t.accent, 12) { openBook(resume.meta) }
            addView(text(if (resume.started) "Resume reading" else "Start reading", 15f, t.onAccent).apply {
                typeface = t.strong(this@MainActivity); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            })
            addView(ImageView(this@MainActivity).apply {
                setImageResource(R.drawable.ic_arrow); imageTintList = ColorStateList.valueOf(t.onAccent)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, lp(dp(18), dp(18)).apply { marginStart = dp(8) })
        }
        homeContent.addView(resumeButton, lp(-1, dp(48)).apply { topMargin = dp(18) })

        val recent = LibraryCatalog.select(books, sort = "recent").filter { it.meta.id != resume.meta.id }.take(10)
        if (recent.isNotEmpty()) {
            homeContent.addView(inkSection("Recently opened", "See all") { showLibrary() }, lp(-1, -2, 8).apply { topMargin = dp(26) })
            val strip = row().apply { gravity = Gravity.TOP; id = R.id.recent_books; setPadding(0, 0, dp(20), dp(4)); clipToPadding = false }
            recent.forEachIndexed { i, book ->
                val tile = column().apply {
                    isFocusable = true; contentDescription = "Open ${book.meta.title}"
                    clickable(this, Color.TRANSPARENT, 6) { openBook(book.meta) }
                    setOnLongClickListener { bookActions(book.meta); true }
                }
                tile.addView(cover(book, 84, 126).apply { liftCover(this, 4); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
                tile.addView(progress(t.accent).apply { progress = book.progress }, lp(dp(84), dp(2)).apply { topMargin = dp(8) })
                tile.addView(text(book.meta.title, 12f, t.quiet).apply {
                    maxLines = 2; ellipsize = TextUtils.TruncateAt.END; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }, lp(dp(84), -2).apply { topMargin = dp(7) })
                strip.addView(tile, LinearLayout.LayoutParams(dp(84), -2).apply { if (i > 0) marginStart = dp(14) })
            }
            // The row runs off the right edge, as on the board.
            homeContent.addView(HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(strip) },
                lp(-1, -2).apply { marginEnd = -dp(20) })
        }

        homeContent.addView(inkSection("Shelves", "New shelf") { createShelfDialog() }, lp(-1, -2, 2).apply { topMargin = dp(26) })
        val unread = books.filter { !it.started }
        val rows = mutableListOf<View>()
        rows += shelfRow("Unread", unread.size, unread.firstOrNull(), empty = "0 books") { showLibrary(filter = "unread") }
        for (sh in shelves) rows += shelfRow(sh.name, LibraryCatalog.shelfCount(books, sh), books.firstOrNull { it.meta.id in sh.books },
            onLong = { manageShelf(sh) }) { showLibrary(shelfId = sh.id) }
        addRuled(homeContent, rows)
    }

    /* Paper, from its Round 1 boards: white, editorial type, strong rules over lists. */
    private fun paperSection(label: String, link: String?, linkId: Int = View.NO_ID, action: (() -> Unit)?) = column().apply {
        val top = row().apply { minimumHeight = dp(44) }
        top.addView(text(label, 21f, t.text, true).apply { androidx.core.view.ViewCompat.setAccessibilityHeading(this, true) },
            LinearLayout.LayoutParams(0, -2, 1f))
        if (link != null && action != null) top.addView(text(link, 14f, t.accent).apply {
            id = linkId; typeface = t.medium(this@MainActivity); gravity = Gravity.CENTER; minHeight = dp(44); setPadding(dp(8), 0, 0, 0)
            clickable(this, Color.TRANSPARENT, 8, action)
        })
        addView(top)
        addView(View(this@MainActivity).apply { setBackgroundColor(t.text) }, lp(-1, dp(1)).apply { topMargin = dp(2) })
    }
    private fun buildPaperHome(resume: LibraryBook) {
        homeContent.addView(text(if (resume.started) "CONTINUE READING" else "YOUR NEXT READ", 11f, t.accent).apply {
            typeface = t.strong(this@MainActivity); letterSpacing = .145f
        }, lp(-1, -2, 12).apply { topMargin = dp(14) })
        val hero = row().apply { gravity = Gravity.TOP; id = R.id.resume_card }
        val info = column()
        info.addView(text(resume.meta.title, 30f, t.text, true).apply {
            maxLines = 3; ellipsize = TextUtils.TruncateAt.END; setLineSpacing(0f, 1.05f); letterSpacing = -0.01f
        })
        info.addView(text(resume.meta.author, 15f, t.sub).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END }, lp(-1, -2).apply { topMargin = dp(6) })
        info.addView(text(resume.locationLabel, 16f, t.quiet).apply {
            typeface = t.titleItalic(this@MainActivity); maxLines = 2; ellipsize = TextUtils.TruncateAt.END
        }, lp(-1, -2).apply { topMargin = dp(12) })
        // "34% · 2 h 10 min left" once the reader has counted the words; the section count until then.
        val percent = resume.percentLabel
        if (percent != null) info.addView(text(listOfNotNull(percent, resume.timeLeftLabel).joinToString(" · "), 13f, t.sub)
            .apply { fontFeatureSettings = "tnum" }, lp(-1, -2).apply { topMargin = dp(3) })
        else if (resume.started && resume.chapters > 0 && resume.chapterTitle.isNotBlank())
            info.addView(text("Section ${resume.chapter + 1} of ${resume.chapters}", 13f, t.sub), lp(-1, -2).apply { topMargin = dp(3) })
        hero.addView(info, LinearLayout.LayoutParams(0, -2, 1f))
        hero.addView(cover(resume, 104, 156).apply {
            resumeCover = this
            clickable(this, t.coverWash, 3) { openBook(resume.meta) }
            liftCover(this, 3)
            setOnLongClickListener { bookActions(resume.meta); true }
            contentDescription = "Open ${resume.meta.title}"
        }, lp(dp(104), dp(156)).apply { marginStart = dp(18) })
        homeContent.addView(hero, lp(-1, -2))
        val actions = row()
        actions.addView(text(if (resume.started) "Resume" else "Start", 15f, t.onAccent).apply {
            id = R.id.continue_book; gravity = Gravity.CENTER; typeface = t.strong(this@MainActivity); setPadding(dp(24), 0, dp(24), 0)
            contentDescription = (if (resume.started) "Resume " else "Start ") + resume.meta.title
            clickable(this, t.accent, 22) { openBook(resume.meta) }
        }, lp(-2, dp(44)))
        if (resume.started) actions.addView(progress(t.accent).apply { progress = resume.progress },
            LinearLayout.LayoutParams(0, dp(2), 1f).apply { marginStart = dp(16) })
        homeContent.addView(actions, lp(-1, -2).apply { topMargin = dp(18) })

        val recent = LibraryCatalog.select(books, sort = "recent").filter { it.meta.id != resume.meta.id }.take(3)
        if (recent.isNotEmpty()) {
            homeContent.addView(paperSection("Recently opened", "All books") { showLibrary() }, lp(-1, -2).apply { topMargin = dp(30) })
            val list = column().apply { id = R.id.recent_books }
            recent.forEachIndexed { i, book ->
                val row = bookRow(38, 57, 17f, place = false, rule = i < recent.size - 1)
                bindBookRow(row, book)
                row.view.setOnClickListener { openBook(book.meta) }
                row.view.setOnLongClickListener { bookActions(book.meta); true }
                list.addView(row.view, lp(-1, -2))
            }
            homeContent.addView(list, lp(-1, -2))
        }

        homeContent.addView(paperSection("Shelves", "New shelf") { createShelfDialog() }, lp(-1, -2, 14).apply { topMargin = dp(26) })
        val strip = row().apply { setPadding(0, 0, dp(20), 0) }
        val unread = books.count { !it.started }
        strip.addView(paperShelfChip("Unread", unread) { showLibrary(filter = "unread") })
        for (sh in shelves) strip.addView(paperShelfChip(sh.name, LibraryCatalog.shelfCount(books, sh), { manageShelf(sh) }) { showLibrary(shelfId = sh.id) },
            lp(-2, -2).apply { marginStart = dp(10) })
        homeContent.addView(HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; addView(strip) },
            lp(-1, -2).apply { marginEnd = -dp(20) })
    }
    private fun paperShelfChip(name: String, count: Int, onLong: (() -> Unit)? = null, action: () -> Unit) = row().apply {
        isFocusable = true; contentDescription = "$name, $count ${if (count == 1) "book" else "books"}"
        setPadding(dp(16), 0, dp(16), 0); minimumHeight = dp(40)
        background = RippleDrawable(ColorStateList.valueOf(t.ripple), shape(t.ground, 20, t.choiceEdge), shape(Color.WHITE, 20))
        setOnClickListener { action() }
        onLong?.let { long -> setOnLongClickListener { long(); true } }
        addView(text(name, 14f, t.text).apply { typeface = t.medium(this@MainActivity); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
        addView(text(count.toString(), 14f, t.sub).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO },
            lp(-2, -2).apply { marginStart = dp(8) })
    }
    /** One of the boards' ruled book rows (Paper's lists, Ink's list view): cover, title, author,
     *  where you are, and on the right how far: the percentage, "New", or a bar until the words are counted. */
    private class BookRow(val view: LinearLayout, val image: ImageView, val title: TextView, val author: TextView,
                          val place: TextView?, val bar: ProgressBar, val badge: TextView, val percent: TextView)
    private fun bookRow(coverW: Int, coverH: Int, titleSize: Float, place: Boolean, rule: Boolean): BookRow {
        val outer = column().apply { isFocusable = true; background = RippleDrawable(ColorStateList.valueOf(t.ripple), null, shape(Color.WHITE, 0)) }
        val line = row().apply { setPadding(0, dp(12), 0, dp(12)) }
        val image = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            liftCover(this, if (paper) 2 else 3, small = true)
        }
        line.addView(image, lp(dp(coverW), dp(coverH)).apply { marginEnd = dp(14) })
        val labels = column().apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS }
        val title = text("", titleSize, t.text, true).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }
        labels.addView(title)
        val author = text("", 13f, t.sub).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }
        labels.addView(author, lp(-1, -2).apply { topMargin = dp(2) })
        // Paper sets where you are in italic serif; Ink in its quiet sans.
        val where = if (place) text("", if (paper) 14f else 13f, t.quiet).apply {
            if (paper) typeface = t.titleItalic(this@MainActivity); maxLines = 1; ellipsize = TextUtils.TruncateAt.END
        }.also { labels.addView(it, lp(-1, -2).apply { topMargin = dp(if (paper) 4 else 3) }) } else null
        line.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        val status = FrameLayout(this).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS }
        val bar = progress(t.accent)
        status.addView(bar, FrameLayout.LayoutParams(dp(36), dp(3), Gravity.CENTER_VERTICAL or Gravity.END))
        val badge = text("New", 13f, t.accent).apply { typeface = t.strong(this@MainActivity) }
        status.addView(badge, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_VERTICAL or Gravity.END))
        val percent = text("", 13f, t.sub).apply { fontFeatureSettings = "tnum" }
        status.addView(percent, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_VERTICAL or Gravity.END))
        line.addView(status, lp(dp(44), -2).apply { marginStart = dp(12) })
        outer.addView(line, lp(-1, -2))
        if (rule) outer.addView(View(this).apply { setBackgroundColor(t.hairline) }, lp(-1, dp(1)))
        return BookRow(outer, image, title, author, where, bar, badge, percent)
    }
    private fun bindBookRow(row: BookRow, book: LibraryBook) {
        row.title.text = book.meta.title; row.author.text = book.meta.author; row.place?.text = book.locationLabel
        val percent = book.percentLabel
        row.bar.progress = book.progress
        row.bar.visibility = if (book.started && percent == null) View.VISIBLE else View.GONE
        row.percent.text = percent ?: ""
        row.percent.visibility = if (percent != null) View.VISIBLE else View.GONE
        row.badge.visibility = if (book.started) View.GONE else View.VISIBLE
        val how = if (!book.started) "new" else listOfNotNull(book.locationLabel, percent?.let { "$it read" }).joinToString(", ")
        row.view.contentDescription = "${book.meta.title}, ${book.meta.author}, $how"
        bindCover(row.image, book)
        // Long press opens the book's options; screen readers hear it named.
        androidx.core.view.ViewCompat.replaceAccessibilityAction(row.view,
            androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat.ACTION_LONG_CLICK, "Book options", null)
    }

    /** Ink's and Paper's Shelves page in the boards' language: the Library's progress lists, then your
     *  own shelves under a ruled heading with its "New shelf" link, each row fanning out its latest covers. */
    private fun buildRuledShelves() {
        fun head(label: String, link: String? = null, linkId: Int = View.NO_ID, action: (() -> Unit)? = null) =
            if (paper) paperSection(label, link, linkId, action) else inkSection(label, link, linkId, action)
        fun bookCount(n: Int) = "$n ${if (n == 1) "book" else "books"}"

        collectionContent.addView(head("Your shelves", "New shelf", R.id.new_shelf) { createShelfDialog() }, lp(-1, -2, if (paper) 2 else 0))
        if (shelves.isEmpty()) {
            addRuled(collectionContent, listOf(fanRow("No shelves yet", emptyList(), "Make one for a series, a genre or a reading list.") { createShelfDialog() }))
        } else addRuled(collectionContent, shelves.map { sh ->
            val inShelf = LibraryCatalog.select(books, shelf = sh)
            val reading = inShelf.count { it.started && !it.finished }
            val detail = if (inShelf.isEmpty()) "No books yet" else bookCount(inShelf.size) + if (reading > 0) " · $reading reading" else ""
            fanRow(sh.name, inShelf, detail, onLong = { manageShelf(sh) }, manage = true) { showLibrary(shelfId = sh.id) }
        })

        // The Library's own lists, kept by how far you've read.
        collectionContent.addView(head("By progress"), lp(-1, -2, if (paper) 2 else 0).apply { topMargin = dp(30) })
        data class Progress(val name: String, val filter: String, val how: String, val none: String)
        addRuled(collectionContent, listOf(
            Progress("Reading", "current", "in progress", "Nothing in progress"),
            Progress("Unread", "unread", "not opened yet", "Every book has been opened"),
            Progress("Finished", "finished", "read to the end", "Nothing finished yet"),
        ).map { p ->
            val picks = LibraryCatalog.select(books, status = p.filter)
            fanRow(p.name, picks, if (picks.isEmpty()) p.none else "${bookCount(picks.size)} ${p.how}") { showLibrary(filter = p.filter) }
        })
    }
    /** One row of the Shelves page: up to three covers fanned out with the latest in front, the name, and a count. */
    private fun fanRow(name: String, picks: List<LibraryBook>, detail: String, onLong: (() -> Unit)? = null,
                       manage: Boolean = false, action: () -> Unit): View {
        val row = row().apply {
            minimumHeight = dp(80); setPadding(0, dp(14), 0, dp(14)); isFocusable = true; contentDescription = "$name, $detail"
            clickable(this, Color.TRANSPARENT, 0, action)
            onLong?.let { long -> setOnLongClickListener { long(); true } }
        }
        val w = 34; val h = 51; val step = 14
        val fan = FrameLayout(this).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS; clipChildren = false }
        val shown = picks.take(3)
        if (shown.isEmpty()) fan.addView(View(this).apply {
            background = GradientDrawable().apply { cornerRadius = dp(3).toFloat(); setStroke(dp(1), t.choiceEdge, dp(3).toFloat(), dp(3).toFloat()) }
        }, FrameLayout.LayoutParams(dp(w), dp(h)))
        // Added back to front, so the most recent cover lies on top at the left.
        for (k in shown.indices.reversed()) fan.addView(cover(shown[k], w, h).apply {
            liftCover(this, if (paper) 2 else 3, small = true)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            // The covers behind step back a little, as books leaning on a shelf.
            if (k > 0) { scaleX = 1f - .07f * k; scaleY = 1f - .07f * k; pivotX = dp(w).toFloat(); pivotY = dp(h).toFloat() }
        }, FrameLayout.LayoutParams(dp(w), dp(h)).apply { leftMargin = dp(step * k) })
        row.addView(fan, LinearLayout.LayoutParams(dp(w + 2 * step), dp(h)).apply { marginEnd = dp(16) })
        val labels = column().apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS }
        labels.addView(text(name, if (paper) 19f else 17f, t.text, true).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END })
        labels.addView(text(detail, 13f, t.sub).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END }, lp(-1, -2).apply { topMargin = dp(3) })
        row.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        if (manage) row.addView(icon(R.drawable.ic_more, "Manage shelf $name") { onLong?.invoke() }.apply {
            background = null; imageTintList = ColorStateList.valueOf(t.quiet)
        }, lp(dp(48), dp(48)))
        else row.addView(ImageView(this).apply {
            setImageResource(R.drawable.ic_chevron_down); rotation = -90f; imageTintList = ColorStateList.valueOf(t.faint)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, lp(dp(18), dp(18)).apply { marginEnd = dp(6) })
        return row
    }
    /** Rows separated by hairlines, none after the last. */
    private fun addRuled(parent: LinearLayout, rows: List<View>) = rows.forEachIndexed { i, row ->
        if (i > 0) parent.addView(View(this).apply { setBackgroundColor(t.hairline) }, lp(-1, dp(1)))
        parent.addView(row, lp(-1, -2))
    }
    private fun shelfRow(name: String, count: Int, sample: LibraryBook?, empty: String = "No books yet",
                         onLong: (() -> Unit)? = null, manage: Boolean = false, action: () -> Unit): View {
        val countLabel = if (count == 0) empty else "$count ${if (count == 1) "book" else "books"}"
        val row = row().apply {
            minimumHeight = dp(60); isFocusable = true; contentDescription = "$name, $countLabel"
            clickable(this, Color.TRANSPARENT, 0, action)
            onLong?.let { long -> setOnLongClickListener { long(); true } }
        }
        val thumb = FrameLayout(this).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS }
        if (sample != null) thumb.addView(cover(sample, 26, 38).apply { liftCover(this, 2, small = true) }, FrameLayout.LayoutParams(dp(26), dp(38)))
        else thumb.background = GradientDrawable().apply { cornerRadius = dp(3).toFloat(); setStroke(dp(1), t.choiceEdge, dp(3).toFloat(), dp(3).toFloat()) }
        row.addView(thumb, LinearLayout.LayoutParams(dp(40), dp(38)).apply { marginEnd = dp(14) })
        val labels = column().apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS }
        labels.addView(text(name, if (paper) 18f else 16f, t.text, true).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END })
        labels.addView(text(countLabel, 12f, t.sub), lp(-1, -2).apply { topMargin = dp(2) })
        row.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        if (manage) row.addView(icon(R.drawable.ic_more, "Manage shelf $name") { onLong?.invoke() }.apply { background = null }, lp(dp(48), dp(48)))
        else row.addView(ImageView(this).apply {
            setImageResource(R.drawable.ic_chevron_down); rotation = -90f; imageTintList = ColorStateList.valueOf(t.faint)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, lp(dp(18), dp(18)))
        return row
    }
    private fun countTile(value: String, label: String, color: Int, action: () -> Unit) = column().apply {
        gravity = Gravity.CENTER_VERTICAL; setPadding(dp(15), dp(8), dp(15), dp(8)); clickable(this, color, 22, action)
        addView(text(value, 23f, t.text, true).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END })
        addView(text(label, 11f, t.sub).apply { maxLines = 2 })
    }
    private fun featureTile(book: LibraryBook) = column().apply {
        setPadding(dp(14), dp(14), dp(14), dp(14)); clickable(this, t.tiles[0]) { showLibrary(book.meta.id) }
        setOnLongClickListener { bookActions(book.meta); true }
        val image = cover(book, 90, 136)
        addView(image, LinearLayout.LayoutParams(-1, 0, 1f).apply { bottomMargin = dp(12) })
        addView(text(book.meta.title, 16f, t.text, true).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END })
        addView(text(book.meta.author, 11f, t.sub).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }, lp(-1, -2, 4))
        addView(text(book.locationLabel, 10f, t.link).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END })
    }
    private fun compactTile(book: LibraryBook, color: Int) = row().apply {
        setPadding(dp(12), dp(12), dp(12), dp(12)); clickable(this, color, 22) { showLibrary(book.meta.id) }
        setOnLongClickListener { bookActions(book.meta); true }
        addView(cover(book, 36, 58))
        val info = column().apply { setPadding(dp(10), 0, 0, 0) }
        info.addView(text(book.meta.title, 13f).apply { maxLines = 3; ellipsize = TextUtils.TruncateAt.END })
        info.addView(text(if(book.started) "Continue reading" else "Not started", 10f, t.sub), lp(-1, -2))
        addView(info, LinearLayout.LayoutParams(0, -2, 1f))
    }
    private fun buildCollections() {
        collectionContent.removeAllViews()
        if (boards) { buildRuledShelves(); return }
        collectionContent.addView(text("Give your books a place", 22f, t.text, true), lp(-1, -2, 8))
        collectionContent.addView(text("Your shelves appear here and on Home.", 13f, t.sub), lp(-1, -2, 20))
        collectionContent.addView(button("＋ New shelf") { createShelfDialog() }.apply { id = R.id.new_shelf }, lp(-1, dp(48), 18))
        shelves.forEachIndexed { index, sh ->
            val tile = row().apply { setPadding(dp(18), dp(14), dp(12), dp(14)) }
            clickable(tile, t.tiles[index % t.tiles.size]) { showLibrary(shelfId = sh.id) }
            tile.setOnLongClickListener { manageShelf(sh); true }
            val info = column(); info.addView(text(sh.name, 23f, t.text, true)); info.addView(text("${LibraryCatalog.shelfCount(books, sh)} books", 12f, t.sub))
            tile.addView(info, LinearLayout.LayoutParams(0, -2, 1f))
            tile.addView(icon(R.drawable.ic_more, "Manage shelf ${sh.name}") { manageShelf(sh) }.apply { background = null }, lp(dp(48), dp(48)))
            collectionContent.addView(tile, lp(-1, -2, 10))
        }
        if (shelves.isEmpty()) collectionContent.addView(text("Create shelves for any genre, series or reading list you like.", 14f, t.sub).apply { setPadding(dp(8), dp(24), dp(8), 0) })
    }

    private fun rebuildChips() {
        chips.removeAllViews()
        fun chip(label: String, selected: Boolean, action: () -> Unit) {
            if (ink) {
                // A text tab with an accent underline when selected.
                val tab = column().apply {
                    isFocusable = true; isSelected = selected; contentDescription = label
                    clickable(this, Color.TRANSPARENT, 4, action)
                }
                tab.addView(text(label, 14f, if (selected) t.text else t.sub).apply {
                    typeface = t.medium(this@MainActivity); gravity = Gravity.CENTER; setPadding(dp(2), 0, dp(2), 0)
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }, LinearLayout.LayoutParams(-2, 0, 1f))
                tab.addView(View(this).apply { setBackgroundColor(if (selected) t.accent else Color.TRANSPARENT) }, LinearLayout.LayoutParams(-1, dp(2)))
                chips.addView(tab, lp(-2, -1).apply { marginEnd = dp(22) })
                return
            }
            if (paper) {
                // Outlined chips; the selected one is filled with the ink colour.
                val chip = text(label, 13f, if (selected) t.ground else t.quiet).apply {
                    typeface = t.medium(this@MainActivity); gravity = Gravity.CENTER; setPadding(dp(16), 0, dp(16), 0); isSelected = selected
                    isFocusable = true; setOnClickListener { action() }
                    background = RippleDrawable(ColorStateList.valueOf(t.ripple),
                        shape(if (selected) t.text else t.ground, 18, if (selected) null else t.choiceEdge), shape(Color.WHITE, 18))
                }
                chips.addView(chip, lp(-2, dp(36)).apply { marginEnd = dp(8) })
                return
            }
            val chip = text(label, 12f, if(selected) t.onLink else t.sub).apply {
                gravity = Gravity.CENTER; setPadding(dp(16), 0, dp(16), 0)
                isSelected = selected; clickable(this, if(selected) t.link else t.bar, 24, action)
            }
            chips.addView(chip, lp(-2, dp(38)).apply { marginEnd = dp(8) })
        }
        chip(if (boards) "All" else "All books", activeShelf == null && status == "all") { activeShelf = null; status = "all"; updateGallery() }
        // The boards' filters: books under way, not yet opened, and read to the end.
        if (boards) chip("Reading", activeShelf == null && status == "current") { activeShelf = null; status = "current"; updateGallery() }
        chip("Unread", activeShelf == null && status == "unread") { activeShelf = null; status = "unread"; updateGallery() }
        if (boards) chip("Finished", activeShelf == null && status == "finished") { activeShelf = null; status = "finished"; updateGallery() }
        if (!boards) chip("Opened", activeShelf == null && status == "reading") { activeShelf = null; status = "reading"; updateGallery() }
        shelves.forEach { sh -> chip(sh.name, activeShelf == sh.id) { activeShelf = sh.id; status = "all"; updateGallery() } }
    }
    private fun updateGallery(resetGrid: Boolean = true) {
        cancelTransition()
        if (resetGrid) { gridAnchorId = null; gridAnchorOffset = 0 }
        shown = LibraryCatalog.select(books, searchInput.text.toString(), status, shelves.find { it.id == activeShelf }, sortOrder)
        if (dataLoaded && shown.none { it.meta.id == selectedId }) selectedId = shown.firstOrNull()?.meta?.id
        sortButton.text = if (boards) when(sortOrder) { "title" -> "Title"; "author" -> "Author"; else -> "Recently opened" }
            else when(sortOrder) { "title" -> "Title ↓"; "author" -> "Author ↓"; else -> "Recent ↓" }
        rebuildChips(); galleryAdapter.notifyDataSetChanged(); gridAdapter.notifyDataSetChanged()
        val empty = shown.isEmpty()
        carousel.visibility = if(empty) View.GONE else View.VISIBLE
        galleryDetails.visibility = if(empty) View.GONE else View.VISIBLE
        galleryEmpty.visibility = if(empty) View.VISIBLE else View.GONE
        applyLibraryPresentation()
        if (empty) {
            galleryIndex.text = "0 books"
            galleryEmpty.removeAllViews()
            val libraryEmpty = books.isEmpty()
            val noQuery = searchInput.text.isBlank()
            galleryEmpty.addView(emptyState(if(libraryEmpty) "A shelf waiting for stories" else if(noQuery) "No books here yet" else "No matching books",
                if(libraryEmpty) "Import your first EPUB." else if(noQuery) "Try another shelf or add a book to this one." else "Try a different title or author.",
                if(libraryEmpty) "Import EPUB" else "Show all books") {
                if(libraryEmpty) importBook() else { activeShelf = null; status = "all"; searchInput.setText(""); updateGallery() }
            })
        } else positionGallery()
    }
    private fun positionGallery() {
        if (gridMode) { bookGrid.post { positionGrid() }; return }
        val index = shown.indexOfFirst { it.meta.id == selectedId }.coerceAtLeast(0)
        (carousel.layoutManager as LinearLayoutManager).scrollToPositionWithOffset(index, 0)
        shown.getOrNull(index)?.let { updateDetails(it, index) }
        carousel.post { scaleCovers() }
    }
    private fun scaleCovers() {
        if (gridMode) return
        val center = carousel.width / 2f
        for (i in 0 until carousel.childCount) {
            val child = carousel.getChildAt(i)
            val distance = kotlin.math.abs((child.left + child.right) / 2f - center)
            val scale = 1f - .13f * (distance / itemWidth.coerceAtLeast(1)).coerceAtMost(1f)
            child.scaleX = scale; child.scaleY = scale; child.alpha = if(scale > .98f) 1f else .75f
        }
    }
    private fun updateDetails(book: LibraryBook, index: Int) {
        galleryTitle.text = book.meta.title; galleryAuthor.text = book.meta.author
        galleryLocation.text = book.locationLabel; galleryProgress.progress = book.chapterProgress
        galleryIndex.text = "${index + 1} of ${shown.size}"; readButton.text = if(book.started) "Continue reading" else "Start reading"
    }
    private fun chooseSort() {
        val keys = arrayOf("recent", "title", "author")
        LibraryDialog(this, "Sort books", "Choose the order of your library.").apply {
            listOf("Recently opened", "Title", "Author").forEachIndexed { which, label ->
                action(label, R.drawable.ic_sort, checked = sortOrder == keys[which]) {
                    sortOrder = keys[which]
                    getSharedPreferences("shelf", MODE_PRIVATE).edit().putString("sort", sortOrder).apply()
                    updateGallery()
                }
            }
            show()
        }
    }
    private fun emptyState(title: String, detail: String, action: String, onAction: () -> Unit) = column().apply {
        gravity = Gravity.CENTER; setPadding(dp(18), dp(24), dp(18), dp(24))
        addView(text(title, 24f, t.text, true).apply { gravity = Gravity.CENTER }, lp(-1, -2, 12))
        addView(text(detail, 14f, t.sub).apply { gravity = Gravity.CENTER }, lp(-1, -2, 24))
        addView(button(action, action = onAction))
    }
    private fun importBook() { pickEpub.launch(arrayOf("application/epub+zip", "application/octet-stream", "application/zip")) }

    private fun cancelTransition() {
        transitionGeneration++; coverTransition?.cancel(); coverTransition = null
        transitionTarget?.alpha = 1f; transitionTarget = null
        transitionOverlay?.let { host.removeView(it) }; transitionOverlay = null
    }
    private fun expandResumeCover(from: Rect) {
        val source = resumeCover ?: return
        if (source.drawable == null || source.width == 0) return
        val origin = IntArray(2); host.getLocationOnScreen(origin); from.offset(-origin[0], -origin[1])
        val drawable = source.drawable
        val generation = transitionGeneration
        carousel.viewTreeObserver.addOnPreDrawListener(object : android.view.ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                carousel.viewTreeObserver.removeOnPreDrawListener(this)
                if (generation != transitionGeneration || page != "library") return true
                val index = shown.indexOfFirst { it.meta.id == selectedId }
                val target = (carousel.findViewHolderForAdapterPosition(index) as? CoverAdapter.Holder)?.image ?: return true
                val to = Rect(); if (!target.getGlobalVisibleRect(to)) return true
                to.offset(-origin[0], -origin[1])
                val overlay = ImageView(this@MainActivity).apply { setImageDrawable(drawable); scaleType = ImageView.ScaleType.FIT_CENTER }
                transitionOverlay = overlay; transitionTarget = target; target.alpha = 0f
                host.addView(overlay, FrameLayout.LayoutParams(from.width(), from.height()).apply { leftMargin = from.left; topMargin = from.top })
                coverTransition = ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 280
                    addUpdateListener { animator ->
                        val f = animator.animatedValue as Float
                        fun between(a: Int, b: Int) = (a + (b - a) * f).toInt()
                        overlay.layoutParams = FrameLayout.LayoutParams(between(from.width(), to.width()), between(from.height(), to.height())).apply {
                            leftMargin = between(from.left, to.left); topMargin = between(from.top, to.top)
                        }
                        if (f >= 1f) { target.alpha = 1f; host.removeView(overlay); transitionOverlay = null; transitionTarget = null }
                    }
                    start()
                }
                return true
            }
        })
    }

    private fun openBook(meta: BookMeta) {
        cancelTransition(); hideKeyboard()
        startActivity(Intent(this, ReaderActivity::class.java).putExtra("book", meta.id))
    }

    private inner class CoverAdapter : RecyclerView.Adapter<CoverAdapter.Holder>() {
        override fun getItemCount() = shown.size
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
            val frame = FrameLayout(this@MainActivity).apply { setPadding(dp(8), 0, dp(8), 0) }
            val image = ImageView(this@MainActivity).apply {
                id = R.id.gallery_cover; scaleType = ImageView.ScaleType.FIT_CENTER
                background = shape(t.coverBlank, 10); clipToOutline = true
            }
            frame.addView(image, FrameLayout.LayoutParams(-1, -1)); return Holder(frame, image)
        }
        override fun onBindViewHolder(holder: Holder, position: Int) {
            val book = shown[position]
            holder.itemView.layoutParams = RecyclerView.LayoutParams(itemWidth.coerceAtLeast(dp(200)), -1)
            holder.image.alpha = 1f
            holder.image.contentDescription = "Cover of ${book.meta.title}"; bindCover(holder.image, book)
            holder.itemView.setOnClickListener {
                val index = holder.bindingAdapterPosition
                if (index == RecyclerView.NO_POSITION) return@setOnClickListener
                if (selectedId == book.meta.id) openBook(book.meta) else carousel.smoothScrollToPosition(index)
            }
            holder.itemView.setOnLongClickListener { bookActions(book.meta); true }
        }
        inner class Holder(view: View, val image: ImageView) : RecyclerView.ViewHolder(view)
    }

    private inner class BookGridAdapter : RecyclerView.Adapter<BookGridAdapter.Holder>() {
        override fun getItemCount() = shown.size
        override fun getItemViewType(position: Int) = if (listRows) 1 else 0
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
            if (viewType == 1) {
                // The ruled list row, as on Paper's Library board; Ink's list view uses it in Ink's type.
                val row = bookRow(44, 66, if (paper) 18f else 17f, place = true, rule = true)
                row.view.id = R.id.grid_book_tile; row.title.id = R.id.grid_book_title; row.image.id = R.id.grid_book_cover
                return Holder(row.view, row.image, row.title, row.author, row.place, row.bar, null, bookRow = row)
            }
            val tile = column().apply { id = R.id.grid_book_tile }
            val image = object : ImageView(this@MainActivity) {
                override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                    val width = View.MeasureSpec.getSize(widthMeasureSpec)
                    val height = (width * 1.5f).toInt().coerceAtMost(gridCoverMaxHeight)
                    super.onMeasure(widthMeasureSpec, View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY))
                }
            }.apply {
                id = R.id.grid_book_cover; scaleType = ImageView.ScaleType.FIT_CENTER
                background = shape(if (ink) t.coverWash else t.coverBlank, if (ink) 4 else 10); clipToOutline = true
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                liftCover(this, 4)
            }
            if (ink) {
                // Ink's grid tile: cover, a thin progress line, the title and where you are.
                tile.addView(image, lp(-1, -2))
                val bar = progress(t.accent)
                tile.addView(bar, lp(-1, dp(2)).apply { topMargin = dp(8) })
                val title = text("", 13f, t.text).apply {
                    id = R.id.grid_book_title; maxLines = 2; ellipsize = TextUtils.TruncateAt.END
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }
                tile.addView(title, lp(-1, -2).apply { topMargin = dp(7) })
                // "Chapter I · 34%": a long chapter name gives way, the percentage stays.
                val caption = row().apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS }
                val place = text("", 12f, t.sub).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }
                caption.addView(place, LinearLayout.LayoutParams(-2, -2, 1f))
                val percent = text("", 12f, t.sub).apply { maxLines = 1; fontFeatureSettings = "tnum" }
                caption.addView(percent, lp(-2, -2))
                tile.addView(caption, lp(-2, -2).apply { topMargin = dp(2) })
                return Holder(tile, image, title, place, null, bar, null, percent = percent)
            }
            tile.addView(image, lp(-1, -2, 5))
            val titleRow = row()
            val title = text("", 14f, t.text, true).apply {
                id = R.id.grid_book_title; minLines = 2; maxLines = 2; ellipsize = TextUtils.TruncateAt.END
            }
            titleRow.addView(title, LinearLayout.LayoutParams(0, -2, 1f))
            val options = icon(R.drawable.ic_more, "Book options") {}.apply { id = R.id.grid_book_options }
            titleRow.addView(options, lp(dp(48), dp(48)))
            tile.addView(titleRow)
            val author = text("", 11f, t.sub).apply { maxLines = 1; minLines = 1; ellipsize = TextUtils.TruncateAt.END }
            val location = text("", 11f, t.link).apply { maxLines = 1; minLines = 1; ellipsize = TextUtils.TruncateAt.END }
            val bar = progress()
            tile.addView(author, lp(-1, -2, 4)); tile.addView(location, lp(-1, -2, 7)); tile.addView(bar, lp(-1, dp(3)))
            return Holder(tile, image, title, author, location, bar, options)
        }
        override fun onBindViewHolder(holder: Holder, position: Int) {
            val book = shown[position]
            holder.itemView.layoutParams = RecyclerView.LayoutParams(-1, -2)
            holder.title.text = book.meta.title; holder.bar.progress = if (boards) book.progress else book.chapterProgress
            val bookRow = holder.bookRow
            if (bookRow != null) bindBookRow(bookRow, book)
            else if (ink) {
                val percent = book.percentLabel
                holder.author.text = if (percent != null) book.chapterLabel else book.locationLabel
                holder.percent?.text = when { percent == null -> ""; book.chapterLabel.isBlank() -> percent; else -> " · $percent" }
                holder.percent?.visibility = if (percent != null) View.VISIBLE else View.GONE
                holder.itemView.contentDescription = listOfNotNull(book.meta.title, book.locationLabel, percent?.let { "$it read" }).joinToString(", ")
                // No options button on Ink's tile: long press opens them, and screen readers hear it named.
                androidx.core.view.ViewCompat.replaceAccessibilityAction(holder.itemView,
                    androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat.ACTION_LONG_CLICK, "Book options", null)
            } else {
                holder.author.text = book.meta.author; holder.location?.text = book.locationLabel
            }
            holder.options?.contentDescription = "Book options for ${book.meta.title}"
            if (bookRow == null) bindCover(holder.image, book)
            clickable(holder.itemView, Color.TRANSPARENT, if (ink) 4 else if (paper) 0 else 10) {
                shown.getOrNull(holder.bindingAdapterPosition)?.let { selectedId = it.meta.id; openBook(it.meta) }
            }
            holder.itemView.setOnLongClickListener {
                shown.getOrNull(holder.bindingAdapterPosition)?.let { bookActions(it.meta) }; true
            }
            holder.options?.setOnClickListener { shown.getOrNull(holder.bindingAdapterPosition)?.let { bookActions(it.meta) } }
        }
        inner class Holder(view: View, val image: ImageView, val title: TextView, val author: TextView,
                          val location: TextView?, val bar: ProgressBar, val options: ImageView?,
                          val bookRow: BookRow? = null, val percent: TextView? = null) : RecyclerView.ViewHolder(view)
    }

    private fun createShelfDialog() {
        ShelfNameDialog.show(this) { name ->
            shelves.add(Shelf("s" + System.currentTimeMillis(), name, mutableListOf()))
            shelfStore.save(shelves)
            refresh()
        }
    }

    private fun manageShelf(target: Shelf) {
        LibraryDialog(this, target.name, "Shelf options").apply {
            action("Rename shelf", R.drawable.ic_edit) {
                ShelfNameDialog.show(this@MainActivity, target.name) { name ->
                    target.name = name
                    shelfStore.save(shelves)
                    refresh()
                }
            }
            divider()
            action("Delete shelf", R.drawable.ic_delete, destructive = true) {
                LibraryDialog.confirm(this@MainActivity, "Delete shelf?",
                    "Delete \"${target.name}\"? Its books will stay in your library.", "Delete shelf", destructive = true) {
                    shelves.remove(target)
                    if (activeShelf == target.id) activeShelf = null
                    shelfStore.save(shelves)
                    refresh()
                }
            }
            show()
        }
    }

    /* book actions: annotation transfer, shelves membership + remove */
    private fun bookActions(meta: BookMeta) {
        LibraryDialog(this, meta.title, meta.author).apply {
            action("Import annotations", R.drawable.ic_import) {
                startActivity(Intent(this@MainActivity, AnnotationActivity::class.java).putExtra("book", meta.id)
                    .putExtra("action", "import"))
            }
            action("Export annotations", R.drawable.ic_export) {
                startActivity(Intent(this@MainActivity, AnnotationActivity::class.java).putExtra("book", meta.id)
                    .putExtra("action", "export"))
            }
            if (shelves.isNotEmpty()) section("Shelves")
            for (sh in shelves) action(sh.name, R.drawable.ic_shelves, checked = sh.books.contains(meta.id)) {
                if (sh.books.contains(meta.id)) sh.books.remove(meta.id) else sh.books.add(meta.id)
                shelfStore.save(shelves)
                Toast.makeText(this@MainActivity, sh.name, Toast.LENGTH_SHORT).show()
                refresh()
            }
            divider()
            action("Remove from library", R.drawable.ic_delete, destructive = true) { confirmDelete(meta) }
            show()
        }
    }

    private fun confirmDelete(meta: BookMeta) {
        LibraryDialog.confirm(this, "Remove book?",
            "Remove \"${meta.title}\" from the library? The imported copy and its highlights, notes and bookmarks are deleted; your epub file stays where it is.",
            "Remove", destructive = true) {
            CoroutineScope(Dispatchers.IO).launch {
                val ok = repo.delete(meta.id)
                // Its reader data lives in WebView storage; the next reader or
                // annotation page deletes it before reading anything.
                if (ok) RemovedBooks(this@MainActivity).add(meta.id)
                withContext(Dispatchers.Main) {
                    if (ok) {
                        recency.remove(meta.id)
                        shelves.forEach { it.books.remove(meta.id) }; shelfStore.save(shelves)
                        Toast.makeText(this@MainActivity, "Removed", Toast.LENGTH_SHORT).show()
                        refresh()
                    } else {
                        Toast.makeText(this@MainActivity, "Failed to remove book", Toast.LENGTH_SHORT).show()
                    }
                }
            }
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
                if (isDestroyed || isFinishing) return@withContext
                if (id != null) {
                    Toast.makeText(this@MainActivity, R.string.imported, Toast.LENGTH_SHORT).show()
                    refresh()
                } else {
                    Toast.makeText(this@MainActivity, R.string.import_failed, Toast.LENGTH_LONG).show()
                }
            }
        }
    }

}
