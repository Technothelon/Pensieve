package com.bookshelf.reader

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.ActionMode
import android.view.KeyEvent
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebChromeClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Toast
import org.json.JSONTokener
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.net.URLEncoder

class ReaderActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private lateinit var container: FrameLayout
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var loader: WebViewAssetLoader
    private var bookId: String = ""
    private lateinit var repo: BookRepository
    private val manifestMimes = java.util.concurrent.ConcurrentHashMap<String, String>()
    private val obfuscatedFonts = java.util.concurrent.ConcurrentHashMap<String, List<FontObfuscation.Key>>()
    private val bridge = Bridge()
    /** Real taps on the reader; Search and Ask Claude leave the app only right after one. */
    private val userTap = UserTap()
    private val appSettings by lazy { AppSettings(this) }
    /**
     * The offline dictionary, opened on the first lookup once it's downloaded (Downloads.DICTIONARY),
     * so one downloaded while the reader is open is found. Closed with the reader.
     */
    private var dictionaryOpened: OfflineDictionary? = null
    private var dictionaryClosed = false
    private val dictionaryLock = Any()
    private val dictionary: OfflineDictionary?
        get() = synchronized(dictionaryLock) {
            dictionaryOpened ?: if (dictionaryClosed) null else Downloads.of(this).readyFile(Downloads.DICTIONARY)?.let { file ->
                try { OfflineDictionary.open(file).also { dictionaryOpened = it } } catch (e: Exception) {
                    android.util.Log.e("ReaderActivity", "Offline dictionary unavailable", e); null
                }
            }
        }
    /** Dictation for the note editor (Dictation.kt), made on the first use; null where it can't run. */
    private var dictation: Dictation? = null
    private fun dictation(): Dictation? = dictation
        ?: if (Dictation.isSupported) Dictation(this, ::inDictionary) { type, text -> onDictation(type, text) }.also { dictation = it } else null
    /**
     * Whether the offline dictionary has [word], for dictation's name fixes. Without the dictionary
     * every word counts as English, so no name is put in.
     */
    private fun inDictionary(word: String): Boolean {
        val d = dictionary ?: return true
        return try { d.entries(word) != null } catch (_: Exception) { true }
    }
    /** What to do once the microphone is allowed, while Android asks. */
    private var afterMicrophone: (() -> Unit)? = null

    /** A network that has been checked to reach the internet (not just a Wi-Fi with no connection). */
    private fun isOnline(): Boolean = try {
        val cm = getSystemService(ConnectivityManager::class.java)
        val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
        caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } catch (_: SecurityException) { true }

    /** Ink and Paper dress the reader in their own toolbars; Classic keeps the Reader interface choice. */
    private val chrome by lazy { AppTheme.of(this).readerChrome(appSettings.originalReader) }
    /* Content revision for derived-cache validation. Imports mint one in
     * meta.json; books imported before revisions existed get one assigned
     * here, once, on first open after the update. Only meta.json is
     * touched — annotations and reading positions (WebView storage) are
     * never erased by this migration. The reader adopts its word/page
     * caches only when they carry this same revision (see loadWordCache).
     * The update is atomic (see BookMetaRevision); a failed persist returns
     * "" so the caller falls back to unversioned trust instead of treating
     * an unpersisted revision as durable. */
    private fun contentRevision(bookId: String): String {
        try {
            val bookDir = File(File(filesDir.canonicalFile, "books"), bookId).canonicalFile
            val metaFile = File(bookDir, "meta.json")
            if (!metaFile.isFile) return ""
            // Initialize against the latest JSON under the same lock as cover
            // repair. Concurrent opens must adopt one persisted revision.
            // Persisted? Hand it out. Otherwise "" — the reader
            // then trusts caches exactly as before revisions existed, and a
            // later successful open migrates (recomputing once) instead of
            // storming a rebuild on every launch.
            return BookMetaRevision.ensureRevision(metaFile) ?: ""
        } catch (_: Exception) {
            return ""
        }
    }

    private fun loadManifestMimes(bookId: String) {        manifestMimes.clear()
        obfuscatedFonts.clear()
        val booksDirCanonical = File(filesDir.canonicalFile, "books")
        val bookDirCanonical = File(booksDirCanonical, bookId).canonicalFile
        if (!bookDirCanonical.isDirectory) return
        try {
            var opfRelPath: String? = null
            val metaFile = File(bookDirCanonical, "meta.json")
            if (metaFile.isFile) {
                val json = JSONObject(metaFile.readText())
                opfRelPath = json.optString("opf").takeIf { it.isNotBlank() }
            }
            if (opfRelPath == null) {
                val container = File(bookDirCanonical, "META-INF/container.xml")
                if (container.isFile) {
                    val doc = SafeXml.parse(container)
                    val nodes = doc.getElementsByTagNameNS("*", "rootfile")
                    for (i in 0 until nodes.length) {
                        val fullPath = (nodes.item(i) as? org.w3c.dom.Element)?.getAttribute("full-path")
                        if (!fullPath.isNullOrBlank()) {
                            opfRelPath = fullPath
                            break
                        }
                    }
                }
            }
            if (opfRelPath != null) {
                val opfFile = File(bookDirCanonical, opfRelPath).canonicalFile
                if (opfFile.isFile && opfFile.path.startsWith(bookDirCanonical.path + File.separator)) {
                    val opfDir = opfFile.parentFile ?: bookDirCanonical
                    val doc = SafeXml.parse(opfFile)
                    val items = doc.getElementsByTagNameNS("*", "item")
                    for (i in 0 until items.length) {
                        val item = items.item(i) as? org.w3c.dom.Element ?: continue
                        val href = item.getAttribute("href").takeIf { it.isNotBlank() } ?: continue
                        val mediaType = item.getAttribute("media-type").takeIf { it.isNotBlank() } ?: continue
                        val cleanHref = href.substringBefore('#').substringBefore('?')
                        val itemFile = BookResourcePaths.resolve(bookDirCanonical, opfDir, cleanHref) ?: continue
                        // Canonical filenames are unambiguous. Encoded aliases
                        // can collide with another resource's literal '%' name.
                        manifestMimes[itemFile.path] = mediaType
                    }
                    // Fonts the publisher scrambled (META-INF/encryption.xml); respond() unscrambles them.
                    try { obfuscatedFonts.putAll(FontObfuscation.plan(bookDirCanonical, doc)) }
                    catch (e: Exception) { android.util.Log.w("ReaderActivity", "Failed to read font obfuscation", e) }
                }
            }
        } catch (e: Exception) {
            android.util.Log.w("ReaderActivity", "Failed to parse manifest MIME types", e)
        }
    }

    private class SelectionActionModeCallback(private val original: ActionMode.Callback) : ActionMode.Callback2() {
        override fun onCreateActionMode(mode: ActionMode?, menu: Menu?): Boolean {
            original.onCreateActionMode(mode, menu)
            menu?.clear()
            return true
        }

        override fun onPrepareActionMode(mode: ActionMode?, menu: Menu?): Boolean {
            original.onPrepareActionMode(mode, menu)
            menu?.clear()
            return false
        }

        override fun onActionItemClicked(mode: ActionMode?, item: MenuItem?): Boolean {
            return original.onActionItemClicked(mode, item)
        }

        override fun onDestroyActionMode(mode: ActionMode?) {
            original.onDestroyActionMode(mode)
        }

        override fun onGetContentRect(mode: ActionMode?, view: View?, outRect: android.graphics.Rect?) {
            if (original is ActionMode.Callback2) {
                original.onGetContentRect(mode, view, outRect)
            } else {
                super.onGetContentRect(mode, view, outRect)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        bookId = intent.getStringExtra("book") ?: run { finish(); return }
        loadManifestMimes(bookId)
        repo = BookRepository(this)
        if (File(File(filesDir, "books"), "$bookId/meta.json").isFile) BookRecency(this).opened(bookId)

        web = object : WebView(this) {
            override fun startActionMode(callback: ActionMode.Callback?, type: Int): ActionMode? {
                val wrapped = callback?.let { SelectionActionModeCallback(it) } ?: callback
                return super.startActionMode(wrapped, type)
            }

            override fun startActionMode(callback: ActionMode.Callback?): ActionMode? {
                val wrapped = callback?.let { SelectionActionModeCallback(it) } ?: callback
                return super.startActionMode(wrapped)
            }

            // Seen here before the page gets them, so a script cannot fake them.
            override fun dispatchTouchEvent(event: MotionEvent): Boolean {
                if (event.actionMasked == MotionEvent.ACTION_UP) userTap.tapped(event.eventTime)
                return super.dispatchTouchEvent(event)
            }

            override fun dispatchKeyEvent(event: KeyEvent): Boolean {
                if (event.action == KeyEvent.ACTION_UP && event.keyCode in ACTIVATE_KEYS) userTap.tapped(event.eventTime)
                return super.dispatchKeyEvent(event)
            }
        }
        container = FrameLayout(this)
        container.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(container)
        window.statusBarColor = chrome.bar
        window.navigationBarColor = chrome.bar
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
            val attr = window.attributes
            attr.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = attr
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fullscreenView != null) { callback.onCustomViewHidden(); return }
                fullscreenView = view
                fullscreenCallback = callback
                container.addView(view, FrameLayout.LayoutParams(-1, -1))
                updateSystemUi()
            }
            override fun onHideCustomView() { closeMediaFullscreen() }
        }

        loader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val s: WebSettings = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val sbH = getStatusBarHeightDp()
                view?.evaluateJavascript(
                    "document.documentElement.style.setProperty('--status-bar-height', '${sbH}px');",
                    null
                )
            }
            override fun shouldInterceptRequest(
                view: WebView, request: WebResourceRequest
            ): WebResourceResponse {
                if (!LocalOnlyWeb.isLocal(request.url.scheme, request.url.host)) return LocalOnlyWeb.blocked()
                // Uri.path and AssetLoader PathHandlers receive decoded paths.
                // Keep book URLs encoded until our single filesystem boundary.
                val encodedPath = request.url.encodedPath
                if (request.url.host == "appassets.androidplatform.net" && encodedPath?.startsWith("/book/") == true) {
                    return BookFilesHandler().respond(encodedPath.removePrefix("/book/"), request.requestHeaders.entries.firstOrNull { it.key.equals("Range", true) }?.value)
                }
                return loader.shouldInterceptRequest(request.url)
                    ?: WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (LocalOnlyWeb.isLocal(url.scheme, url.host)) return false
                if (LocalOnlyWeb.shouldOpenExternally(url.scheme, url.host, request.hasGesture())) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    } catch (_: ActivityNotFoundException) {
                        Toast.makeText(this@ReaderActivity, "No app can open this link", Toast.LENGTH_SHORT).show()
                    }
                }
                return true
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web.addJavascriptInterface(bridge, "BookshelfNative")

        val engineVersion = System.currentTimeMillis() // cache-bust engine assets after updates
        val contentRev = contentRevision(bookId) // derived-cache identity (word/page counts)
        web.loadUrl(
            "https://appassets.androidplatform.net/assets/engine/reader.html?book=$bookId&root=../../book/&rev=$contentRev&v=$engineVersion&chrome=${chrome.param}"
        )
        updateSystemUi()
    }

    /* serve files/books/<id>/... with correct mime types, strictly scoped to bookDirCanonical */
    private inner class BookFilesHandler {
        fun respond(encodedPath: String, range: String?): WebResourceResponse {
            val booksDirCanonical = File(filesDir.canonicalFile, "books")
            val bookDirCanonical = File(booksDirCanonical, bookId).canonicalFile
            val f = BookResourcePaths.resolve(bookDirCanonical, booksDirCanonical, encodedPath) ?: return notFound()
            if (!f.isFile) return notFound()
            val declaredMime = manifestMimes[f.path]
            var mime = declaredMime ?: MIME[f.extension.lowercase()] ?: "application/octet-stream"
            // The HP enhanced edition declares iBooks/legacy MIMEs that Chromium
            // cannot render (widget pages as application/x-ibooks-html stay
            // about:blank; widget CSS/JS/MP4/PNG declared as text/xml break
            // styles, scripts and blob-typed video). Remap only those, keeping
            // chapter XHTML declarations (xhtml+xml / text/xml on .xhtml) intact
            // so XML parsing behaviour is preserved.
            val ext = f.extension.lowercase()
            if (mime == "application/x-ibooks-html") {
                mime = "text/html"
            } else if (mime == "application/x-javascript") {
                mime = "text/javascript"
            } else if (mime == "application/x-font-ttf") {
                mime = "font/ttf"
            } else if (mime == "application/x-font-otf") {
                mime = "font/otf"
            } else if (mime == "text/xml" || mime == "application/xml") {
                if (ext == "html" || ext == "htm") mime = "text/html"
                else if (ext == "css" || ext == "js") mime = MIME[ext] ?: mime
                else if (ext in setOf("png", "jpg", "jpeg", "gif", "webp", "svg", "mp4", "m4v", "webm", "mp3", "m4a", "ogg", "wav", "otf", "ttf", "woff", "woff2")) mime = MIME[ext] ?: mime
            }
            // A publisher-scrambled font is served unscrambled (same length); everything else as stored.
            fun body(): java.io.InputStream = obfuscatedFonts[f.path]?.let { FontObfuscation.open(f, it) } ?: FileInputStream(f)
            if (range == null) return WebResourceResponse(mime, null, 200, "OK", mapOf("Content-Length" to f.length().toString(), "Accept-Ranges" to "bytes"), body())
            val size = f.length()
            val span = ByteRanges.parse(range, size)
            if (span == null) return WebResourceResponse(mime, null, 416, "Range Not Satisfiable", mapOf("Content-Range" to "bytes */$size"), java.io.ByteArrayInputStream(ByteArray(0)))
            return WebResourceResponse(mime, null, 206, "Partial Content", mapOf("Content-Range" to "bytes ${span.start}-${span.end}/$size", "Content-Length" to span.length.toString(), "Accept-Ranges" to "bytes"), ByteRanges.prefix(body(), span.end))
        }

        private fun notFound() = WebResourceResponse(
            "text/plain", "utf-8", 404, "Not Found",
            mapOf("Access-Control-Allow-Origin" to "*"),
            java.io.ByteArrayInputStream(ByteArray(0))
        )
    }

    private val MIME = mapOf(
        "html" to "text/html", "htm" to "text/html",
        "xhtml" to "application/xhtml+xml",
        "css" to "text/css", "js" to "text/javascript",
        "json" to "application/json",
        "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg",
        "gif" to "image/gif", "webp" to "image/webp", "svg" to "image/svg+xml",
        "mp4" to "video/mp4", "m4v" to "video/mp4", "webm" to "video/webm",
        "mp3" to "audio/mpeg", "m4a" to "audio/mp4", "ogg" to "audio/ogg", "wav" to "audio/wav",
        "otf" to "font/otf", "ttf" to "font/ttf",
        "woff" to "font/woff", "woff2" to "font/woff2",
        "opf" to "application/oebps-package+xml",
        "ncx" to "application/xml", "xml" to "application/xml",
        "plist" to "application/xml", "txt" to "text/plain",
    )

    /* JS bridge: engine calls into the app */
    inner class Bridge {
        @JavascriptInterface
        fun getAnnotationPalette(): String = appSettings.annotationPalette

        @JavascriptInterface
        fun setAnnotationPalette(json: String): Boolean = try {
            appSettings.appendImportedColours(json)
            true
        } catch (_: Exception) { false }

        @JavascriptInterface
        fun getDefaultMarginPercent(): Double = appSettings.defaultMargin.toDouble()

        /** Text size (1 = 100%) for a book with no saved size of its own. */
        @JavascriptInterface
        fun getDefaultFontScale(): Double = appSettings.defaultTextSize / 100.0

        /** Books removed since a page last asked; the engine deletes their data. */
        @JavascriptInterface
        fun takeRemovedBooks(): String = RemovedBooks(this@ReaderActivity).takeJson()

        @Volatile
        var latestProgressJson: String? = null

        @JavascriptInterface
        fun saveReadingProgress(json: String) {
            latestProgressJson = json
            writeProgressFile(json)
        }

        @JavascriptInterface
        fun close() {
            runOnUiThread { finish() }
        }

        @JavascriptInterface
        fun copyToClipboard(text: String) {
            runOnUiThread {
                try {
                    val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    val clip = ClipData.newPlainText("Pensieve", text)
                    clipboard.setPrimaryClip(clip)
                    Toast.makeText(this@ReaderActivity, "Copied to clipboard", Toast.LENGTH_SHORT).show()
                } catch (e: Exception) {
                    android.util.Log.e("ReaderActivity", "Failed to copy to clipboard", e)
                }
            }
        }

        @JavascriptInterface
        fun askClaude(text: String, bookTitle: String) {
            // A book script can call this too; only the reader's own button, tapped, opens Claude.
            if (!userTap.take(SystemClock.uptimeMillis())) {
                android.util.Log.w("ReaderActivity", "Ask Claude refused: no tap")
                return
            }
            runOnUiThread {
                try {
                    val prompt = if (bookTitle.isNotBlank()) {
                        "Explain this excerpt from $bookTitle:\n\n\"$text\""
                    } else {
                        "Explain this excerpt:\n\n\"$text\""
                    }

                    try {
                        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        clipboard.setPrimaryClip(ClipData.newPlainText("Claude Excerpt", prompt))
                    } catch (_: Exception) {}

                    val pm = packageManager
                    val claudePackage = "com.anthropic.claude"
                    val launchIntent = pm.getLaunchIntentForPackage(claudePackage)

                    if (launchIntent != null) {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, prompt)
                            `package` = claudePackage
                        }
                        if (sendIntent.resolveActivity(pm) != null) {
                            startActivity(sendIntent)
                            return@runOnUiThread
                        } else {
                            startActivity(launchIntent)
                            return@runOnUiThread
                        }
                    }

                    val encoded = URLEncoder.encode(prompt, "UTF-8")
                    val webIntent = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("https://claude.ai/new?q=$encoded")
                    )
                    startActivity(webIntent)
                } catch (e: Exception) {
                    android.util.Log.e("ReaderActivity", "Failed to launch Claude", e)
                    Toast.makeText(this@ReaderActivity, "Could not open Claude", Toast.LENGTH_SHORT).show()
                }
            }
        }

        /**
         * The selection bar's Search button: a Google search for the passage, in the browser.
         * Returns false, opening nothing, when there is no internet; the page then shows define().
         * A book script can call this too, so the browser opens only right after a real tap.
         */
        @JavascriptInterface
        fun searchWeb(text: String): Boolean {
            if (text.isBlank()) return true
            if (!isOnline()) return false
            if (!userTap.take(SystemClock.uptimeMillis())) {
                android.util.Log.w("ReaderActivity", "Search refused: no tap")
                return true
            }
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(WebSearch.googleUrl(text))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (_: ActivityNotFoundException) {
                    Toast.makeText(this@ReaderActivity, "No app can open this search", Toast.LENGTH_SHORT).show()
                }
            }
            return true
        }

        /** The offline dictionary's card for a selection (OfflineDictionary.lookup), or "" when it has no entry. */
        @JavascriptInterface
        fun define(text: String): String = try { dictionary?.lookup(text) ?: "" } catch (_: Exception) { "" }

        /** Whether the offline dictionary is downloaded; the card says where to get it when it isn't. */
        @JavascriptInterface
        fun hasDictionary(): Boolean = Downloads.of(this@ReaderActivity).isReady(Downloads.DICTIONARY)

        /** Whether this phone can dictate; the note editor shows its microphone only then. */
        @JavascriptInterface
        fun canDictate(): Boolean = Dictation.isSupported

        /**
         * Dictates into the note editor. [names] are the book's names, one a line, for Parakeet to
         * favour, and the names the book writes side by side ("Diagon Alley").
         */
        @JavascriptInterface
        fun startDictation(names: String) {
            val list = names.lines().map { it.trim() }.filter { it.isNotEmpty() }
            runOnUiThread { beginDictation(list) }
        }

        /** Stops listening; Parakeet hears the rest and the note is punctuated. */
        @JavascriptInterface
        fun stopDictation() { runOnUiThread { dictation?.stop() } }

        /** Stops at once (Save, Cancel, typing): the note keeps what it shows. */
        @JavascriptInterface
        fun cancelDictation() { runOnUiThread { dictation?.cancel() } }

        @JavascriptInterface
        fun getStatusBarHeight(): Float = getStatusBarHeightDp()

        @JavascriptInterface
        fun setChromeVisible(visible: Boolean) {
            runOnUiThread {
                chromeVisible = visible
                updateSystemUi()
            }
        }

        @JavascriptInterface
        fun showKeyboard() {
            runOnUiThread {
                try {
                    web.requestFocus()
                    val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                    imm?.showSoftInput(web, 0)
                } catch (e: Exception) {
                    android.util.Log.e("ReaderActivity", "Failed to show keyboard", e)
                }
            }
        }

        @JavascriptInterface
        fun hideKeyboard() {
            runOnUiThread {
                try {
                    val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                    imm?.hideSoftInputFromWindow(web.windowToken, 0)
                } catch (e: Exception) {
                    android.util.Log.e("ReaderActivity", "Failed to hide keyboard", e)
                }
            }
        }
    }

    /* ---------- dictation ----------
     * The note editor's microphone. The first time, the voice model is offered for
     * download (once); then Android asks for the microphone; then Dictation.kt listens
     * and the reader writes what it hears into the note (window.onNativeDictation). */

    private fun beginDictation(names: List<String>) {
        val d = dictation() ?: return sendDictation("idle")
        val listen = { withMicrophone { d.start(names) } }
        when {
            d.isModelPresent() -> listen()
            // Already downloading (from Settings, or the offer on first launch): show how far it's got.
            Downloads.of(this).isActive(Downloads.VOICE) -> downloadVoiceModel(listen)
            else -> offerVoiceModel(listen)
        }
    }

    private fun onDictation(type: String, text: String) {
        if (type == "error") {
            Toast.makeText(this, "Dictation stopped: $text", Toast.LENGTH_LONG).show()
            sendDictation("idle")
        } else sendDictation(type, text)
    }

    private fun sendDictation(type: String, text: String = "") {
        val event = JSONObject().put("type", type).put("text", text)
        try { web.evaluateJavascript("window.onNativeDictation && window.onNativeDictation($event)", null) } catch (_: Exception) {}
    }

    private fun offerVoiceModel(then: () -> Unit) {
        val downloads = Downloads.of(this)
        val size = "about ${Downloads.megabytes(downloads.bytesLeft(Downloads.VOICE))}"
        var accepted = false
        val ask = LibraryDialog(this, "Download the voice model?")
        ask.body.addView(ask.label("Dictation runs on this phone, with a speech model called Parakeet. Your words appear " +
            "about a minute at a time as you speak, and the note is punctuated when you stop. It needs a one-time " +
            "download of $size. After that it works offline, and nothing you say leaves the phone." +
            (if (downloads.isMetered()) " You’re on mobile data, so Wi-Fi may be better." else ""), 16f).apply { setLineSpacing(ask.dp(4).toFloat(), 1f) })
        ask.buttons("Download") { accepted = true; ask.dismiss(); downloadVoiceModel(then) }
        ask.setOnDismissListener { if (!accepted) sendDictation("idle") }
        ask.show()
    }

    /**
     * Downloads the voice model, then listens. Closing the box leaves the download going (Settings
     * shows it); Stop download stops it.
     */
    private fun downloadVoiceModel(then: () -> Unit) {
        val downloads = Downloads.of(this)
        val voice = Downloads.VOICE
        if (!downloads.isActive(voice) && !isOnline()) {
            Toast.makeText(this, "No internet. The voice model needs a connection, just this once.", Toast.LENGTH_LONG).show()
            return sendDictation("idle")
        }
        val box = LibraryDialog(this, "Downloading the voice model")
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000; isIndeterminate = true; progressTintList = ColorStateList.valueOf(box.t.link)
        }
        val note = box.label("Starting…", 14f, box.t.sub)
        box.body.addView(bar, LinearLayout.LayoutParams(-1, -2))
        box.body.addView(note, LinearLayout.LayoutParams(-1, -2).apply { topMargin = box.dp(8) })
        box.body.addView(box.label("Closing this leaves it downloading. Settings, under Downloads, shows how far it’s got.", 13f, box.t.sub),
            LinearLayout.LayoutParams(-1, -2).apply { topMargin = box.dp(12) })
        var over = false
        val watcher = {
            when (val s = downloads.state(voice)) {
                is Downloads.State.Running -> {
                    bar.isIndeterminate = false
                    bar.progress = (s.done * 1000 / s.total).toInt()
                    note.text = "${Downloads.megabytes(s.done)} of ${Downloads.megabytes(s.total)}"
                }
                Downloads.State.Waiting -> note.text = "Waiting for another download to finish…"
                Downloads.State.Ready -> if (!over) {
                    over = true; box.dismiss()
                    if (!isFinishing && !isDestroyed) then()
                }
                is Downloads.State.Failed -> if (!over) {
                    over = true; box.dismiss()
                    Toast.makeText(this, "The voice model didn’t download: ${s.reason}. Try again later.", Toast.LENGTH_LONG).show()
                    sendDictation("idle")
                }
                Downloads.State.Missing -> if (!over) { over = true; box.dismiss(); sendDictation("idle") }   // stopped in Settings
            }
        }
        downloads.watch(watcher)
        downloads.start(voice)
        watcher()
        box.buttons("Stop download", cancel = false) { downloads.cancel(voice); box.dismiss() }
        box.setOnDismissListener {
            downloads.unwatch(watcher)
            if (!over) { over = true; sendDictation("idle") }
        }
        box.show()
    }

    private fun withMicrophone(then: () -> Unit) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) return then()
        afterMicrophone = then
        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MICROPHONE)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_MICROPHONE) return
        val then = afterMicrophone
        afterMicrophone = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) then?.invoke() else {
            Toast.makeText(this, "Dictation needs the microphone.", Toast.LENGTH_SHORT).show()
            sendDictation("idle")
        }
    }

    /* ---------- chrome ---------- */

    private var chromeVisible: Boolean = true

    private fun getStatusBarHeightDp(): Float {
        val resourceId = resources.getIdentifier("status_bar_height", "dimen", "android")
        val px = if (resourceId > 0) resources.getDimensionPixelSize(resourceId) else 0
        val density = resources.displayMetrics.density
        return if (density > 0) px / density else 24f
    }

    private fun updateSystemUi() {
        if (fullscreenView != null) {
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            )
            return
        }
        if (chromeVisible) {
            // Chrome visible: Android notification/status bar is part of the header (Lithium flag 1792)
            var flags = (
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            )
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                if (chrome.lightBars) flags = flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                else flags = flags and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
            }
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O && chrome.lightBars) {
                flags = flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            }
            window.decorView.systemUiVisibility = flags
        } else {
            // Immersive reading mode (Lithium flag 3846)
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    /* Back closes the topmost reader overlay first (review P1-6);
     * if no overlay is open, pops the reading jump history backstack;
     * only when backstack is empty do we leave the reader to library. */
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (fullscreenView != null) { closeMediaFullscreen(); return }
        web.evaluateJavascript(
            "window.__handleBack ? window.__handleBack() : (window.__closeTopOverlay ? window.__closeTopOverlay() : false)"
        ) { result ->
            val handled = result?.trim()?.removeSurrounding("\"") == "true"
            runOnUiThread {
                if (handled) return@runOnUiThread
                finish()
            }
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) updateSystemUi()
    }

    /* persist reading position for the library's progress badges:
     * JS owns the numbers; we snapshot them into files/books/<id>/progress.json */
    private fun flushReadingProgress() {
        val json = bridge.latestProgressJson
        if (!json.isNullOrBlank()) writeProgressFile(json)
    }

    /** Both the bridge thread and the main thread write it, so it goes through ProgressFile. */
    private fun writeProgressFile(json: String) {
        try {
            val booksDirCanonical = File(filesDir.canonicalFile, "books")
            val bookDirCanonical = File(booksDirCanonical, bookId).canonicalFile
            ProgressFile.writeQuickly(File(bookDirCanonical, "progress.json"), json)
        } catch (_: Exception) {}
    }

    override fun onPause() {
        super.onPause()
        dictation?.stop()
        try { web.evaluateJavascript("window.__onPause && window.__onPause()", null) } catch (_: Exception) {}
        try { web.onPause() } catch (_: Exception) {}
        flushReadingProgress()
        web.evaluateJavascript(
            "window.__readingState ? JSON.stringify(window.__readingState()) : null"
        ) { result ->
            try {
                val decoded = JSONTokener(result ?: "null").nextValue() as? String
                if (decoded != null) writeProgressFile(decoded)
            } catch (_: Exception) {}
        }
    }

    override fun onResume() {
        super.onResume()
        try { web.onResume() } catch (_: Exception) {}
        updateSystemUi()
        // onPageFinished runs once, but lock/unlock can change insets —
        // re-apply status-bar height and let the engine re-assert nav state.
        try {
            val sbH = getStatusBarHeightDp()
            web.evaluateJavascript(
                "document.documentElement.style.setProperty('--status-bar-height', '${sbH}px');" +
                "window.__onResume && window.__onResume();" +
                "window.PensieveAnnotations && window.PensieveAnnotations.refreshPalette()",
                null
            )
        } catch (_: Exception) {}
    }

    private fun closeMediaFullscreen() {
        fullscreenView?.let { container.removeView(it) }
        fullscreenView = null
        fullscreenCallback?.onCustomViewHidden()
        fullscreenCallback = null
        updateSystemUi()
    }

    override fun onDestroy() {
        flushReadingProgress()
        closeMediaFullscreen()
        web.destroy()
        synchronized(dictionaryLock) {
            dictionaryClosed = true
            try { dictionaryOpened?.close() } catch (_: Exception) {}
            dictionaryOpened = null
        }
        dictation?.close()
        super.onDestroy()
    }

    private companion object {
        /** Keys that press a focused button, for keyboard users. */
        val ACTIVATE_KEYS = setOf(KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_SPACE)
        const val REQUEST_MICROPHONE = 41
    }
}
