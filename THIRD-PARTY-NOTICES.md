# Third-party notices

The root MIT licence applies to original Pensieve code and original project assets. It does not replace these third-party licences.

## Reading fonts

Font files are kept unmodified. The same reading fonts are in each engine's `fonts/` directory: `HP-Library/fonts/`, `original-theme/fonts/` and `bookshelf-app/app/src/main/assets/engine/fonts/`.

| Family | Licence | Notice |
| --- | --- | --- |
| Arbutus Slab | SIL Open Font License 1.1 | `ArbutusSlab-OFL.txt`, `FONT-LICENSES.txt` |
| Domine | SIL Open Font License 1.1 | `FONT-LICENSES.txt` |
| Lato | SIL Open Font License 1.1 | `FONT-LICENSES.txt` |
| PT Serif | SIL Open Font License 1.1 | `FONT-LICENSES.txt` |
| Open Sans (bundled older version) | Apache 2.0 | `licenses/Apache-2.0.txt` |

The older Open Sans files declare Apache 2.0; newer upstream releases may use a different licence. The notices here describe the bundled files.

## App interface fonts

In `bookshelf-app/app/src/main/assets/ui-fonts/`:

| Family | Licence | Notice |
| --- | --- | --- |
| Inter | SIL Open Font License 1.1 | `Inter-OFL.txt` |
| Literata | SIL Open Font License 1.1 | `Literata-OFL.txt` |
| Newsreader | SIL Open Font License 1.1 | `Newsreader-OFL.txt` |

## Book preparation fonts

`tools/book-fonts/` holds Crimson Text (SIL Open Font License 1.1, `CrimsonText-OFL.txt`), used by `tools/prepare_book.py`.

Publisher-specific display fonts are not included. The converter's `--fonts` option needs your own copy of any that a book requires.

## Offline dictionary

`bookshelf-app/app/src/main/assets/dictionary/en-wiktionary.dict` contains definitions from English Wiktionary, written by its contributors and licensed under CC BY-SA 4.0. It was extracted by kaikki.org with Wiktextract and shortened for this app. The file is shared under the same licence. Details are in `LICENSE.txt` beside it.

## Android dependencies

AndroidX AppCompat, WebKit and RecyclerView, Material Components and Kotlin come from their upstream Maven repositories and keep their Apache 2.0 licences. JVM tests use JUnit 4 (EPL 1.0) and JSON-java (public domain). Versions are listed in `bookshelf-app/app/build.gradle.kts` and `bookshelf-app/build.gradle.kts`; transitive dependencies keep their upstream notices as well.

Sources: [AndroidX](https://android.googlesource.com/platform/frameworks/support/), [Material Components](https://github.com/material-components/material-components-android), [Kotlin](https://github.com/JetBrains/kotlin), [JUnit 4](https://github.com/junit-team/junit4), [JSON-java](https://github.com/stleary/JSON-java).

## Dictation

The note editor's dictation runs on the phone with [Moonshine Voice](https://github.com/moonshine-ai/moonshine) (`ai.moonshine:moonshine-voice`, from Maven Central), copyright Useful Sensors, Inc. (dba Moonshine AI), under the MIT licence: `licenses/Moonshine-MIT.txt`. The app carries its 64-bit ARM native libraries. Moonshine says they also contain ONNX Runtime (MIT), Eigen (MPL 2.0), kaldi-native-fbank (Apache 2.0), KISS FFT (BSD 3-Clause), nlohmann/json (MIT), UTF8-CPP (Boost Software License 1.0) and utf8proc (MIT). Their notices and sources are in [`core/third-party`](https://github.com/moonshine-ai/moonshine/tree/main/core/third-party) of Moonshine's repository. The library brings OkHttp and Okio (Apache 2.0).

The speech model, Moonshine's Medium streaming English model (MIT), is not in this repository or the APK. The app downloads it from download.moonshine.ai the first time you dictate, after asking.
