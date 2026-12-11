package com.bookshelf.reader

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.OnlinePunctuation
import com.k2fsa.sherpa.onnx.OnlinePunctuationConfig
import com.k2fsa.sherpa.onnx.OnlinePunctuationModelConfig
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.Semaphore

/**
 * Dictation for the note editor, run on the phone.
 *
 * Parakeet TDT 0.6B v2 (NVIDIA, CC BY 4.0), in sherpa-onnx (Apache 2.0), hears the recording
 * with the book's names favoured, a piece of 35 to 55 seconds at a time, cut where it's
 * quietest, so its memory stays the same however long the note. Each piece's text is shown
 * as it's heard, so the words come about a minute at a time. When you stop, it hears the
 * rest, and a small punctuation model (Apache 2.0, in the APK) punctuates the pieces as one
 * text, so pauses play no part. That text replaces the pieces shown. Names Parakeet heard
 * nearly right ("Gripook") are put right first (NameFixer), with [isWord] saying which words
 * are English.
 *
 * Parakeet is downloaded once, when the reader asks for it, into storage that isn't backed
 * up; after that no audio or text leaves the phone. The audio is kept in memory only, until
 * Parakeet has heard it.
 *
 * Everything it reports arrives on the main thread through [emit]: "listening", "line" (a
 * piece's text), "finishing" (Parakeet is hearing the last of it), "final" (the whole
 * dictation again, punctuated), "idle", and "error".
 */
class Dictation(
    context: Context,
    private val isWord: (String) -> Boolean,
    private val emit: (type: String, text: String) -> Unit,
) {
    companion object {
        /** The app carries sherpa-onnx's 64-bit ARM build only. */
        val isSupported: Boolean
            get() = "arm64-v8a" in Build.SUPPORTED_ABIS
        private const val TAG = "Dictation"
        private const val RATE = 16000
        /** The most audio waiting for Parakeet: 20 minutes, 38 MB. Past that, the end isn't heard. */
        private const val MAX_SAMPLES = RATE * 60 * 20
        /**
         * The pieces Parakeet hears. Shorter pieces are heard sooner but differ more from the
         * whole heard at once: on a 2.4-minute test recording, 35–55 s pieces differed in 8
         * words, all in its faintest stretches, and 12–25 s pieces in 18. The whole at once
         * needs 0.8 GB plus 11 MB a second; a piece takes about 0.5 GB more while it's heard.
         */
        private const val PIECE_MIN = RATE * 35
        private const val PIECE_MAX = RATE * 55
        /** The quiet stretch looked for, to cut a piece between words: 200 ms, every 20 ms. */
        private const val QUIET = RATE / 5
        private const val QUIET_STEP = RATE / 50
        /** Too short to be worth hearing (a tap on and off). */
        private const val MIN_SAMPLES = RATE

        /** sherpa-onnx's int8 export of Parakeet, at one revision of its Hugging Face copy. */
        private const val PARAKEET_URL = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/resolve/84b478d541cdbf0c296a7ab5f1e20a6f8f998114/"
        private class Part(val name: String, val bytes: Long, val sha256: String)
        private val PARAKEET = listOf(
            Part("encoder.int8.onnx", 652_282_309, "92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b"),
            Part("decoder.int8.onnx", 7_257_753, "4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41"),
            Part("joiner.int8.onnx", 1_739_080, "77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428"),
            Part("tokens.txt", 9_384, "ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d"),
        )
        /**
         * Parakeet's threads. This phone (MediaTek, 2 fast cores and 6 slow) heard 50 s in about
         * 19 s with 2 threads, 22 s with 1, 18–25 s with 3, 28–31 s with 4 and 58–88 s with 6 or 8:
         * threads past the fast cores land on slow ones and hold the rest back.
         */
        private const val THREADS = 2
        /** How strongly the book's names are favoured (sherpa-onnx's default). */
        private const val NAME_BOOST = 1.5f
        private val NOT_WORD = Regex("[^\\p{L}\\p{N}\\s'_-]")
        private val SPACES = Regex("\\s+")
        private val MARKS_AFTER = Regex("[^\\p{L}\\p{N}'_]*$")
        /** The punctuation model reads this many words at a time, with this many more on either side. */
        private const val PUNCT_CORE = 60
        private const val PUNCT_SIDE = 30
        /** Common words Parakeet capitalizes mid-piece only where a sentence starts. */
        private val SENTENCE_OPENERS = setOf("the", "a", "an", "and", "but", "so", "or", "if", "when", "why", "how",
            "what", "who", "which", "that", "this", "then", "there", "it", "he", "she", "we", "they", "you", "my",
            "his", "her", "their", "our")
    }

    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    /** Downloads Parakeet. */
    private val worker = Executors.newSingleThreadExecutor()
    /** One Parakeet in memory at a time: a dictation started while the last one's is still busy waits. */
    private val parakeetTurn = Semaphore(1)
    private val parakeetDir: File by lazy { File(app.noBackupFilesDir, "parakeet-tdt-0.6b-v2-int8") }

    /**
     * The audio of one dictation, 16-bit, grown as it comes and let go once Parakeet has heard
     * it. Places in it count samples from the start of the dictation. The microphone thread
     * adds to it while the Parakeet thread reads it.
     */
    private class Pcm {
        private val lock = Any()
        private var data = ShortArray(RATE * 60)
        /** Where data[0] is: the audio before it has been heard and let go. */
        private var base = 0
        /** Where the audio ends: all the audio so far. */
        @Volatile var size = 0
            private set

        fun add(buf: ShortArray, n: Int) = synchronized(lock) {
            val held = size - base
            val room = minOf(n, MAX_SAMPLES - held)
            if (room <= 0) return
            if (held + room > data.size) data = data.copyOf(minOf(maxOf(data.size * 2, held + room), MAX_SAMPLES))
            System.arraycopy(buf, 0, data, held, room)
            size += room
        }

        fun floats(from: Int, to: Int): FloatArray = synchronized(lock) { FloatArray(to - from) { data[from - base + it] / 32768f } }

        /** The middle of the quietest 200 ms between [from] and [to]. */
        fun quietest(from: Int, to: Int): Int = synchronized(lock) {
            val start = from - base
            val end = to - base
            var energy = 0L
            for (i in start until start + QUIET) energy += data[i] * data[i]
            var least = energy
            var at = start
            var i = start
            while (i + QUIET_STEP + QUIET <= end) {
                for (k in i until i + QUIET_STEP) energy += data[k + QUIET] * data[k + QUIET] - data[k] * data[k]
                i += QUIET_STEP
                if (energy < least) { least = energy; at = i }
            }
            base + at + QUIET / 2
        }

        /** Lets go of the audio before [to]. */
        fun forget(to: Int) = synchronized(lock) {
            val drop = to - base
            if (drop <= 0) return
            System.arraycopy(data, drop, data, 0, size - to)
            base = to
        }

        fun clear() = synchronized(lock) { data = ShortArray(0); base = size }
    }

    /** One dictation, from start until its final text is in, or it's dropped. */
    private inner class Session(allNames: List<String>) {
        /** The book's names, for Parakeet to favour and to give the book's capitals. */
        val names = allNames.filter { ' ' !in it }
        /** Puts right names heard nearly right, the two-word ones ("Diagon Alley") included. */
        val fixer = NameFixer(allNames, isWord)
        /** False once stop or cancel is asked: the microphone closes at its next read. */
        @Volatile var wanted = true
        /** Cancelled, or failed: nothing more goes to the note. */
        @Volatile var dropped = false
        val pcm = Pcm()
        /** The microphone is closed: [pcm] has all the audio there will be. */
        @Volatile var micClosed = false
        /** Main thread: the microphone thread has ended. */
        var micDone = false
        /** Main thread: Parakeet is hearing this dictation, and its text isn't in yet. */
        var hearing = false
        /** Main thread: the punctuated text, once it's in (null if there's none). */
        var finalText: String? = null
    }

    /** Main thread only. */
    private var session: Session? = null
    /** A start asked for while the last dictation was still finishing. */
    private var pending: Session? = null

    /* ---------- Parakeet's files ---------- */

    private fun isParakeetPresent() = PARAKEET.all { File(parakeetDir, it.name).length() == it.bytes }

    fun isModelPresent(): Boolean = isParakeetPresent()

    /** Bytes still to download. */
    fun bytesToDownload(): Long = PARAKEET.filter { File(parakeetDir, it.name).length() != it.bytes }.sumOf { it.bytes }

    /**
     * Downloads Parakeet's files still missing. [progress] gets bytes done and bytes in all;
     * [done] gets null, or what went wrong. Cancel the returned Future to stop: files and
     * parts already fetched are kept, and the next download goes on from there.
     */
    fun download(progress: (Long, Long) -> Unit, done: (Throwable?) -> Unit): Future<*> {
        val total = bytesToDownload()
        return worker.submit {
            var finished = 0L
            var shown = -1L
            val report = { now: Long ->
                if (now - shown >= 1_000_000 || now == total) { shown = now; main.post { progress(now, total) } }
            }
            val error = try {
                for (part in PARAKEET) {
                    if (File(parakeetDir, part.name).length() == part.bytes) continue
                    val before = finished
                    fetch(part) { bytes -> report(before + bytes) }
                    finished = before + part.bytes
                }
                null
            } catch (e: Throwable) { e }
            main.post { done(error) }
        }
    }

    /** Fetches one of Parakeet's files, going on from a part already fetched, and checks it whole. */
    private fun fetch(part: Part, progress: (Long) -> Unit) {
        parakeetDir.mkdirs()
        val partial = File(parakeetDir, part.name + ".part")
        var have = partial.length()
        if (have > part.bytes) { partial.delete(); have = 0 }
        if (have < part.bytes) {
            val c = URL(PARAKEET_URL + part.name).openConnection() as HttpURLConnection
            c.connectTimeout = 30_000
            c.readTimeout = 30_000
            if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
            try {
                val code = c.responseCode
                if (code == 200) have = 0   // the whole file, from the start
                else if (code != 206) throw IOException("HTTP $code for ${part.name}")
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
        if (partial.length() != part.bytes || sha256(partial) != part.sha256) {
            partial.delete()
            throw IOException("${part.name} didn't arrive whole")
        }
        if (!partial.renameTo(File(parakeetDir, part.name))) throw IOException("Couldn't keep ${part.name}")
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(1 shl 16)
            while (true) { val n = input.read(buf); if (n < 0) break; digest.update(buf, 0, n) }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    /**
     * sherpa-onnx spells each name in the model's word pieces with this list, which Parakeet's
     * download doesn't carry. SentencePiece ranks a BPE model's pieces by the order they were
     * merged in, which is the order of tokens.txt, so each piece's score is minus its number.
     */
    private fun parakeetVocab(): File {
        val vocab = File(parakeetDir, "bpe.vocab")
        if (vocab.exists()) return vocab
        val lines = File(parakeetDir, "tokens.txt").readLines().mapNotNull { line ->
            val cut = line.lastIndexOf(' ')
            val id = line.substring(cut + 1).toIntOrNull()
            val piece = if (cut > 0) line.substring(0, cut) else return@mapNotNull null
            when {
                id == null || piece == "<blk>" -> null
                piece == "<unk>" -> "$piece\t0"
                else -> "$piece\t${-id}"
            }
        }
        val partial = File(parakeetDir, "bpe.vocab.part")
        partial.writeText(lines.joinToString("\n", postfix = "\n"))
        partial.renameTo(vocab)
        return vocab
    }

    /* ---------- listening ---------- */

    /**
     * Listens until [stop]. [names] are the book's names, for Parakeet to favour, and the names
     * it writes side by side ("Diagon Alley"), for putting right a word heard for the two.
     */
    fun start(names: List<String>) {
        val last = session
        if (last != null) {
            // Still listening: nothing to do. Still finishing: this starts once that's done.
            if (!last.wanted) pending = Session(names)
            return
        }
        begin(Session(names))
    }

    /**
     * Opens the microphone (16 kHz, mono, 16-bit) on one thread, which keeps the audio, and
     * has Parakeet hear it on another. Listening starts at once; Parakeet loads meanwhile.
     */
    @SuppressLint("MissingPermission")   // ReaderActivity has the microphone before it starts dictation
    private fun begin(s: Session) {
        session = s
        val rec = try {
            val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
            AudioRecord(MediaRecorder.AudioSource.MIC, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE * 2)).also {
                if (it.state != AudioRecord.STATE_INITIALIZED) { it.release(); throw IOException("The microphone didn't open") }
                it.startRecording()
            }
        } catch (e: Exception) { return failed(s, e) }
        Thread({
            val buf = ShortArray(256)
            try {
                while (s.wanted) {
                    val n = rec.read(buf, 0, buf.size)
                    if (n < 0) throw IOException("The microphone stopped ($n)")
                    if (n > 0) s.pcm.add(buf, n)
                }
            } catch (e: Throwable) {
                main.post { failed(s, e) }
            } finally {
                try { rec.stop() } catch (_: Exception) {}
                rec.release()
                s.micClosed = true
                main.post { micEnded(s) }
            }
        }, "dictation-mic").start()
        s.hearing = true
        Thread({ hearInPieces(s) }, "dictation-parakeet").start()
        emit("listening", "")
    }

    /** Stops listening. Parakeet hears the rest, then the punctuated text replaces the pieces. */
    fun stop() {
        val s = session ?: return
        if (!s.wanted) return
        s.wanted = false
        if (s.hearing && !s.dropped) emit("finishing", "")
    }

    /** Stops at once, keeping what the note shows: no more text from Parakeet. */
    fun cancel() {
        pending = null
        val s = session ?: return
        s.dropped = true
        s.wanted = false
    }

    /** The microphone is closed. Once it is, a cancelled dictation is over. */
    private fun micEnded(s: Session) {
        if (session !== s) return
        s.micDone = true
        if (s.dropped) return done(s)   // Parakeet's thread lets go of its own accord
        settle(s)
    }

    /** Parakeet's text is in: null if there's none (too short, or dropped). */
    private fun heardAll(s: Session, text: String?) {
        if (session !== s) return
        s.hearing = false
        s.finalText = text
        settle(s)
    }

    /** Once the microphone is closed and Parakeet has finished, its text replaces the pieces. */
    private fun settle(s: Session) {
        if (!s.micDone || s.hearing) return
        val text = s.finalText
        if (!s.dropped && !text.isNullOrBlank()) emit("final", text)
        done(s)
    }

    /**
     * Parakeet's thread: while the microphone is on, it hears each piece of 35 to 55 seconds as
     * soon as it's there, cut at the quietest moment so no word is split, shows its text, and
     * lets its audio go. When the microphone closes it hears the rest, then punctuates the
     * pieces as one text.
     */
    private fun hearInPieces(s: Session) {
        try {
            parakeetTurn.acquire()
            val text = try {
                if (s.dropped) null else {
                    val started = SystemClock.elapsedRealtime()
                    val recognizer = parakeet()
                    val loaded = SystemClock.elapsedRealtime()
                    try {
                        val pieces = mutableListOf<String>()
                        var heard = 0
                        var whileListening = 0L
                        var rest = 0L
                        var restAudio = 0
                        while (!s.dropped) {
                            val closed = s.micClosed
                            val size = s.pcm.size
                            if (closed) {
                                val t = SystemClock.elapsedRealtime()
                                if (size > heard) pieces += hear(recognizer, s, heard, size)
                                rest = SystemClock.elapsedRealtime() - t
                                restAudio = size - heard
                                break
                            }
                            if (size - heard < PIECE_MAX) { Thread.sleep(250); continue }
                            val cut = s.pcm.quietest(heard + PIECE_MIN, heard + PIECE_MAX)
                            val t = SystemClock.elapsedRealtime()
                            val piece = hear(recognizer, s, heard, cut)
                            whileListening += SystemClock.elapsedRealtime() - t
                            s.pcm.forget(cut)
                            heard = cut
                            pieces += piece
                            if (piece.isNotBlank()) main.post { if (session === s && !s.dropped) emit("line", piece) }
                        }
                        val total = s.pcm.size
                        if (s.dropped || total < MIN_SAMPLES) null else {
                            val t = SystemClock.elapsedRealtime()
                            val text = punctuate(pieces.filter { it.isNotBlank() }, s.names)
                            Log.i(TAG, ("Parakeet: %.1f s of audio in %d pieces; loaded in %d ms; heard %d ms while listening; " +
                                "after stop, heard the last %.1f s in %d ms and punctuated in %d ms; %d names, %d threads").format(
                                total / RATE.toFloat(), pieces.size, loaded - started, whileListening,
                                restAudio / RATE.toFloat(), rest, SystemClock.elapsedRealtime() - t, s.names.size, THREADS))
                            text
                        }
                    } finally { recognizer.release() }
                }
            } finally { parakeetTurn.release() }
            s.pcm.clear()
            main.post { heardAll(s, text) }
        } catch (e: Throwable) {
            s.pcm.clear()
            main.post { failed(s, e) }
        }
    }

    private fun parakeet() = OfflineRecognizer(config = OfflineRecognizerConfig(
        featConfig = FeatureConfig(sampleRate = RATE, featureDim = 80),
        modelConfig = OfflineModelConfig(
            transducer = OfflineTransducerModelConfig(
                encoder = File(parakeetDir, "encoder.int8.onnx").path,
                decoder = File(parakeetDir, "decoder.int8.onnx").path,
                joiner = File(parakeetDir, "joiner.int8.onnx").path,
            ),
            tokens = File(parakeetDir, "tokens.txt").path,
            numThreads = THREADS,
            modelType = "nemo_transducer",
            modelingUnit = "bpe",
            bpeVocab = parakeetVocab().path,
        ),
        // Favouring names works only with this search.
        decodingMethod = "modified_beam_search",
        maxActivePaths = 4,
        hotwordsScore = NAME_BOOST,
    ))

    /** Parakeet's text for the audio from [from] to [to], with names it heard nearly right put right. */
    private fun hear(recognizer: OfflineRecognizer, s: Session, from: Int, to: Int): String {
        val stream = if (s.names.isEmpty()) recognizer.createStream() else recognizer.createStream(s.names.joinToString("/"))
        try {
            stream.acceptWaveform(s.pcm.floats(from, to), RATE)
            recognizer.decode(stream)
            return s.fixer.fix(recognizer.getResult(stream).text.trim())
        } finally { stream.release() }
    }

    /**
     * The punctuation model's mark after each word, or null if it doesn't answer word for word.
     * Past about 250 words it misplaces marks (a 356-word note came back with many a word early),
     * so it reads 120 words at a time, and each word takes its mark from a reading with at least
     * 30 words on either side of it, where the text has them.
     */
    private fun punctuationMarks(words: List<String>): List<String>? {
        val model = OnlinePunctuation(app.assets, OnlinePunctuationConfig(OnlinePunctuationModelConfig(
            cnnBilstm = "punct/model.int8.onnx", bpeVocab = "punct/bpe.vocab", numThreads = 2)))
        try {
            val marks = ArrayList<String>(words.size)
            var core = 0
            while (core < words.size) {
                val coreEnd = minOf(core + PUNCT_CORE, words.size)
                val from = maxOf(0, core - PUNCT_SIDE)
                val to = minOf(words.size, coreEnd + PUNCT_SIDE)
                val out = model.addPunctuation(words.subList(from, to).joinToString(" ")).trim().split(SPACES).filter { it.isNotEmpty() }
                if (out.size != to - from) return null
                for (i in core until coreEnd) marks += MARKS_AFTER.find(out[i - from])?.value ?: ""
                core = coreEnd
            }
            return marks
        } finally { model.release() }
    }

    private class Word(val text: String, var mark: String, var startsSentence: Boolean, val endsPiece: Boolean, val pieceHasStops: Boolean)

    private fun endsSentence(s: String) = s.trimEnd('"', '\'', ')', '’', '”').let { it.endsWith('.') || it.endsWith('?') || it.endsWith('!') }

    /**
     * Joins Parakeet's pieces and punctuates them as one text. Parakeet often punctuates a piece
     * itself, and then its full stops are better than the punctuation model's (it ends sentences
     * where the meaning ends), so they stay, with the model's commas. Where Parakeet left a piece
     * bare, and where two pieces meet (each piece ends as if the note did), the model decides.
     * The words keep Parakeet's spelling and capitals, but a capital it gave only for starting a
     * sentence goes when the sentence doesn't start there; the book's names get the book's capitals.
     */
    private fun punctuate(pieces: List<String>, names: List<String>): String {
        val words = mutableListOf<Word>()
        for (piece in pieces) {
            val tokens = piece.split(SPACES).filter { it.isNotEmpty() }
            val hasStops = tokens.dropLast(1).any { endsSentence(it) }
            tokens.forEachIndexed { i, token ->
                val word = token.replace(NOT_WORD, "")
                if (word.isNotEmpty()) words += Word(word, MARKS_AFTER.find(token)?.value ?: "",
                    i == 0 || endsSentence(tokens[i - 1]), i == tokens.size - 1, hasStops)
            }
        }
        if (words.isEmpty()) return ""
        // Parakeet sometimes starts a sentence with a capital but no stop before it ("goes The money").
        // A common word it capitalized mid-piece, before a word in lower case, starts a sentence.
        for (i in 1 until words.size) {
            val w = words[i]
            if (!w.startsSentence && w.text[0].isUpperCase() && w.text.lowercase() in SENTENCE_OPENERS &&
                (i == words.size - 1 || words[i + 1].text[0].isLowerCase())) {
                w.startsSentence = true
                if (!endsSentence(words[i - 1].mark)) words[i - 1].mark = "."
            }
        }
        val marks = punctuationMarks(words.map { it.text.lowercase() })
        if (marks == null) {
            Log.w(TAG, "Punctuation didn't come back word for word; Parakeet's text is kept")
            return pieces.joinToString(" ")
        }
        val book = names.associateBy { it.lowercase() }
        // Capitals Parakeet gave mid-sentence: names, kept wherever they come.
        val named = words.filter { !it.startsSentence && it.text[0].isUpperCase() }.map { it.text }.toSet()
        val out = StringBuilder()
        var sentenceStart = true
        for (i in words.indices) {
            val w = words[i]
            val name = book[w.text.lowercase()]
            var word = name ?: w.text
            if (name == null && w.startsSentence && word !in named && word != "I" && !word.startsWith("I'") &&
                word.drop(1).none { it.isUpperCase() }) word = word.lowercase()
            if (sentenceStart) word = word.replaceFirstChar { it.uppercaseChar() }
            val mark = when {
                i == words.size - 1 -> if (endsSentence(marks[i])) marks[i] else if (endsSentence(w.mark)) w.mark else "."
                w.endsPiece || !w.pieceHasStops -> marks[i]
                endsSentence(w.mark) -> w.mark
                marks[i].isNotEmpty() || w.mark.endsWith(',') -> ","
                else -> ""
            }
            if (i > 0) out.append(' ')
            out.append(word).append(mark)
            sentenceStart = endsSentence(mark)
        }
        return out.toString()
    }

    /** The dictation is over. A start asked for meanwhile begins now. */
    private fun done(s: Session) {
        if (session !== s) return
        session = null
        val next = pending
        pending = null
        if (next != null) begin(next) else emit("idle", "")
    }

    private fun failed(s: Session, e: Throwable) {
        if (session !== s) return
        Log.e(TAG, "Dictation failed", e)
        s.wanted = false
        s.dropped = true
        session = null
        pending = null
        emit("error", e.message ?: e.javaClass.simpleName)
    }

    /** With the reader: stops listening and lets Parakeet go. */
    fun close() {
        session?.let { it.wanted = false; it.dropped = true }
        session = null
        pending = null
        worker.shutdownNow()
    }
}
