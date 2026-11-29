#!/usr/bin/env bash
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TOOLS_ROOT="$(cd "$PROJECT_ROOT/../.build-tools" && pwd)"
export JAVA_HOME="$TOOLS_ROOT/jdk"
export GRADLE_USER_HOME="$PROJECT_ROOT/.build-cache/gradle-home"
export ANDROID_USER_HOME="$PROJECT_ROOT/.build-cache/android-user-home"
for asset in reader.js x-post.js quote-card.js reading-layout.js reader.css reader-original.css reader-app.css reader-app.js reader.html reader-ui.js annotation-tools.js annotation-renderer.js annotation-ui.js annotation-store.html annotation-transfer-ui.js book-content.js annotation-library.js annotation-library.html; do
  cp "$PROJECT_ROOT/HP-Library/$asset" "$PROJECT_ROOT/bookshelf-app/app/src/main/assets/engine/$asset"
done
"$TOOLS_ROOT/gradle-8.9/bin/gradle" -p "$PROJECT_ROOT/bookshelf-app" assembleDebug "$@"
cp "$PROJECT_ROOT/bookshelf-app/app/build/outputs/apk/debug/app-debug.apk" "$PROJECT_ROOT/Pensieve-Reader-Test.apk"
