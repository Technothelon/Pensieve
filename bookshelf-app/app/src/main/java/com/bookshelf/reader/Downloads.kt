package com.bookshelf.reader

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.Future

/**
 * What the app downloads instead of carrying in the APK: the offline dictionary and the voice
 * model. Each is fetched when asked for (Settings → Downloads, the offer on first launch, or
 * the note editor's microphone), checked against its SHA-256 sums, and kept in storage that
 * isn't backed up.
 *
 * Downloads run one at a time in the app's process, so they go on while any of its screens is
 * open. If one stops (the connection drops, Android closes the app), what arrived is kept and
 * the next try goes on from there. A download asked for and not finished is tried again when
 * the Library comes back to the front with a connection ([resumeWanted]), until it's done or
 * stopped.
 *
 * Everything but [isReady], [dir] and [readyFile] runs on the main thread, and watchers are
 * told of every change there.
 */
class Downloads private constructor(context: Context) {
    /** One file of an [Item]. */
    class Part(val name: String, val url: String, val bytes: Long, val sha256: String)

    /** Something to download: its files, kept together in [folder]. */
    class Item(val id: String, val title: String, val about: String, val folder: String, val parts: List<Part>) {
        val bytes: Long get() = parts.sumOf { it.bytes }
    }

    sealed class State {
        object Missing : State()
        object Ready : State()
        /** Asked for, behind another download. */
        object Waiting : State()
        class Running(val done: Long, val total: Long) : State()
        class Failed(val reason: String) : State()
    }

    companion object {
        private const val TAG = "Downloads"
        /** How often progress is shown: every megabyte. */
        private const val STEP = 1_000_000L

        /**
         * The offline dictionary (tools/build-dictionary.py), from a release of this app's own
         * repository. app/build.gradle.kts fetches the same file for the unit tests.
         */
        val DICTIONARY = Item("dictionary", "Offline dictionary",
            "Definitions from Wiktionary, for looking up a word when there’s no internet. Dictation also uses it to tell names from English words.",
            "dictionary", listOf(
                Part("en-wiktionary.dict",
                    "https://github.com/Technothelon/Pensieve/releases/download/dictionary-2026-10-01/en-wiktionary.dict",
                    45_833_766, "327832bd1aa059b90d5abaa193db3e2c1d6247971e71f6090df4affdbb5bb8d9"),
            ))

        /** sherpa-onnx's int8 export of Parakeet, at one revision of its Hugging Face copy. */
        private const val PARAKEET = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/resolve/84b478d541cdbf0c296a7ab5f1e20a6f8f998114/"
        val VOICE = Item("voice", "Voice model",
            "Parakeet, the speech model that dictates notes on this phone. Nothing you say leaves the phone.",
            "parakeet-tdt-0.6b-v2-int8", listOf(
                Part("encoder.int8.onnx", PARAKEET + "encoder.int8.onnx", 652_282_309, "92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b"),
                Part("decoder.int8.onnx", PARAKEET + "decoder.int8.onnx", 7_257_753, "4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41"),
                Part("joiner.int8.onnx", PARAKEET + "joiner.int8.onnx", 1_739_080, "77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428"),
                Part("tokens.txt", PARAKEET + "tokens.txt", 9_384, "ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d"),
            ))

        /** What this phone can use: dictation needs a 64-bit ARM phone. */
        val all: List<Item> get() = if (Dictation.isSupported) listOf(DICTIONARY, VOICE) else listOf(DICTIONARY)

        @Volatile private var instance: Downloads? = null
        fun of(context: Context): Downloads =
            instance ?: synchronized(this) { instance ?: Downloads(context.applicationContext).also { instance = it } }

        fun megabytes(bytes: Long) = "${(bytes + 500_000) / 1_000_000} MB"

        /**
         * Fetches [url] into [target] by way of "[target].part", going on from a part already
         * fetched, and keeps it only if it's [bytes] long with [sha256]; a part that fails the
         * check is thrown away. [progress] gets the bytes that have arrived. Interrupting the
         * thread stops it with an InterruptedException, keeping the part.
         */
        fun fetch(url: String, target: File, bytes: Long, sha256: String, progress: (Long) -> Unit) {
            target.parentFile?.mkdirs()
            val partial = File(target.path + ".part")
            var have = partial.length()
            if (have > bytes) { partial.delete(); have = 0 }
            if (have < bytes) {
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 30_000
                c.readTimeout = 30_000
                if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
                try {
                    when (c.responseCode) {
                        200 -> have = 0   // the whole file, from the start
                        206 -> if (c.getHeaderField("Content-Range")?.startsWith("bytes $have-") != true) {
                            partial.delete()
                            throw IOException("${target.name} came back from the wrong place")
                        }
                        else -> throw IOException("HTTP ${c.responseCode} for ${target.name}")
                    }
                    progress(have)
                    c.inputStream.use { input ->
                        FileOutputStream(partial, have > 0).use { out ->
                            val buf = ByteArray(1 shl 16)
                            while (true) {
                                if (Thread.interrupted()) throw InterruptedException()
                                val n = input.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n)
                                have += n
                                progress(have)
                            }
                        }
                    }
                } finally { c.disconnect() }
            }
            if (partial.length() != bytes || sha256(partial) != sha256) {
                partial.delete()
                throw IOException("${target.name} didn't arrive whole")
            }
            if (!partial.renameTo(target)) throw IOException("Couldn't keep ${target.name}")
        }

        fun sha256(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buf = ByteArray(1 shl 16)
                while (true) { val n = input.read(buf); if (n < 0) break; digest.update(buf, 0, n) }
            }
            return digest.digest().joinToString("") { "%02x".format(it) }
        }

        /** Why a download stopped, said for the owner. */
        private fun reason(e: Throwable): String = when (e) {
            is UnknownHostException, is ConnectException -> "no connection"
            is SocketTimeoutException -> "the connection dropped"
            is IOException -> e.message.orEmpty().let { m ->
                when {
                    m.startsWith("HTTP ") -> "the download site didn’t send it"
                    "arrive whole" in m || "wrong place" in m -> "it didn’t arrive whole"
                    "Couldn't keep" in m -> "the phone couldn’t store it"
                    else -> "the connection dropped"
                }
            }
            else -> "something went wrong"
        }
    }

    /** A download asked for: waiting for the worker, then running. */
    private class Task {
        var future: Future<*>? = null
        var started = false
        var done = 0L
    }

    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    /** One download at a time, for as long as the app's process lives. */
    private val worker = Executors.newSingleThreadExecutor()
    private val prefs = app.getSharedPreferences("downloads", Context.MODE_PRIVATE)
    private val tasks = HashMap<String, Task>()
    /** Why each download that stopped in this process stopped. */
    private val failures = HashMap<String, String>()
    private val watchers = LinkedHashSet<() -> Unit>()

    fun dir(item: Item) = File(app.noBackupFilesDir, item.folder)

    /** Whether all of [item]'s files are here. Any thread. */
    fun isReady(item: Item) = item.parts.all { File(dir(item), it.name).length() == it.bytes }

    /** The file of a one-file [item], once it's downloaded. Any thread. */
    fun readyFile(item: Item): File? = if (isReady(item)) File(dir(item), item.parts.first().name) else null

    /** Bytes still to download. */
    fun bytesLeft(item: Item) = item.parts.filter { File(dir(item), it.name).length() != it.bytes }.sumOf { it.bytes }

    /** Bytes already here, counting what arrived of a download that stopped. */
    fun bytesArrived(item: Item) = item.parts.sumOf { part ->
        File(dir(item), part.name).length().takeIf { it == part.bytes } ?: File(dir(item), part.name + ".part").length().coerceAtMost(part.bytes)
    }

    fun isActive(item: Item) = item.id in tasks

    fun state(item: Item): State {
        val task = tasks[item.id]
        return when {
            task != null -> if (task.started) State.Running(task.done, item.bytes) else State.Waiting
            isReady(item) -> State.Ready
            else -> failures[item.id]?.let { State.Failed(it) } ?: State.Missing
        }
    }

    /** Told on the main thread whenever a download starts, moves on, finishes, stops or is removed. */
    fun watch(watcher: () -> Unit) { watchers += watcher }
    fun unwatch(watcher: () -> Unit) { watchers -= watcher }
    private fun changed() { for (w in watchers.toList()) w() }

    fun start(item: Item) {
        if (item.id in tasks || isReady(item)) return
        failures.remove(item.id)
        want(item, true)
        val task = Task()
        tasks[item.id] = task
        task.future = worker.submit { run(item, task) }
        changed()
    }

    fun startAll() { for (item in all) start(item) }

    /** Stops [item]'s download. What arrived is kept for the next try. */
    fun cancel(item: Item) {
        want(item, false)
        val task = tasks.remove(item.id) ?: return
        task.future?.cancel(true)
        changed()
    }

    /** Deletes [item]'s files, and stops its download first. */
    fun remove(item: Item) {
        val running = tasks[item.id]
        cancel(item)
        failures.remove(item.id)
        // A download that was running may still be closing its part, so the worker deletes it once it has.
        if (running != null) worker.submit { dir(item).deleteRecursively(); main.post { changed() } }
        else { dir(item).deleteRecursively(); changed() }
    }

    /** Goes on with downloads asked for and not finished, if there's a connection and they haven't failed since the app started. */
    fun resumeWanted() {
        if (!isOnline()) return
        for (item in all) if (wanted(item) && item.id !in failures) start(item)
    }

    /** A network that reaches the internet (not just a Wi-Fi with no connection). */
    fun isOnline(): Boolean = try {
        val cm = app.getSystemService(ConnectivityManager::class.java)
        val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
        caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } catch (_: SecurityException) { true }

    /** Mobile data, or another connection that may cost by the megabyte. */
    fun isMetered(): Boolean = try {
        app.getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered ?: false
    } catch (_: SecurityException) { false }

    private fun wanted(item: Item) = item.id in (prefs.getStringSet("wanted", null) ?: emptySet())
    private fun want(item: Item, yes: Boolean) {
        val now = (prefs.getStringSet("wanted", null) ?: emptySet()).toMutableSet()
        if (if (yes) now.add(item.id) else now.remove(item.id)) prefs.edit().putStringSet("wanted", now).apply()
    }

    /** On the worker: fetches [item]'s files still missing, telling the main thread how far it has got. */
    private fun run(item: Item, task: Task) {
        val dir = dir(item)
        var before = item.parts.filter { File(dir, it.name).length() == it.bytes }.sumOf { it.bytes }
        var shown = -STEP
        val report = { now: Long ->
            if (now - shown >= STEP || now == item.bytes) {
                shown = now
                main.post { if (tasks[item.id] === task) { task.started = true; task.done = now; changed() } }
            }
        }
        val error = try {
            for (part in item.parts) {
                val target = File(dir, part.name)
                if (target.length() == part.bytes) continue
                val start = before
                fetch(part.url, target, part.bytes, part.sha256) { report(start + it) }
                before = start + part.bytes
            }
            null
        } catch (e: Throwable) { e }
        main.post {
            if (tasks[item.id] !== task) return@post   // stopped meanwhile
            tasks.remove(item.id)
            if (error == null) want(item, false)
            else if (error !is InterruptedException) {
                Log.e(TAG, "${item.title} didn't download", error)
                failures[item.id] = reason(error)
            }
            changed()
        }
    }
}
