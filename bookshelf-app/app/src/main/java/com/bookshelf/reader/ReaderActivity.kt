package com.bookshelf.reader

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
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
import android.widget.Toast
import org.json.JSONTokener
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.net.URLEncoder
import java.util.regex.Pattern

class ReaderActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private lateinit var container: FrameLayout
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var loader: WebViewAssetLoader
    private var bookId: String = ""
    private lateinit var repo: BookRepository
    private val manifestMimes = java.util.concurrent.ConcurrentHashMap<String, String>()
    private val bridge = Bridge()
    private val appSettings by lazy { AppSettings(this) }
    private val originalReader by lazy { appSettings.originalReader }
    private val annotationScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var pendingAnnotationExport: String? = null
    private var annotationExportPreparing = false
    private var pendingAnnotationImport: String? = null
    private var readerPageFinished = false
    private val createAnnotationFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val pending = pendingAnnotationExport
        pendingAnnotationExport = null
        if (pending != null) {
            val source = File(cacheDir, pending)
            val uri = result.data?.data
            if (result.resultCode == RESULT_OK && uri != null) annotationScope.launch {
                try {
                    withContext(Dispatchers.IO) { contentResolver.openOutputStream(uri, "w")?.use { output -> source.inputStream().use { it.copyTo(output) } } ?: error("No output stream") }
                    Toast.makeText(this@ReaderActivity, "Annotations exported", Toast.LENGTH_SHORT).show()
                } catch (_: Exception) { Toast.makeText(this@ReaderActivity, "Could not export annotations", Toast.LENGTH_LONG).show() }
                finally { source.delete() }
            } else source.delete()
        }
    }
    private val openAnnotationFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if(uri != null) annotationScope.launch {
            try {
                val text = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { input ->
                        val bytes = input.readBytesLimited(8 * 1024 * 1024)
                        Charsets.UTF_8.newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(bytes)).toString()
                    } ?: error("No input stream")
                }
                pendingAnnotationImport = text
                deliverAnnotationImport()
            } catch (_: Exception) { Toast.makeText(this@ReaderActivity, "Could not read annotations (UTF-8 file, maximum 8 MB)", Toast.LENGTH_LONG).show() }
        }
    }
    private fun java.io.InputStream.readBytesLimited(limit: Int): ByteArray {
        val output = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(16384)
        while(true) { val n=read(buffer); if(n<0)break; require(output.size()+n<=limit); output.write(buffer,0,n) }
        return output.toByteArray()
    }
    private fun deliverAnnotationImport() {
        if(!readerPageFinished || pendingAnnotationImport == null) return
        val text=pendingAnnotationImport!!; pendingAnnotationImport=null
        web.evaluateJavascript("window.PensieveAnnotations.receiveImport(${JSONObject.quote(text)})", null)
    }
    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("annotationExport",pendingAnnotationExport)
        super.onSaveInstanceState(outState)
    }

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
                    val factory = javax.xml.parsers.DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
                    val doc = factory.newDocumentBuilder().parse(container)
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
                    val factory = javax.xml.parsers.DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
                    try { factory.setFeature("http://xml.org/sax/features/external-general-entities", false) } catch (_: Exception) {}
                    try { factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false) } catch (_: Exception) {}
                    val builder = factory.newDocumentBuilder()
                    builder.setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) }
                    val doc = builder.parse(opfFile)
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
        pendingAnnotationExport = savedInstanceState?.getString("annotationExport")?.takeIf {
            it.matches(Regex("annotations-[a-zA-Z0-9-]+\\.pending")) && File(cacheDir,it).isFile
        }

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
        }
        container = FrameLayout(this)
        container.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(container)
        val barColor = android.graphics.Color.parseColor(if (originalReader) "#FFFFFF" else "#1C3254")
        window.statusBarColor = barColor
        window.navigationBarColor = barColor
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
                readerPageFinished = true
                deliverAnnotationImport()
                val sbH = getStatusBarHeightDp()
                view?.evaluateJavascript(
                    "document.documentElement.style.setProperty('--status-bar-height', '${sbH}px');",
                    null
                )
            }
            override fun shouldInterceptRequest(
                view: WebView, request: WebResourceRequest
            ): WebResourceResponse? {
                // Uri.path and AssetLoader PathHandlers receive decoded paths.
                // Keep book URLs encoded until our single filesystem boundary.
                val encodedPath = request.url.encodedPath
                if (request.url.host == "appassets.androidplatform.net" && encodedPath?.startsWith("/book/") == true) {
                    return BookFilesHandler().respond(encodedPath.removePrefix("/book/"), request.requestHeaders.entries.firstOrNull { it.key.equals("Range", true) }?.value)
                }
                return loader.shouldInterceptRequest(request.url)
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web.addJavascriptInterface(bridge, "BookshelfNative")

        val engineVersion = System.currentTimeMillis() // cache-bust engine assets after updates
        val contentRev = contentRevision(bookId) // derived-cache identity (word/page counts)
        web.loadUrl(
            "https://appassets.androidplatform.net/assets/engine/reader.html?book=$bookId&root=../../book/&rev=$contentRev&v=$engineVersion&chrome=${if (originalReader) "original" else "current"}"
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
            if (range == null) return WebResourceResponse(mime, null, 200, "OK", mapOf("Content-Length" to f.length().toString(), "Accept-Ranges" to "bytes"), FileInputStream(f))
            val match = Regex("bytes=(\\d*)-(\\d*)").matchEntire(range)
            val size = f.length()
            val from = match?.groupValues?.get(1).orEmpty()
            val to = match?.groupValues?.get(2).orEmpty()
            val start = if (from.isEmpty()) maxOf(0L, size - (to.toLongOrNull() ?: 0L)) else from.toLongOrNull() ?: size
            val end = if (from.isEmpty() || to.isEmpty()) size - 1 else minOf(size - 1, to.toLongOrNull() ?: -1)
            if (match == null || start > end || start >= size) return WebResourceResponse(mime, null, 416, "Range Not Satisfiable", mapOf("Content-Range" to "bytes */$size"), java.io.ByteArrayInputStream(ByteArray(0)))
            val input = FileInputStream(f)
            input.channel.position(start)
            val length = end - start + 1
            val bounded = object : java.io.FilterInputStream(input) {
                var remaining = length
                override fun available(): Int = minOf(remaining, input.available().toLong()).toInt()
                override fun skip(n: Long): Long { val skipped = input.skip(minOf(n, remaining)); remaining -= skipped; return skipped }
                override fun read(): Int { if (remaining <= 0) return -1; val b = input.read(); if (b >= 0) remaining--; return b }
                override fun read(b: ByteArray, off: Int, len: Int): Int { if (remaining <= 0) return -1; val n = input.read(b, off, minOf(len.toLong(), remaining).toInt()); if (n > 0) remaining -= n; return n }
            }
            return WebResourceResponse(mime, null, 206, "Partial Content", mapOf("Content-Range" to "bytes $start-$end/$size", "Content-Length" to length.toString(), "Accept-Ranges" to "bytes"), bounded)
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
        fun importAnnotations() { runOnUiThread { openAnnotationFile.launch(arrayOf("application/json", "text/html", "text/plain", "text/markdown", "application/octet-stream")) } }

        @JavascriptInterface
        fun exportAnnotations(filename: String, mime: String, content: String) {
            if(mime !in setOf("application/json","text/html","text/markdown","text/css") || content.toByteArray(Charsets.UTF_8).size > 8*1024*1024) return
            runOnUiThread {
                if(pendingAnnotationExport != null || annotationExportPreparing) return@runOnUiThread
                annotationExportPreparing = true
                annotationScope.launch {
                    var staged: File? = null
                    var launched = false
                    try {
                        withContext(Dispatchers.IO) { staged=File.createTempFile("annotations-", ".pending", cacheDir).apply { writeText(content,Charsets.UTF_8) } }
                        pendingAnnotationExport=staged!!.name
                        val intent=Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                            .putExtra(Intent.EXTRA_TITLE,filename.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"),"_").take(160))
                        createAnnotationFile.launch(intent)
                        launched = true
                    } catch (e: Exception) {
                        pendingAnnotationExport=null
                        if(e is CancellationException)throw e
                        Toast.makeText(this@ReaderActivity,"Could not prepare annotations",Toast.LENGTH_LONG).show()
                    } finally { if(!launched)staged?.delete(); annotationExportPreparing=false }
                }
            }
        }
        @JavascriptInterface
        fun getDefaultMarginPercent(): Double = appSettings.defaultMargin.toDouble()

        @Volatile
        var latestProgressJson: String? = null

        @JavascriptInterface
        fun saveReadingProgress(json: String) {
            latestProgressJson = json
            try {
                val booksDirCanonical = File(filesDir.canonicalFile, "books")
                val bookDirCanonical = File(booksDirCanonical, bookId).canonicalFile
                File(bookDirCanonical, "progress.json").writeText(JSONObject(json).toString())
            } catch (_: Exception) {}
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

        /** full-book search: returns JSON [{chapter, file, title, snippet}] */
        @JavascriptInterface
        fun search(query: String): String {
            val booksDirCanonical = File(filesDir.canonicalFile, "books")
            val dir = File(booksDirCanonical, bookId).canonicalFile
            val arr = JSONArray()
            val q = query.trim()
            if (q.length < 2) return arr.toString()
            dir.walkTopDown().filter { it.extension in setOf("xhtml", "html", "htm") }
                .forEach { f ->
                    try {
                        val text = stripTags(f.readText())
                        val m = Pattern.compile(Pattern.quote(q), Pattern.CASE_INSENSITIVE)
                            .matcher(text)
                        var hits = 0
                        val sb = StringBuilder()
                        while (m.find() && hits < 4) {
                            hits++
                            val start = maxOf(0, m.start() - 40)
                            val end = minOf(text.length, m.end() + 60)
                            sb.append("…").append(text.substring(start, end).trim()).append("…\n")
                            arr.put(JSONObject()
                                .put("file", f.relativeTo(dir).path)
                                .put("snippet", sb.toString().trim())
                                .also { sb.setLength(0) })
                        }
                    } catch (_: Exception) {
                    }
                }
            return arr.toString()
        }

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

    private fun stripTags(s: String): String =
        s.replace(Regex("<[^>]+>"), " ")
            .replace(Regex("&[a-z#0-9]+;"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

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
                if (originalReader) flags = flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                else flags = flags and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
            }
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O && originalReader) {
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
        if (!json.isNullOrBlank()) {
            try {
                val booksDirCanonical = File(filesDir.canonicalFile, "books")
                val bookDirCanonical = File(booksDirCanonical, bookId).canonicalFile
                File(bookDirCanonical, "progress.json").writeText(JSONObject(json).toString())
            } catch (_: Exception) {}
        }
    }

    override fun onPause() {
        super.onPause()
        try { web.evaluateJavascript("window.__onPause && window.__onPause()", null) } catch (_: Exception) {}
        try { web.onPause() } catch (_: Exception) {}
        flushReadingProgress()
        web.evaluateJavascript(
            "window.__readingState ? JSON.stringify(window.__readingState()) : null"
        ) { result ->
            try {
                val decoded = JSONTokener(result ?: "null").nextValue() as? String
                if (decoded != null) {
                    val booksDirCanonical = File(filesDir.canonicalFile, "books")
                    val bookDirCanonical = File(booksDirCanonical, bookId).canonicalFile
                    File(bookDirCanonical, "progress.json").writeText(JSONObject(decoded).toString())
                }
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
        annotationScope.cancel()
        flushReadingProgress()
        closeMediaFullscreen()
        web.destroy()
        super.onDestroy()
    }

}
