#!/usr/bin/env bash
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# A worktree builds with the main checkout's toolchain, caches and debug key, so it
# works offline and its APK installs over builds from any other checkout.
MAIN_ROOT="$PROJECT_ROOT"
if COMMON_DIR="$(git -C "$PROJECT_ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"; then
  MAIN_ROOT="$(cd "$COMMON_DIR/.." && pwd)"
fi
TOOLS_ROOT="$(cd "$MAIN_ROOT/../.build-tools" && pwd)"
export JAVA_HOME="$TOOLS_ROOT/jdk"
export ANDROID_HOME="$TOOLS_ROOT/android-sdk"
export SOL_DEBUG_KEYSTORE="$TOOLS_ROOT/debug.keystore"
export GRADLE_USER_HOME="$MAIN_ROOT/.build-cache/gradle-home"
export ANDROID_USER_HOME="$MAIN_ROOT/.build-cache/android-user-home"
for asset in reader.js x-post.js quote-card.js reading-layout.js reader.css reader-original.css reader-app.css reader-app.js reader.html reader-ui.js annotation-tools.js annotation-renderer.js annotation-ui.js annotation-store.html annotation-transfer-ui.js book-content.js annotation-library.js annotation-library.html; do
  cp "$PROJECT_ROOT/HP-Library/$asset" "$PROJECT_ROOT/bookshelf-app/app/src/main/assets/engine/$asset"
done
"$TOOLS_ROOT/gradle-8.9/bin/gradle" -p "$PROJECT_ROOT/bookshelf-app" assembleDebug "$@"
# The top-level copy is the APK to install; it must be this build, not an older one.
BUILT="$PROJECT_ROOT/bookshelf-app/app/build/outputs/apk/debug/app-debug.apk"
COPY="$PROJECT_ROOT/Pensieve-Reader-Test.apk"
cp "$BUILT" "$COPY"
BUILT_SHA="$(sha256sum "$BUILT" | cut -d' ' -f1)"
COPY_SHA="$(sha256sum "$COPY" | cut -d' ' -f1)"
echo "Built APK:  $BUILT_SHA  bookshelf-app/app/build/outputs/apk/debug/app-debug.apk"
echo "Test APK:   $COPY_SHA  Pensieve-Reader-Test.apk"
if [ "$BUILT_SHA" != "$COPY_SHA" ]; then
  echo "Pensieve-Reader-Test.apk doesn't match the build; don't install it." >&2
  exit 1
fi
