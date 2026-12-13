#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?Set path to Android 35 android.jar}"
: "${BUILD_TOOLS:?Set path to Android 35 build-tools}"
: "${LHS_TV_KEYSTORE:?Set path to the private pilot signing keystore}"
: "${LHS_TV_SIGN_PASS:?Provide the password securely as an environment variable}"
export LHS_TV_SIGN_PASS
mkdir -p out
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/dex"
"$BUILD_TOOLS/aapt2" compile --dir res -o "$tmp/resources.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest AndroidManifest.xml -A assets -o "$tmp/base.apk" "$tmp/resources.zip"
if [ -n "${ECJ_JAR:-}" ]; then
  java -jar "$ECJ_JAR" -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$tmp/classes" src/org/installindonesia/lhs/tvmember/MainActivity.java
else
  javac -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$tmp/classes" src/org/installindonesia/lhs/tvmember/MainActivity.java
fi
mapfile -t classes < <(find "$tmp/classes" -name '*.class' | sort)
"$BUILD_TOOLS/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output "$tmp/dex" "${classes[@]}"
cp "$tmp/base.apk" "$tmp/unaligned.apk"
(cd "$tmp/dex"; zip -q -0 "$tmp/unaligned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$tmp/unaligned.apk" "$tmp/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --v1-signing-enabled true --ks "$LHS_TV_KEYSTORE" --ks-key-alias lhs-tv-pilot --ks-pass env:LHS_TV_SIGN_PASS --out out/LHS-TV-Member-Pilot.apk "$tmp/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs out/LHS-TV-Member-Pilot.apk
"$BUILD_TOOLS/aapt2" dump badging out/LHS-TV-Member-Pilot.apk
sha256sum out/LHS-TV-Member-Pilot.apk
