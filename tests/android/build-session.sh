#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
sdk="${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
tools="$sdk/build-tools/${ANDROID_BUILD_TOOLS:-36.0.0}"
android="$sdk/platforms/android-36/android.jar"
mkdir -p "$work/classes" "$work/dex" "$work/assets"
if [[ -f session/moon.jpg ]]; then cp session/moon.jpg "$work/assets/"; fi
javac --release 8 -encoding UTF-8 -cp "$android" -d "$work/classes" session/SessionActivity.java
"$tools/d8" --min-api 26 --lib "$android" --output "$work/dex" "$work/classes/test/lymo/session/SessionActivity.class"
"$tools/aapt2" link -I "$android" --manifest session/AndroidManifest.xml -A "$work/assets" -o "$work/session.apk"
jar uf "$work/session.apk" -C "$work/dex" classes.dex
"$tools/zipalign" -f 4 "$work/session.apk" "$work/aligned.apk"
keytool -genkeypair -keystore "$work/demo.p12" -storepass emulator -alias test -keyalg RSA -keysize 2048 -validity 3 -dname CN=Emulator >/dev/null
"$tools/apksigner" sign --ks "$work/demo.p12" --ks-pass pass:emulator --out "${1:?Supply an output APK path}" "$work/aligned.apk"
