package com.bookshelf.reader

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.File

/** Library-owned annotation sheet. It never opens the reader or updates progress/recency. */
class AnnotationActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private lateinit var bookDir: File
    private val settings by lazy { AppSettings(this) }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var pendingExport: String? = null
    private var pendingImport: String? = null
    private var preparing = false
    private var started = false
    private var awaitingPicker = false
    private var completing = false
    private var ready = false
    private var visible = false

    private val save = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        completing = true
        awaitingPicker = false
        val source = pendingExport?.let { File(cacheDir, it) }
        pendingExport = null
        val uri = result.data?.data
        if (source != null && uri != null && result.resultCode == RESULT_OK) scope.launch {
            try {
                withContext(Dispatchers.IO) { contentResolver.openOutputStream(uri, "w")?.use { out -> source.inputStream().use { it.copyTo(out) } } ?: error("No output stream") }
                toast("Annotations exported")
            } catch (_: Exception) { toast("Could not export annotations") }
            finally { source.delete(); finish() }
        } else { source?.delete(); finish() }
    }
    private val open = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        awaitingPicker = false
        if (uri == null) { finish(); return@registerForActivityResult }
        scope.launch {
            var staged: File? = null
            var adopted = false
            try {
                withContext(Dispatchers.IO) {
                    val bytes = contentResolver.openInputStream(uri)?.use { input ->
                        val out = java.io.ByteArrayOutputStream(); val buffer = ByteArray(16384)
                        while (true) { val n = input.read(buffer); if (n < 0) break; require(out.size() + n <= 8 * 1024 * 1024); out.write(buffer, 0, n) }
                        out.toByteArray()
                    } ?: error("No input stream")
                    Charsets.UTF_8.newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(bytes))
                    staged = File.createTempFile("annotations-import-", ".pending", cacheDir).apply { writeBytes(bytes) }
                }
                pendingImport = staged!!.name
                adopted = true
                deliverImport()
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                toast("Could not read annotations (UTF-8 file, maximum 8 MB)"); finish()
            } finally { if (!adopted) staged?.delete() }
        }
    }
    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    private fun savedFile(name: String?): String? = name?.takeIf { it.matches(Regex("annotations-[a-zA-Z0-9-]+\\.pending")) && File(cacheDir, it).isFile }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val id = intent.getStringExtra("book") ?: run { finish(); return }
        val booksDir = File(filesDir.canonicalFile, "books")
        bookDir = File(booksDir, id).canonicalFile
        if (bookDir.parentFile != booksDir || !File(bookDir, "meta.json").isFile) { finish(); return }
        pendingExport = savedFile(savedInstanceState?.getString("export"))
        pendingImport = savedFile(savedInstanceState?.getString("import"))
        started = savedInstanceState?.getBoolean("started") ?: false
        awaitingPicker = savedInstanceState?.getBoolean("picker") ?: false
        val loader = WebViewAssetLoader.Builder().setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true; settings.domStorageEnabled = true
            settings.allowFileAccess = false; settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = true
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                    if (!LocalOnlyWeb.isLocal(request.url.scheme, request.url.host)) return LocalOnlyWeb.blocked()
                    val path = request.url.encodedPath
                    if (request.url.host == "appassets.androidplatform.net" && path?.startsWith("/book/") == true) {
                        val f = BookResourcePaths.resolve(bookDir, booksDir, path.removePrefix("/book/"))
                        if (f == null || !f.isFile) return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
                        return WebResourceResponse("text/plain", "utf-8", f.inputStream())
                    }
                    return loader.shouldInterceptRequest(request.url)
                        ?: WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(ByteArray(0)))
                }
            }
            addJavascriptInterface(Bridge(), "BookshelfNative")
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        setContentView(web)
        web.requestFocus()
        web.loadUrl("https://appassets.androidplatform.net/assets/engine/annotation-library.html?book=${android.net.Uri.encode(id)}&root=../../book/")
    }
    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("export", pendingExport); outState.putString("import", pendingImport); outState.putBoolean("started", started); outState.putBoolean("picker", awaitingPicker)
        super.onSaveInstanceState(outState)
    }
    private fun deliverImport() {
        if (!ready) return
        val name = pendingImport ?: return
        scope.launch {
            try {
                val text = withContext(Dispatchers.IO) { File(cacheDir, name).readText(Charsets.UTF_8) }
                web.evaluateJavascript("AnnotationLibrary.receiveImport(${JSONObject.quote(text)})", null)
            } catch (_: Exception) { toast("Could not read annotations"); finish() }
        }
    }
    inner class Bridge {
        @JavascriptInterface fun ready() { runOnUiThread {
            ready = true
            web.evaluateJavascript("AnnotationLibrary.setVisible($visible)", null)
            if (completing) return@runOnUiThread
            if (pendingImport != null) deliverImport()
            else if (!started || (intent.getStringExtra("action") != "import" && !awaitingPicker)) {
                started = true
                if (intent.getStringExtra("action") == "import") { awaitingPicker = true; open.launch(arrayOf("application/json", "text/html", "text/plain", "text/markdown", "text/x-markdown", "application/octet-stream")) }
                else web.evaluateJavascript("AnnotationLibrary.exportMenu()", null)
            }
        } }
        @JavascriptInterface fun getAnnotationPalette(): String = settings.annotationPalette
        @JavascriptInterface fun takeRemovedBooks(): String = RemovedBooks(this@AnnotationActivity).takeJson()
        @JavascriptInterface fun setAnnotationPalette(json: String): Boolean = try { settings.appendImportedColours(json); true } catch (_: Exception) { false }
        @JavascriptInterface fun close() { runOnUiThread { finish() } }
        @JavascriptInterface fun notify(message: String) { runOnUiThread { toast(message) } }
        @JavascriptInterface fun exportAnnotations(filename: String, mime: String, content: String) { runOnUiThread {
            if (mime !in setOf("application/json", "text/html", "text/markdown", "text/css") || content.toByteArray(Charsets.UTF_8).size > 8 * 1024 * 1024 || preparing || pendingExport != null) return@runOnUiThread
            preparing = true
            scope.launch {
                var staged: File? = null; var launched = false
                try {
                    withContext(Dispatchers.IO) { staged = File.createTempFile("annotations-", ".pending", cacheDir).apply { writeText(content, Charsets.UTF_8) } }
                    pendingExport = staged!!.name
                    awaitingPicker = true
                    save.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                        .putExtra(Intent.EXTRA_TITLE, filename.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").take(160)))
                    launched = true
                } catch (e: Exception) { pendingExport = null; if (e is CancellationException) throw e; toast("Could not prepare annotations"); finish() }
                finally { if (!launched) staged?.delete(); preparing = false }
            }
        } }
    }
    override fun onBackPressed() { if (ready) web.evaluateJavascript("AnnotationLibrary.close()", null) else finish() }
    override fun onResume() { super.onResume(); visible = true; if (::web.isInitialized) { web.onResume(); if (ready) web.evaluateJavascript("AnnotationLibrary.setVisible(true)", null) } }
    override fun onPause() { visible = false; if (::web.isInitialized) { if (ready) web.evaluateJavascript("AnnotationLibrary.setVisible(false)", null); web.onPause() }; super.onPause() }
    override fun onDestroy() { scope.cancel(); if (isFinishing) pendingImport?.let { File(cacheDir, it).delete() }; if (::web.isInitialized) web.destroy(); super.onDestroy() }
}
