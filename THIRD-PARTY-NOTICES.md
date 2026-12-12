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

The app downloads its offline dictionary, `en-wiktionary.dict`, from this repository's release `dictionary-2026-10-01` (Settings, under Downloads). It contains definitions from English Wiktionary, written by its contributors and licensed under CC BY-SA 4.0. It was extracted by kaikki.org with Wiktextract and shortened for this app by `tools/build-dictionary.py`. The file is shared under the same licence. Details are in `licenses/Offline-dictionary.txt`, which the release carries too.

## Android dependencies

AndroidX AppCompat, WebKit and RecyclerView, Material Components and Kotlin come from their upstream Maven repositories and keep their Apache 2.0 licences. JVM tests use JUnit 4 (EPL 1.0) and JSON-java (public domain). Versions are listed in `bookshelf-app/app/build.gradle.kts` and `bookshelf-app/build.gradle.kts`; transitive dependencies keep their upstream notices as well.

Sources: [AndroidX](https://android.googlesource.com/platform/frameworks/support/), [Material Components](https://github.com/material-components/material-components-android), [Kotlin](https://github.com/JetBrains/kotlin), [JUnit 4](https://github.com/junit-team/junit4), [JSON-java](https://github.com/stleary/JSON-java).

## Dictation

The note editor's dictation runs on the phone with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) from the k2-fsa project, under the Apache 2.0 licence (`licenses/Apache-2.0.txt`). The app carries the 64-bit ARM library of its release AAR `sherpa-onnx-static-link-onnxruntime-2.0.4.aar`, from the project's GitHub releases. ONNX Runtime (MIT) is linked inside it, along with the libraries listed in [`cmake`](https://github.com/k2-fsa/sherpa-onnx/tree/master/cmake) of its repository, among them kaldi-native-fbank, kaldifst, kaldi-decoder and simple-sentencepiece (Apache 2.0), OpenFst (Apache 2.0), Eigen (MPL 2.0), KISS FFT (BSD 3-Clause), nlohmann/json (MIT) and utf8proc (MIT).

It uses two models:

- [Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2), copyright NVIDIA, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), in sherpa-onnx's int8 ONNX conversion. It is not in this repository or the APK: the app downloads it from [Hugging Face](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8) the first time you dictate, after asking.
- An English punctuation and casing model from [Edge-Punct-Casing](https://huggingface.co/frankyoujian/Edge-Punct-Casing), under the Apache 2.0 licence, as sherpa-onnx packages it (`sherpa-onnx-online-punct-en-2024-08-06`, int8). The APK carries it, in `assets/punct/`.
