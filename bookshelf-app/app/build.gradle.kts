plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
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
        // Native code comes only with dictation (Moonshine Voice); the app carries its 64-bit ARM build.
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
    androidResources {
        // The offline dictionary is read in place, a block at a time, so the APK must not compress it
        // (its blocks are already zlib-compressed).
        noCompress += "dict"
    }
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
    // On-device dictation (MIT): Moonshine Voice's streaming speech models, run on the phone.
    // WorkManager serves only its background download, which the app doesn't use; leaving it
    // out keeps its permissions (wake lock, start at boot, foreground service) out of the app.
    implementation("ai.moonshine:moonshine-voice:0.1.6") { exclude(group = "androidx.work") }
    testImplementation("junit:junit:4.13.2")
    // Real org.json for JVM unit tests: android.jar only ships a stub that
    // throws on every call. Production code keeps using the framework copy.
    testImplementation("org.json:json:20240303")
}

 tasks.withType<org.gradle.api.tasks.testing.Test>().configureEach {
    systemProperty("reader.fixture.root", rootProject.file("../verification/books").absolutePath)
    systemProperty("java.io.tmpdir", rootProject.file("../verification/tmp").absolutePath)
}
