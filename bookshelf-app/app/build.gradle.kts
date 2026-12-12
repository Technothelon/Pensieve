import java.net.URI
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/*
 * Dictation's two binaries aren't in git. The build downloads them from sherpa-onnx's GitHub
 * releases the first time, checks them against these SHA-256 sums, and keeps them in the
 * Gradle home (tools/build-reader.sh shares one between checkouts), where later builds find
 * them, offline too. A file is only put in place once it has passed its check. The unit
 * tests' copy of the offline dictionary (below) is kept there too.
 */
val dictationFiles: File = gradle.gradleUserHomeDir.resolve("pensieve-dictation")

fun sha256(file: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buf = ByteArray(1 shl 16)
        while (true) { val n = input.read(buf); if (n < 0) break; md.update(buf, 0, n) }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
}

fun checkSha256(file: File, expected: String) {
    val actual = sha256(file)
    if (actual != expected) throw GradleException("${file.name} has SHA-256 $actual, not $expected")
}

/** Downloads [url] into a new temporary file in [dictationFiles], or explains why it can't. */
fun download(url: String, what: String): File {
    if (gradle.startParameter.isOffline)
        throw GradleException("$what isn't downloaded yet: build once without --offline.")
    dictationFiles.mkdirs()
    val part = File.createTempFile("download-", ".part", dictationFiles)
    try {
        logger.lifecycle("Downloading $url")
        val connection = URI(url).toURL().openConnection().apply { connectTimeout = 30_000; readTimeout = 60_000 }
        connection.getInputStream().use { input -> part.outputStream().use { input.copyTo(it) } }
    } catch (e: Exception) {
        part.delete()
        throw e
    }
    return part
}

/** sherpa-onnx 2.0.4, with ONNX Runtime linked inside its one library. */
val sherpaOnnxAar: File = dictationFiles.resolve("sherpa-onnx-static-link-onnxruntime-2.0.4.aar").also { aar ->
    if (!aar.isFile) {
        val part = download("https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/${aar.name}", "The sherpa-onnx library")
        try {
            checkSha256(part, "0a8a733aeec4da28f0a22375606ee1c7d8b9c7125babd707a9a0d4e3a3975087")
            Files.move(part.toPath(), aar.toPath(), StandardCopyOption.ATOMIC_MOVE)
        } finally { part.delete() }
    }
}

/**
 * The English punctuation model (int8) and its vocabulary, from the release's archive (which
 * also holds a 30 MB full-size model the app doesn't use), laid out as the app reads them:
 * punct/model.int8.onnx and punct/bpe.vocab among its assets.
 */
val punctuationAssets: File = dictationFiles.resolve("punct-en-2024-08-06").also { root ->
    val files = mapOf(
        "model.int8.onnx" to "9d611f445fe4a46186080fe161be6059d87d72eb88d3a8cb00c1a06e83a6067e",
        "bpe.vocab" to "e118b7ad88c54db562517df49e1cffd4836d166c34fb190fd311d7f34eb238f5",
    )
    if (files.keys.any { !root.resolve("punct/$it").isFile }) {
        val archive = download("https://github.com/k2-fsa/sherpa-onnx/releases/download/punctuation-models/" +
            "sherpa-onnx-online-punct-en-2024-08-06.tar.bz2", "The punctuation model")
        val unpacked = Files.createTempDirectory(dictationFiles.toPath(), "punct-").toFile()
        try {
            copy {
                from(tarTree(resources.bzip2(archive))) {
                    include(files.keys.map { "sherpa-onnx-online-punct-en-2024-08-06/$it" })
                    eachFile { path = "punct/$name" }
                }
                into(unpacked)
                includeEmptyDirs = false
            }
            files.forEach { (name, sha) -> checkSha256(unpacked.resolve("punct/$name"), sha) }
            root.deleteRecursively()
            Files.move(unpacked.toPath(), root.toPath(), StandardCopyOption.ATOMIC_MOVE)
        } finally {
            archive.delete()
            unpacked.deleteRecursively()
        }
    }
}

/**
 * The offline dictionary isn't in the APK: the app downloads it (Downloads.kt) from this
 * repository's release. The unit tests read the same file, fetched here when they first run.
 */
val offlineDictionary: File = dictationFiles.resolve("en-wiktionary-2026-10-01.dict")

fun fetchOfflineDictionary() {
    if (offlineDictionary.isFile) return
    val part = download("https://github.com/Technothelon/Pensieve/releases/download/dictionary-2026-10-01/en-wiktionary.dict",
        "The offline dictionary (for the unit tests)")
    try {
        checkSha256(part, "327832bd1aa059b90d5abaa193db3e2c1d6247971e71f6090df4affdbb5bb8d9")
        Files.move(part.toPath(), offlineDictionary.toPath(), StandardCopyOption.ATOMIC_MOVE)
    } finally { part.delete() }
}

android {
    namespace = "com.bookshelf.reader"
    compileSdk = 34
    buildFeatures { buildConfig = true }

    defaultConfig {
        applicationId = "com.bookshelf.reader"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        // Native code comes only with dictation (sherpa-onnx); the app carries its 64-bit ARM build.
        ndk { abiFilters += "arm64-v8a" }
    }

    signingConfigs {
        create("stable") {
            // tools/build-reader.sh passes the shared key, so builds from any worktree
            // sign alike and install over each other.
            storeFile = System.getenv("SOL_DEBUG_KEYSTORE")?.let { file(it) }
                ?: rootProject.file("../../.build-tools/debug.keystore")
            storePassword = "bookshelf"
            keyAlias = "bookshelf"
            keyPassword = "bookshelf"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("stable")
        }
        debug {
            applicationIdSuffix = ".parity"
            versionNameSuffix = "-reader-parity"
            signingConfig = signingConfigs.getByName("stable")
        }
    }
    // The punctuation model, downloaded above.
    sourceSets.getByName("main").assets.srcDir(punctuationAssets)
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("com.google.android.material:material:1.12.0")
    // On-device dictation (Apache 2.0): sherpa-onnx runs Parakeet over the recording and a
    // punctuation model over its words. Its release AAR, downloaded above.
    implementation(files(sherpaOnnxAar))
    testImplementation("junit:junit:4.13.2")
    // Real org.json for JVM unit tests: android.jar only ships a stub that
    // throws on every call. Production code keeps using the framework copy.
    testImplementation("org.json:json:20240303")
}

 tasks.withType<org.gradle.api.tasks.testing.Test>().configureEach {
    systemProperty("reader.fixture.root", rootProject.file("../verification/books").absolutePath)
    systemProperty("java.io.tmpdir", rootProject.file("../verification/tmp").absolutePath)
    systemProperty("reader.dictionary", offlineDictionary.absolutePath)
    doFirst { fetchOfflineDictionary() }
}
