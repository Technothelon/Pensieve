package com.bookshelf.reader

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.ClipDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.*
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.Locale
import kotlin.coroutines.resume

/** App defaults, separate from each book's Appearance preferences. */
class SettingsActivity : AppCompatActivity() {
    private lateinit var t: AppTheme
    private lateinit var settings: AppSettings
    private val choices = mutableMapOf<Boolean, LinearLayout>()
    private lateinit var colourRows: LinearLayout
    private lateinit var colourStore: WebView
    private var colourStoreReady = false
    private val storeWaiters = mutableListOf<() -> Unit>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var exporting = false
    // The picker creates the file first; it's filled once the storage page is
    // ready (after a rotation the page reloads) and removed again on failure.
    private val exportData = registerForActivityResult(ActivityResultContracts.CreateDocument(DataExport.MIME)) { uri ->
        if (uri == null) { exporting = false; return@registerForActivityResult }
        exporting = true
        whenStoreReady { writeExport(uri) }
    }
    private lateinit var importFlow: DataImportFlow
    private lateinit var undoImport: LinearLayout
    private lateinit var undoImportLabel: TextView
    private val importData = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) importFlow.cancelled() else importFlow.read(uri)
    }
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    private fun shape(color: Int, radius: Int = 22, border: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
        if (border != null) setStroke(dp(1), border)
    }
    private fun text(label: String, size: Float = 14f, color: Int = t.text) = TextView(this).apply {
        text = label; textSize = size; setTextColor(color); t.ui(this@SettingsActivity)?.let { typeface = it }
    }
    private fun ripple(color: Int, radius: Int = 22, border: Int? = null) =
        RippleDrawable(ColorStateList.valueOf(t.ripple), shape(color, radius, border), shape(Color.WHITE, radius))
    private fun lp(height: Int = -2, gap: Int = 0) = LinearLayout.LayoutParams(-1, height).apply { bottomMargin = dp(gap) }
    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(20))
        background = shape(t.card, border = t.cardEdge)
    }
    /** Ink and Paper set Settings in their boards' language; Classic keeps its cards. */
    private val boards get() = t.id != AppTheme.CLASSIC
    private val paper get() = t.id == AppTheme.PAPER
    /** One group of settings: Classic's card, or an open section headed as on Ink's and Paper's Home. */
    private fun group(title: String, detail: String, detailGap: Int): LinearLayout {
        if (!boards) return card().apply {
            addView(text(title, 21f).apply { typeface = t.title(this@SettingsActivity) }, lp(gap = 8))
            addView(text(detail, color = t.sub), lp(gap = detailGap))
        }
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(title, if (paper) 21f else 19f).apply {
                typeface = t.title(this@SettingsActivity); androidx.core.view.ViewCompat.setAccessibilityHeading(this, true)
            })
            // Paper rules its section heads in ink, as over its lists.
            if (paper) addView(View(this@SettingsActivity).apply { setBackgroundColor(t.text) }, lp(dp(1)).apply { topMargin = dp(8) })
            addView(text(detail, 13f, t.sub).apply { setLineSpacing(dp(2).toFloat(), 1f) },
                lp(gap = 12).apply { topMargin = dp(if (paper) 12 else 6) })
        }
    }
    /** A hairline between rows of a list. */
    private fun rule() = View(this).apply { setBackgroundColor(t.hairline) }
    /** The boards' slider: a 2 dp track filled with the accent up to a 22 dp round thumb. */
    private fun boardSlider(bar: SeekBar) {
        fun line(color: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(1).toFloat() }
        val layers = LayerDrawable(arrayOf(line(t.track), ClipDrawable(line(t.accent), Gravity.START, ClipDrawable.HORIZONTAL)))
        layers.setId(0, android.R.id.background); layers.setId(1, android.R.id.progress)
        for (i in 0..1) { layers.setLayerHeight(i, dp(2)); layers.setLayerGravity(i, Gravity.CENTER_VERTICAL or Gravity.FILL_HORIZONTAL) }
        bar.progressDrawable = layers
        bar.thumb = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(t.accent); setSize(dp(22), dp(22)) }
        bar.splitTrack = false; bar.progressTintList = null; bar.thumbTintList = null; bar.progressBackgroundTintList = null
        // The track runs to the thumb's centre at either end, under the 0% and 10% labels.
        bar.setPadding(dp(11), 0, dp(11), 0); bar.thumbOffset = dp(11)
    }
    /** The boards' buttons: the accent filled, or quiet (Ink) / outlined (Paper) for the second choice. */
    private fun boardButton(label: String, primary: Boolean, viewId: Int, action: () -> Unit) = text(label, 15f, if (primary) t.onAccent else t.text).apply {
        id = viewId; gravity = Gravity.CENTER; minHeight = dp(48); isFocusable = true
        typeface = if (primary) t.strong(this@SettingsActivity) else t.medium(this@SettingsActivity)
        val radius = if (paper) 24 else 12
        background = if (primary) ripple(t.accent, radius) else if (paper) ripple(t.ground, radius, t.choiceEdge) else ripple(t.control, radius)
        setOnClickListener { action() }
    }
    /** A full-width button: the boards' own, or Classic's text button. */
    private fun dataButton(label: String, viewId: Int, primary: Boolean = false, action: () -> Unit) = if (boards) boardButton(label, primary, viewId, action) else text(label, 16f, t.link).apply {
        id = viewId; gravity = Gravity.CENTER; minHeight = dp(48); isFocusable = true
        background = ripple(t.control)
        setOnClickListener { action() }
    }
    /** An accent text link, such as Reset or Add colour. */
    private fun boardLink(label: String, action: () -> Unit) = text(label, 14f, t.accent).apply {
        typeface = t.medium(this@SettingsActivity); gravity = Gravity.CENTER_VERTICAL; minHeight = dp(44); isFocusable = true
        setPadding(dp(8), 0, dp(8), 0); background = ripple(Color.TRANSPARENT, 8)
        setOnClickListener { action() }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        settings = AppSettings(this)
        t = AppTheme.byId(settings.theme)
        if (!t.dark) setTheme(R.style.Theme_Bookshelf_Library_Paper)
        super.onCreate(savedInstanceState)
        t.applyTo(this)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(t.ground) }
        val header = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL; setPadding(dp(10), dp(8), dp(20), dp(if (boards) 0 else 12)) }
        val back = ImageView(this).apply {
            if (boards) setImageResource(R.drawable.ic_board_back) else { setImageResource(R.drawable.ic_arrow); rotation = 180f }
            imageTintList = ColorStateList.valueOf(t.text); setPadding(dp(12), dp(12), dp(12), dp(12))
            contentDescription = "Back"; isFocusable = true
            background = ripple(t.ground)
            setOnClickListener { finish() }
        }
        header.addView(back, LinearLayout.LayoutParams(dp(48), dp(48)))
        if (!boards) header.addView(text("Settings", 28f), LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(8) })
        root.addView(header)
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL
            if (boards) setPadding(dp(20), 0, dp(20), dp(32)) else setPadding(dp(18), dp(4), dp(18), dp(24)) }
        // Ink and Paper: the back chevron over a page title set like the Library's, scrolling with the page.
        if (boards) body.addView(text("Settings", if (paper) 36f else 30f).apply {
            typeface = t.title(this@SettingsActivity); androidx.core.view.ViewCompat.setAccessibilityHeading(this, true)
        }, lp(gap = 20))
        val scroll = ScrollView(this).apply { isFillViewport = true; addView(body); isVerticalScrollBarEnabled = false }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f)); setContentView(root)
        val look = group("Theme", "How the app looks. Ink and Paper also dress the toolbars and menus inside your books.", 18)
        val groupGap = if (boards) 34 else 18
        AppTheme.all.forEachIndexed { i, theme ->
            // Ink and Paper list the themes as ruled rows.
            if (boards && i > 0) look.addView(rule(), lp(dp(1)))
            look.addView(themeChoice(theme), lp(gap = if (!boards && i < AppTheme.all.lastIndex) 12 else 0))
        }
        body.addView(look, lp(gap = groupGap))
        // Only Classic leaves the reader's toolbars to this choice; Ink and Paper bring their own.
        if (t.id == AppTheme.CLASSIC) {
            val reader = card()
            reader.addView(text("Reader interface", 21f).apply { typeface = t.title(this@SettingsActivity) }, lp(gap = 8))
            reader.addView(text("Choose the toolbars and menus inside your books.", color = t.sub), lp(gap = 18))
            reader.addView(readerChoice(false, "Blue & mint", "Current", 0xff1c3254.toInt(), 0xff2ee59d.toInt()), lp(gap = 12))
            reader.addView(readerChoice(true, "White & green", "Original", Color.WHITE, 0xff356451.toInt()))
            reader.addView(text("Paper, Sepia and Night reading modes stay available in Appearance.", 12f, t.sub), lp().apply { topMargin = dp(16) })
            body.addView(reader, lp(gap = 18))
            updateChoices()
        }
        val margin = group("Default reading margin", "Used when a book has no saved margin choice. A margin you set in that book’s Appearance menu takes priority.", 20)
        val value = text("", 30f, t.link).apply { id = R.id.default_margin_value; gravity = Gravity.CENTER }
        fun label(n: Float) { value.text = String.format(Locale.getDefault(), if (n % 1f == 0f) "%.0f%% per side" else "%.1f%% per side", n) }
        label(settings.defaultMargin)
        if (!boards) margin.addView(value, lp(gap = 12))
        val slider = SeekBar(this).apply {
            id = R.id.default_margin; max = 20; progress = (settings.defaultMargin * 2).toInt()
            progressTintList = ColorStateList.valueOf(t.link); thumbTintList = ColorStateList.valueOf(t.link)
            progressBackgroundTintList = ColorStateList.valueOf(t.field)
            contentDescription = "Default reading margin"
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    val n = progress / 2f
                    label(n)
                    if (fromUser) settings.defaultMargin = n
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        val ends = LinearLayout(this)
        ends.addView(text("0%", 12f, t.sub), LinearLayout.LayoutParams(0, -2, 1f))
        ends.addView(text("10%", 12f, t.sub).apply { gravity = Gravity.END }, LinearLayout.LayoutParams(0, -2, 1f))
        if (boards) {
            // The value and its reset on one line, then the slider, as Paper's Text size row.
            boardSlider(slider)
            val top = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
            top.addView(value.apply { textSize = 15f; setTextColor(t.text); gravity = Gravity.START; typeface = t.medium(this@SettingsActivity) },
                LinearLayout.LayoutParams(0, -2, 1f))
            top.addView(boardLink("Reset to 5%") { settings.defaultMargin = 5f; slider.progress = 10; label(5f) }.apply { id = R.id.default_margin_reset })
            margin.addView(top)
            margin.addView(slider, lp(dp(44)))
            margin.addView(ends)
        } else {
            margin.addView(slider, lp(dp(48)))
            margin.addView(ends, lp(gap = 20))
            margin.addView(text("Reset to 5%", 14f, t.link).apply {
                gravity = Gravity.CENTER; minHeight = dp(48); isFocusable = true
                background = ripple(t.control)
                setOnClickListener { settings.defaultMargin = 5f; slider.progress = 10; label(5f) }
            })
        }
        body.addView(margin, lp(gap = groupGap))
        val size = group("Default text size", "Used when a book has no saved text size. A size you set in that book’s Appearance menu takes priority.", 20)
        val sizeValue = text("", 30f, t.link).apply { id = R.id.default_text_size_value; gravity = Gravity.CENTER }
        fun sizeLabel(n: Int) { sizeValue.text = String.format(Locale.getDefault(), "%d%%", n) }
        sizeLabel(settings.defaultTextSize)
        if (!boards) size.addView(sizeValue, lp(gap = 12))
        val sizeSlider = SeekBar(this).apply {
            id = R.id.default_text_size; max = 17; progress = (settings.defaultTextSize - 80) / 10
            progressTintList = ColorStateList.valueOf(t.link); thumbTintList = ColorStateList.valueOf(t.link)
            progressBackgroundTintList = ColorStateList.valueOf(t.field)
            contentDescription = "Default text size"
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    val n = 80 + progress * 10
                    sizeLabel(n)
                    if (fromUser) settings.defaultTextSize = n
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        }
        val sizeEnds = LinearLayout(this)
        sizeEnds.addView(text("80%", 12f, t.sub), LinearLayout.LayoutParams(0, -2, 1f))
        sizeEnds.addView(text("250%", 12f, t.sub).apply { gravity = Gravity.END }, LinearLayout.LayoutParams(0, -2, 1f))
        if (boards) {
            boardSlider(sizeSlider)
            val top = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
            top.addView(sizeValue.apply { textSize = 15f; setTextColor(t.text); gravity = Gravity.START; typeface = t.medium(this@SettingsActivity) },
                LinearLayout.LayoutParams(0, -2, 1f))
            top.addView(boardLink("Reset to 100%") { settings.defaultTextSize = 100; sizeSlider.progress = 2; sizeLabel(100) }.apply { id = R.id.default_text_size_reset })
            size.addView(top)
            // A small and a large A either side of the slider, as on Paper's Appearance sheet.
            val slide = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
            slide.addView(text("A", 15f).apply { typeface = t.title(this@SettingsActivity); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
            slide.addView(sizeSlider, LinearLayout.LayoutParams(0, dp(44), 1f))
            slide.addView(text("A", 25f).apply { typeface = t.title(this@SettingsActivity); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
            size.addView(slide)
            size.addView(sizeEnds.apply { setPadding(dp(14), 0, dp(20), 0) })
        } else {
            size.addView(sizeSlider, lp(dp(48)))
            size.addView(sizeEnds, lp(gap = 20))
            size.addView(text("Reset to 100%", 14f, t.link).apply {
                gravity = Gravity.CENTER; minHeight = dp(48); isFocusable = true
                background = ripple(t.control)
                setOnClickListener { settings.defaultTextSize = 100; sizeSlider.progress = 2; sizeLabel(100) }
            })
        }
        body.addView(size, lp(gap = groupGap))
        val colours = group("Annotation colours", "Lithium’s six default colours, plus Pink. Edit a colour to recolour all annotations using it across your books.", 16)
        colourRows = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        colours.addView(colourRows)
        if (boards) colours.addView(LinearLayout(this).apply {
            addView(boardLink("＋ Add colour") { editColour(null) }.apply { id = R.id.add_colour; setPadding(0, 0, dp(8), 0) })
        }, lp().apply { topMargin = dp(4) })
        else colours.addView(text("＋ Add colour", 16f, t.link).apply {
            gravity = Gravity.CENTER; minHeight = dp(48); isFocusable = true
            setOnClickListener { editColour(null) }
        })
        body.addView(colours, lp(gap = groupGap))
        rebuildColours()
        importFlow = DataImportFlow(this, settings, scope, { script -> awaitStore(); evaluate(script) }) { refreshUndo(); rebuildColours() }
        val data = group("Your data", "Save your highlights, notes, bookmarks, reading places, book settings, shelves and annotation colours to a file, or add them from one. Importing only adds; it never removes anything. The books themselves aren’t included, so keep your EPUB files.", 16)
        data.addView(dataButton("Export data", R.id.export_data, primary = true) { startExport() }, lp(gap = if (boards) 10 else 12))
        data.addView(dataButton("Import data", R.id.import_data) { startImport() })
        undoImport = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        undoImportLabel = text("", 12f, t.sub)
        undoImport.addView(dataButton("Undo last import", R.id.undo_import) { importFlow.undo() }, lp().apply { topMargin = dp(12) })
        undoImport.addView(undoImportLabel, lp().apply { topMargin = dp(8) })
        data.addView(undoImport)
        refreshUndo()
        body.addView(data, lp(gap = groupGap))
        body.addView(downloadsGroup())
        // Same private WebView origin as the reader; no external storage is
        // touched. This applies removals to every book immediately. Book files
        // are served read-only (/book/<id>/...) so Import data can find
        // highlights from other editions by their text.
        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        val booksDir = File(filesDir, "books")
        colourStore = WebView(this).apply {
            settings.javaScriptEnabled = true; settings.domStorageEnabled = true
            settings.allowFileAccess = false; settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                    if (!LocalOnlyWeb.isLocal(request.url.scheme, request.url.host)) return LocalOnlyWeb.blocked()
                    val notFound = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
                    val path = request.url.encodedPath
                    if (request.url.host.equals("appassets.androidplatform.net", ignoreCase = true) && path?.startsWith("/book/") == true) {
                        val f = BookResourcePaths.resolve(booksDir, booksDir, path.removePrefix("/book/"))
                        return if (f != null && f.isFile && request.method.equals("GET", ignoreCase = true))
                            WebResourceResponse("text/plain", "utf-8", f.inputStream()) else notFound
                    }
                    return assets.shouldInterceptRequest(request.url) ?: notFound
                }
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    !LocalOnlyWeb.isLocal(request.url.scheme, request.url.host)
                override fun onPageFinished(view: WebView, url: String?) {
                    colourStoreReady = true
                    val waiting = storeWaiters.toList(); storeWaiters.clear(); waiting.forEach { it() }
                }
            }
            loadUrl("https://appassets.androidplatform.net/assets/engine/annotation-store.html")
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            isFocusable = false
        }
        root.addView(colourStore, LinearLayout.LayoutParams(1, 1))
    }
    /* ---------- Downloads ---------- */

    private lateinit var downloads: Downloads
    /** Each puts one part of Downloads in step with Downloads' state. */
    private val downloadViews = mutableListOf<() -> Unit>()
    private val downloadsChanged: () -> Unit = { downloadViews.forEach { it() } }

    /** What some features download (Downloads.kt): each with how far it's got and one action. */
    private fun downloadsGroup(): LinearLayout {
        downloads = Downloads.of(this)
        val group = group("Downloads", "Some features need a one-time download. After that they work without internet. " +
            "A download goes on while the app is open; if it stops, it carries on from where it got to.", 16)
        Downloads.all.forEachIndexed { i, item ->
            if (i > 0) group.addView(rule(), lp(dp(1)).apply { topMargin = dp(14); bottomMargin = dp(14) })
            group.addView(downloadRow(item))
        }
        val all = dataButton("Download all", View.generateViewId(), primary = true) {
            startDownloads(Downloads.all.filter { !downloads.isReady(it) && !downloads.isActive(it) })
        }
        group.addView(all, lp().apply { topMargin = dp(18) })
        downloadViews += {
            val waiting = Downloads.all.count { downloads.state(it).let { s -> s is Downloads.State.Missing || s is Downloads.State.Failed } }
            all.visibility = if (waiting > 1) View.VISIBLE else View.GONE
        }
        downloads.watch(downloadsChanged)
        downloadsChanged()
        return group
    }

    private fun downloadRow(item: Downloads.Item): LinearLayout {
        val row = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val top = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        top.addView(text(item.title, 16f).apply { typeface = t.medium(this@SettingsActivity) }, LinearLayout.LayoutParams(0, -2, 1f))
        val action = text("", 14f, if (boards) t.accent else t.link).apply {
            typeface = t.medium(this@SettingsActivity); gravity = Gravity.CENTER; minHeight = dp(44); minWidth = dp(64)
            setPadding(dp(10), 0, dp(10), 0); isFocusable = true; background = ripple(Color.TRANSPARENT, 8)
        }
        top.addView(action)
        row.addView(top)
        row.addView(text(item.about, 13f, t.sub).apply { setLineSpacing(dp(2).toFloat(), 1f) })
        val status = text("", 13f)
        row.addView(status, lp().apply { topMargin = dp(8) })
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000
            val fill = ColorStateList.valueOf(if (boards) t.accent else t.link)
            progressTintList = fill; indeterminateTintList = fill
            progressBackgroundTintList = ColorStateList.valueOf(if (boards) t.track else t.field)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        row.addView(bar, lp().apply { topMargin = dp(6) })
        downloadViews += {
            val size = Downloads.megabytes(item.bytes)
            fun show(line: String, button: String, progress: Int?, act: () -> Unit) {
                status.text = line
                bar.visibility = if (progress == null) View.GONE else View.VISIBLE
                if (progress != null) { bar.isIndeterminate = progress < 0; if (progress >= 0) bar.progress = progress }
                action.text = button
                action.contentDescription = "$button ${item.title}"
                action.setOnClickListener { act() }
            }
            when (val s = downloads.state(item)) {
                Downloads.State.Ready -> show("Downloaded · $size", "Remove", null) { confirmRemoval(item) }
                Downloads.State.Missing -> {
                    val arrived = downloads.bytesArrived(item)
                    show(if (arrived >= 1_000_000) "Stopped at ${Downloads.megabytes(arrived)} of $size" else "Not downloaded · $size",
                        "Download", null) { startDownloads(listOf(item)) }
                }
                is Downloads.State.Failed -> show("Stopped: ${s.reason}. $size", "Try again", null) { startDownloads(listOf(item)) }
                Downloads.State.Waiting -> show("Waiting for the other download · $size", "Stop", -1) { downloads.cancel(item) }
                is Downloads.State.Running -> show("${Downloads.megabytes(s.done)} of ${Downloads.megabytes(s.total)}", "Stop",
                    (s.done * 1000 / s.total).toInt()) { downloads.cancel(item) }
            }
        }
        return row
    }

    /** Starts [items], asking first if that's a lot over mobile data. */
    private fun startDownloads(items: List<Downloads.Item>) {
        if (items.isEmpty()) return
        if (!downloads.isOnline()) return toast("No internet. Downloads need a connection.")
        val bytes = items.sumOf { downloads.bytesLeft(it) }
        val go = { items.forEach { downloads.start(it) } }
        if (downloads.isMetered() && bytes > 100_000_000)
            LibraryDialog.confirm(this, "Download on mobile data?", "That’s ${Downloads.megabytes(bytes)}, so Wi-Fi may be better.", "Download") { go() }
        else go()
    }

    private fun confirmRemoval(item: Downloads.Item) {
        LibraryDialog.confirm(this, "Remove the ${item.title.lowercase(Locale.getDefault())}?",
            "This frees ${Downloads.megabytes(item.bytes)}. You can download it again here, but until then the features that need it won’t work.",
            "Remove", destructive = true) { downloads.remove(item) }
    }

    /** One theme, previewed in its own colours. Choosing it rebuilds this screen. */
    private fun themeChoice(theme: AppTheme): LinearLayout {
        val selected = theme.id == t.id
        val option = LinearLayout(this).apply {
            id = when (theme.id) { AppTheme.INK -> R.id.theme_ink; AppTheme.PAPER -> R.id.theme_paper; else -> R.id.theme_classic }
            gravity = Gravity.CENTER_VERTICAL
            if (boards) { setPadding(0, dp(12), 0, dp(12)); minimumHeight = dp(76) } else setPadding(dp(14), dp(14), dp(14), dp(14))
            isFocusable = true; isSelected = selected; contentDescription = "${theme.name} theme, ${theme.summary}"
            // Ink and Paper: a plain ruled row; the tick says which is chosen.
            background = if (boards) ripple(Color.TRANSPARENT, 0) else ripple(t.ground, 16, if (selected) t.link else t.choiceEdge)
            setOnClickListener {
                if (selected) return@setOnClickListener
                // Rebuilding mid-transfer would drop the storage page the export or import is using.
                if (exporting || importFlow.busy) { toast("Wait for the export or import to finish"); return@setOnClickListener }
                settings.theme = theme.id
                recreate()
            }
        }
        val preview = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(7), dp(9), dp(7), dp(8))
            background = shape(theme.ground, 9, if (theme.dark == t.dark) t.choiceEdge else null); clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        preview.addView(View(this).apply { background = shape(theme.text, 1) }, LinearLayout.LayoutParams(dp(26), dp(3)).apply { bottomMargin = dp(5) })
        preview.addView(View(this).apply { background = shape(theme.sub, 1) }, LinearLayout.LayoutParams(dp(18), dp(2)).apply { bottomMargin = dp(8) })
        preview.addView(View(this).apply { background = shape(theme.hero, 3) }, LinearLayout.LayoutParams(-1, dp(14)).apply { bottomMargin = dp(6) })
        preview.addView(View(this).apply { background = shape(theme.accent, 4) }, LinearLayout.LayoutParams(-1, dp(8)))
        option.addView(preview, LinearLayout.LayoutParams(dp(48), dp(62)).apply { marginEnd = dp(14) })
        val labels = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        labels.addView(text(theme.name, 16f).apply { if (boards) typeface = t.medium(this@SettingsActivity) })
        labels.addView(text(theme.summary, if (boards) 13f else 12f, t.sub), lp().apply { topMargin = dp(if (boards) 2 else 4) })
        option.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        if (boards) option.addView(ImageView(this).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            if (selected) { setImageResource(R.drawable.ic_check); imageTintList = ColorStateList.valueOf(t.accent) }
            else { background = shape(Color.TRANSPARENT, 11, t.ring); setPadding(dp(4), dp(4), dp(4), dp(4)) }
        }, LinearLayout.LayoutParams(dp(22), dp(22)).apply { marginStart = dp(12); marginEnd = dp(4) })
        else option.addView(text(if (selected) "✓" else "○", 20f, t.link).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(dp(28), dp(40)))
        return option
    }
    private fun readerChoice(original: Boolean, title: String, subtitle: String, bar: Int, accent: Int): LinearLayout {
        val option = LinearLayout(this).apply {
            id = if (original) R.id.reader_original else R.id.reader_current
            gravity = Gravity.CENTER_VERTICAL; setPadding(dp(14), dp(14), dp(14), dp(14))
            isFocusable = true; contentDescription = "$title, $subtitle reader interface"
            setOnClickListener { settings.originalReader = original; updateChoices() }
        }
        val preview = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; clipToOutline = true
            // A white preview needs an outline on a light card.
            background = shape(Color.WHITE, 9, if (t.dark) null else t.choiceEdge)
            if (!t.dark) setPadding(dp(1), dp(1), dp(1), dp(1))
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        preview.addView(View(this).apply { setBackgroundColor(bar) }, LinearLayout.LayoutParams(-1, dp(12)))
        val lines = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(8), dp(7), dp(8), dp(7)) }
        repeat(3) { lines.addView(View(this).apply { setBackgroundColor(0xffc7cdca.toInt()) }, LinearLayout.LayoutParams(-1, dp(2)).apply { bottomMargin = dp(4) }) }
        preview.addView(lines, LinearLayout.LayoutParams(-1, 0, 1f))
        preview.addView(View(this).apply { setBackgroundColor(accent) }, LinearLayout.LayoutParams(-1, dp(4)))
        option.addView(preview, LinearLayout.LayoutParams(dp(48), dp(62)).apply { marginEnd = dp(14) })
        val labels = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        labels.addView(text(title, 16f)); labels.addView(text(subtitle, 12f, t.sub), lp().apply { topMargin = dp(4) })
        option.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        option.addView(text("", 20f, t.link).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(dp(28), dp(40)))
        choices[original] = option
        return option
    }
    private fun updateChoices() {
        for ((original, view) in choices) {
            val selected = original == settings.originalReader
            view.isSelected = selected
            view.background = ripple(t.ground, 16, if (selected) t.link else t.choiceEdge)
            (view.getChildAt(2) as TextView).text = if (selected) "✓" else "○"
        }
    }
    private fun rebuildColours() {
        colourRows.removeAllViews()
        val colors = JSONObject(settings.annotationPalette).getJSONArray("colors")
        repeat(colors.length()) { i ->
            val c = colors.getJSONObject(i)
            // Ink and Paper rule the colours off like their book lists.
            if (boards && i > 0) colourRows.addView(rule(), lp(dp(1)))
            val row = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL; minimumHeight = dp(56) }
            row.addView(View(this).apply { background = shape(Color.parseColor(c.getString("hex")), 16) },
                LinearLayout.LayoutParams(dp(if (boards) 24 else 28), dp(if (boards) 24 else 28)).apply { marginEnd = dp(if (boards) 14 else 12) })
            row.addView(text(c.getString("name"), if (boards) 15f else 16f).apply {
                gravity = Gravity.CENTER_VERTICAL; maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END
                isFocusable = true; setOnClickListener { editColour(c) }
            }, LinearLayout.LayoutParams(0, dp(48), 1f))
            fun colourAction(icon: Int, label: String, colour: Int, action: () -> Unit) = ImageView(this).apply {
                setImageResource(icon); imageTintList = ColorStateList.valueOf(colour)
                contentDescription = "$label ${c.getString("name")}"; isFocusable = true
                setPadding(dp(13), dp(13), dp(13), dp(13))
                background = ripple(Color.TRANSPARENT, 24)
                setOnClickListener { action() }
            }
            row.addView(colourAction(R.drawable.ic_edit, "Edit", if (boards) t.quiet else t.link) { editColour(c) }, LinearLayout.LayoutParams(dp(48), dp(48)))
            row.addView(colourAction(R.drawable.ic_delete, "Remove", t.sub) { removeColour(c) }, LinearLayout.LayoutParams(dp(48), dp(48)))
            colourRows.addView(row)
        }
    }
    private fun editColour(existing: JSONObject?) {
        val dialog = LibraryDialog(this, if (existing == null) "Add colour" else "Edit / swap colour",
            if (existing == null) "Choose a name and a colour for your annotations."
            else "Changing this colour recolours its annotations across all books.")
        val form = dialog.body
        fun fieldLabel(value: String) {
            form.addView(dialog.fieldLabel(value), lp().apply { topMargin = dp(12); bottomMargin = dp(8) })
        }
        val name = EditText(this).apply {
            id = R.id.colour_name; hint = "e.g. Sea green"; setSingleLine()
            setText(existing?.getString("name") ?: ""); dialog.styleInput(this)
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_CAP_WORDS
        }
        val hex = EditText(this).apply {
            id = R.id.colour_hex; hint = "#44FFC7"; setSingleLine()
            setText(existing?.getString("hex") ?: "#44ffc7"); dialog.styleInput(this)
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            filters = arrayOf(android.text.InputFilter.LengthFilter(7))
        }
        val preview = View(this).apply { background = shape(Color.parseColor(existing?.getString("hex") ?: "#44ffc7"), 12) }
        fieldLabel("Name"); form.addView(name, lp())
        val nameError = text("", 12f, t.danger).apply { visibility = View.GONE }
        form.addView(nameError, lp().apply { topMargin = dp(8) })
        fieldLabel("Choose a colour")
        val swatches = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        // Ink and Paper ring the chosen swatch, as the reader's page swatches do.
        val rings = mutableListOf<Pair<String, FrameLayout>>()
        fun markSwatch(value: String) {
            if (!boards) return
            for ((colour, cell) in rings) {
                val on = colour.equals(value.trim(), ignoreCase = true)
                cell.foreground = if (on) android.graphics.drawable.InsetDrawable(GradientDrawable().apply {
                    shape = GradientDrawable.OVAL; setStroke(dp(2), t.accent); setColor(Color.TRANSPARENT)
                }, dp(4)) else null
                cell.isSelected = on
            }
        }
        listOf("#f7ed7c", "#adf77c", "#44ffc7", "#7cc6f7", "#f77c7c", "#b699ff", "#5495ff", "#54fcff", "#f23535", "#f28c59", "#ff75b7").forEach { colour ->
            val cell = FrameLayout(this).apply {
                contentDescription = "Choose $colour"; isFocusable = true
                background = ripple(Color.TRANSPARENT, 24)
                addView(View(this@SettingsActivity).apply {
                    background = shape(Color.parseColor(colour), 16)
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }, FrameLayout.LayoutParams(dp(32), dp(32), Gravity.CENTER))
                setOnClickListener { hex.setText(colour) }
            }
            rings += colour to cell
            swatches.addView(cell, LinearLayout.LayoutParams(dp(48), dp(48)))
        }
        markSwatch(hex.text.toString())
        form.addView(HorizontalScrollView(this).apply { addView(swatches); isHorizontalScrollBarEnabled = false }, lp(dp(52)))
        fieldLabel("Hex colour"); form.addView(hex, lp())
        val hexError = text("", 12f, t.danger).apply { visibility = View.GONE }
        form.addView(hexError, lp().apply { topMargin = dp(8) })
        form.addView(preview, lp(dp(42)).apply { topMargin = dp(12) })
        hex.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { try { preview.background = shape(Color.parseColor(s.toString()), 12) } catch (_: Exception) {}; markSwatch(s.toString()) }
            override fun afterTextChanged(s: android.text.Editable?) {}
        })
        dialog.buttons("Save") save@{
            nameError.visibility = View.GONE; hexError.visibility = View.GONE
            fun error(view: TextView, message: String) { view.text = message; view.visibility = View.VISIBLE }
            val value = hex.text.toString().trim().lowercase()
            if (!value.matches(Regex("#[0-9a-f]{6}"))) { error(hexError, "Use six hexadecimal digits after #"); return@save }
            if (name.text.toString().trim().length !in 1..80) { error(nameError, "Enter a name (up to 80 characters)"); return@save }
            val config = JSONObject(settings.annotationPalette); val colors = config.getJSONArray("colors")
            if(existing == null && colors.length() >= 64) { error(nameError, "Maximum 64 colours"); return@save }
            val entry = JSONObject().put("id", existing?.getString("id") ?: "hl-" + UUID.randomUUID()).put("name", name.text.toString().trim()).put("hex", value)
            if(existing == null) colors.put(entry) else repeat(colors.length()) { if(colors.getJSONObject(it).getString("id") == existing.getString("id")) colors.put(it, entry) }
            try { settings.annotationPalette = config.toString(); rebuildColours(); dialog.dismiss() }
            catch (_: Exception) { Toast.makeText(this, "Could not save colours", Toast.LENGTH_LONG).show() }
        }
        dialog.show()
    }
    private fun removeColour(c: JSONObject) {
        val config = JSONObject(settings.annotationPalette); val colors = config.getJSONArray("colors")
        if(colors.length() <= 1) { Toast.makeText(this, "Keep at least one colour", Toast.LENGTH_SHORT).show(); return }
        val replacements = (0 until colors.length()).map { colors.getJSONObject(it) }.filter { it.getString("id") != c.getString("id") }
        LibraryDialog(this, "Remove ${c.getString("name")}", "Choose a replacement for its annotations, or delete them.").apply {
            section("Move annotations to")
            replacements.forEach { replacement ->
                action(replacement.getString("name"), swatch = Color.parseColor(replacement.getString("hex"))) {
                    confirmColourRemoval(c, replacement)
                }
            }
            divider()
            action("Delete annotations using this colour", R.drawable.ic_delete, destructive = true) { confirmColourRemoval(c, null) }
            show()
        }
    }
    private fun confirmColourRemoval(c: JSONObject, replacement: JSONObject?) {
        val message = if(replacement == null) "Delete every highlight, underline and note using ${c.getString("name")} across all books? This cannot be undone." else "Move all annotations using ${c.getString("name")} to ${replacement.getString("name")} across all books?"
        LibraryDialog.confirm(this, if(replacement == null) "Delete annotations?" else "Replace colour?",
            message, if(replacement == null) "Delete" else "Replace", destructive = replacement == null) commit@{
            if(!colourStoreReady) { Toast.makeText(this, "Colour storage is loading; try again", Toast.LENGTH_SHORT).show(); return@commit }
            try {
                val updated = AnnotationPalette.remove(settings.annotationPalette, c.getString("id"), replacement?.getString("id"))
                settings.annotationPalette = updated
                colourStore.evaluateJavascript("JSON.stringify((()=>{try{return {ok:true,changed:AnnotationTools.migrateStorage(localStorage,AnnotationTools.palette($updated))}}catch(e){return {ok:false}}})())") { result ->
                    val parsed = try { JSONObject(org.json.JSONTokener(result).nextValue() as String) } catch (_: Exception) { null }
                    if(parsed?.optBoolean("ok") != true) Toast.makeText(this, "Cleanup will retry when a book opens", Toast.LENGTH_LONG).show()
                }
                rebuildColours()
            } catch (_: Exception) { Toast.makeText(this, "Could not remove colour", Toast.LENGTH_LONG).show() }
        }
    }
    private fun whenStoreReady(action: () -> Unit) { if (colourStoreReady) action() else storeWaiters += action }
    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    private suspend fun awaitStore() = suspendCancellableCoroutine { done -> whenStoreReady { if (done.isActive) done.resume(Unit) } }
    private fun refreshUndo() {
        val label = importFlow.undoLabel()
        undoImport.visibility = if (label == null) View.GONE else View.VISIBLE
        undoImportLabel.text = label.orEmpty()
    }
    private fun startImport() {
        if (exporting || importFlow.busy) return
        importFlow.begin()
        try { importData.launch(arrayOf("application/json", "application/octet-stream", "text/plain")) }
        catch (_: android.content.ActivityNotFoundException) { importFlow.cancelled(); toast("No app is available to open files") }
    }
    private fun startExport() {
        if (exporting || importFlow.busy) return
        exporting = true
        try { exportData.launch(DataExport.fileName(System.currentTimeMillis())) }
        catch (_: android.content.ActivityNotFoundException) { exporting = false; toast("No app is available to save the file") }
    }
    private suspend fun evaluate(script: String): String? = suspendCancellableCoroutine { done ->
        colourStore.evaluateJavascript(script) { if (done.isActive) done.resume(it) }
    }
    private fun writeExport(uri: android.net.Uri) = scope.launch {
        try {
            val books = withContext(Dispatchers.IO) {
                val recency = BookRecency(this@SettingsActivity)
                BookRepository(this@SettingsActivity).all().map { DataExport.describe(it, recency.time(it.id)) }
            }
            val removed = withContext(Dispatchers.IO) { RemovedBooks(this@SettingsActivity).takeJson() }
            val storage = DataExport.storage(evaluate(DataExport.script(books.map { it.id }, removed)), books.map { it.id }.toSet())
                ?: error("Storage unavailable")
            val palette = settings.annotationPalette
            val summary = withContext(Dispatchers.IO) {
                val file = DataExport.build(books, storage, ShelfStore(this@SettingsActivity).all(), palette,
                    System.currentTimeMillis(), BuildConfig.VERSION_NAME)
                val bytes = file.toString(2).toByteArray(Charsets.UTF_8)
                ExportWrite.write(exportDocument(uri), bytes)
                DataExport.summary(file)
            }
            fun count(n: Int, one: String) = "$n $one" + if (n == 1) "" else "s"
            toast("Data exported: ${count(summary.books, "book")}, ${count(summary.highlights, "highlight")}" +
                " (${count(summary.notes, "note")}), ${count(summary.bookmarks, "bookmark")}")
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            // Failing before the write, only the new empty file is removed; a file
            // chosen to be replaced keeps its old contents. ExportWrite cleans up its own failures.
            withContext(NonCancellable + Dispatchers.IO) {
                try {
                    if (exportDocument(uri).size() == 0L) android.provider.DocumentsContract.deleteDocument(contentResolver, uri)
                } catch (_: Exception) {}
            }
            toast("Could not export data")
        } finally { exporting = false }
    }
    private fun exportDocument(uri: android.net.Uri) = object : ExportWrite.Document {
        override fun size(): Long? = contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.SIZE), null, null, null)
            ?.use { if (it.moveToFirst() && !it.isNull(0)) it.getLong(0) else null }
        override fun read(): ByteArray = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: error("Unreadable")
        // "wt" truncates a file being replaced; not every provider accepts it.
        override fun open(): java.io.OutputStream? = try { contentResolver.openOutputStream(uri, "wt") } catch (_: Exception) { null }
            ?: contentResolver.openOutputStream(uri, "w")
        override fun delete() { android.provider.DocumentsContract.deleteDocument(contentResolver, uri) }
    }
    override fun onDestroy() {
        if (::downloads.isInitialized) downloads.unwatch(downloadsChanged)
        scope.cancel(); if(::colourStore.isInitialized) colourStore.destroy(); super.onDestroy()
    }
}
