package com.bookshelf.reader

import ai.moonshine.voice.AssetDownloader
import ai.moonshine.voice.JNI
import ai.moonshine.voice.MicTranscriber
import ai.moonshine.voice.ModelCache
import ai.moonshine.voice.ModelSpec
import ai.moonshine.voice.Transcriber
import ai.moonshine.voice.TranscriberOption
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.Future

/**
 * Dictation for the note editor, run on the phone: Moonshine Voice (MIT) with its
 * Medium streaming English model. The model is downloaded once, when the reader
 * asks for it, into storage that isn't backed up; after that no audio or text
 * leaves the phone.
 *
 * Everything it reports arrives on the main thread through [emit]:
 * "text" (the line being spoken, revised as the model hears more), "line" (a
 * finished line), and "loading", "listening" and "idle" for its state.
 */
class Dictation(context: Context, private val emit: (type: String, text: String) -> Unit) {
    companion object {
        /** The library needs Android 8, and the app carries its 64-bit ARM build only. */
        val isSupported: Boolean
            get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && "arm64-v8a" in Build.SUPPORTED_ABIS
        private const val ARCH = JNI.MOONSHINE_MODEL_ARCH_MEDIUM_STREAMING
        /** How long a stop waits for the model to finish the line it was hearing. */
        private const val FINISH_LINE_MS = 2000L
    }

    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val spec by lazy { ModelSpec.stt("en", ARCH, false) }
    private val modelDir: File by lazy { ModelCache.directoryFor(app, spec, null) }
    @Volatile private var mic: MicTranscriber? = null

    /** Main thread only. */
    private var wanted = false
    private var listening = false
    private var hearing = false
    private var finishing: Runnable? = null

    /** The model's files and their sizes in bytes, from the list the library carries (no network). */
    private fun manifest(): List<Pair<String, Long>> {
        val json = JSONObject(Transcriber.getSttDependencies("en", listOf(TranscriberOption("model_arch", ARCH.toString()))))
        val files = mutableListOf<Pair<String, Long>>()
        val groups = json.getJSONArray("groups")
        for (g in 0 until groups.length()) {
            val list = groups.getJSONObject(g).getJSONArray("files")
            for (i in 0 until list.length()) list.getJSONObject(i).let { files += it.getString("name") to it.optLong("size", -1) }
        }
        return files
    }

    fun isModelPresent(): Boolean = try { AssetDownloader().isModelPresent(modelDir, spec) } catch (_: Exception) { false }

    /** Bytes still to download, or -1 when the library doesn't say. */
    fun bytesToDownload(): Long = try {
        val missing = manifest().filter { !File(modelDir, it.first).exists() }
        if (missing.any { it.second < 0 }) -1 else missing.sumOf { it.second }
    } catch (_: Exception) { -1 }

    /**
     * Downloads the model files still missing. [progress] gets bytes done and bytes
     * in all; [done] gets null, or what went wrong. Cancel the returned Future to stop:
     * files already fetched are kept, and the next download goes on from there.
     */
    fun download(progress: (Long, Long) -> Unit, done: (Throwable?) -> Unit): Future<*> {
        val total = bytesToDownload()
        return worker.submit {
            var finished = 0L
            var index = -1
            var fileBytes = 0L
            val error = try {
                AssetDownloader().ensureModelPresent(modelDir, spec) { _, fileIndex, _, bytes, fileTotal ->
                    if (fileIndex != index) { if (index >= 0) finished += fileBytes; index = fileIndex }
                    fileBytes = fileTotal
                    val now = finished + bytes
                    main.post { progress(now, total) }
                }
                null
            } catch (e: Throwable) { e }
            main.post { done(error) }
        }
    }

    /**
     * Listens and transcribes until [stop]. [context] is text from the book (the passage
     * being noted and the chapter around it): the model favours its rare words, so names
     * from the book come out spelled the book's way. The model loads on the first start.
     */
    fun start(context: String) {
        if (wanted) return
        if (finishing != null) finish()   // the last line's wait ends here
        wanted = true
        if (mic?.isLoaded != true) emit("loading", "")
        worker.execute {
            val error = try {
                // Each transcriber speaks only while it's the current one: a closed one may still report late.
                val m = mic ?: MicTranscriber(app).language("en").modelArch(ARCH).callbacksOnMainThread(true).also { t ->
                    t.onText { text -> if (mic === t && listening) { hearing = text.isNotBlank(); emit("text", text) } }
                        .onLine { line -> if (mic === t && (listening || finishing != null)) heard(line.text ?: "") }
                        .onError { e -> if (mic === t) failed(e) }
                    mic = t
                }
                if (!m.isLoaded) m.load()
                try { m.setContext(context) } catch (e: Exception) { android.util.Log.w("Dictation", "Context not set", e) }
                null
            } catch (e: Throwable) { e }
            main.post {
                when {
                    error != null -> { val stopped = !wanted; failed(error); if (stopped) emit("idle", "") }
                    !wanted -> emit("idle", "")
                    else -> try {
                        mic?.start(); listening = true; hearing = false; emit("listening", "")
                    } catch (e: Exception) { failed(e) }
                }
            }
        }
    }

    private fun heard(text: String) {
        hearing = false
        if (text.isNotBlank()) emit("line", text.trim())
        if (finishing != null) finish()
    }

    /** Stops listening. A line still being spoken is finished first, briefly; then the microphone is let go. */
    fun stop() {
        if (!wanted) return
        wanted = false
        if (!listening) return            // still loading: start() reports idle when it's done
        listening = false
        try { mic?.stop() } catch (_: Exception) {}
        if (!hearing) { finish(); return }
        finishing = Runnable { finish() }.also { main.postDelayed(it, FINISH_LINE_MS) }
    }

    private fun finish() {
        finishing?.let { main.removeCallbacks(it) }
        finishing = null
        release()
        emit("idle", "")
    }

    /**
     * The library's stop() keeps the microphone open for a quick restart, so Android would
     * go on showing it in use. Closing the transcriber lets the microphone and the model's
     * memory go; the next start loads the model again, in under a second.
     */
    private fun release() {
        val m = mic ?: return
        mic = null
        Thread({ try { m.close() } catch (_: Exception) {} }, "dictation-release").start()
    }

    private fun failed(e: Throwable) {
        android.util.Log.e("Dictation", "Dictation failed", e)
        val was = wanted || listening || finishing != null
        wanted = false; listening = false; hearing = false
        finishing?.let { main.removeCallbacks(it) }; finishing = null
        release()
        if (was) emit("error", e.message ?: e.javaClass.simpleName)
    }

    /** With the reader: frees the model and the microphone. */
    fun close() {
        wanted = false; listening = false
        finishing?.let { main.removeCallbacks(it) }; finishing = null
        worker.shutdownNow()
        try { mic?.close() } catch (_: Exception) {}
        mic = null
    }
}
