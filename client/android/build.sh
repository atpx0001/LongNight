#!/usr/bin/env bash
# Build only from the curated client files. No Gradle or network downloads.
set -euo pipefail
if [[ $# -ne 2 ]]; then
    echo "Usage: bash client/android/build.sh <webroot> <output.apk>" >&2
    exit 2
fi
here=$(cd "$(dirname "$0")" && pwd -P)
web=$(cd "$1" && pwd -P)
[[ -f "$web/index.html" && -d "$web/dist" && ! -d "$web/node_modules" && ! -d "$web/src" ]] || {
    echo "Expected a packaged web root with index.html and dist/" >&2
    exit 2
}
mkdir -p "$(dirname "$2")"
out="$(cd "$(dirname "$2")" && pwd -P)/$(basename "$2")"
if [[ "$out" == "$web"/* || "$out" != *.apk ]]; then
    echo "Choose an .apk output path outside the web root" >&2
    exit 2
fi

sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Library/Android/sdk}}
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-34/android.jar"
if [[ -z ${JAVA_HOME:-} && -x /usr/libexec/java_home ]]; then
    export JAVA_HOME=$(/usr/libexec/java_home -v 17)
fi
if [[ -n ${JAVA_HOME:-} ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
work=$(mktemp -d "${TMPDIR:-/tmp}/longnight-build.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/classes"
"$tools/aapt2" link --manifest "$here/AndroidManifest.xml" -I "$platform" -A "$web" -o "$work/package.apk"
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$work/classes" "$here/MainActivity.java"
"$tools/d8" --min-api 26 --lib "$platform" --output "$work" "$work"/classes/com/longnight/playtest/*.class
(cd "$work" && zip -q -0 package.apk classes.dex)
"$tools/zipalign" -f 4 "$work/package.apk" "$work/aligned.apk"

# Generate one local, disposable test identity. Reuse it for in-place upgrades.
keys="${TMPDIR:-/tmp}/longnight-playtest-$UID"
mkdir -p -m 700 "$keys"
[[ -O "$keys" && ! -L "$keys" ]] || exit 1
keystore="$keys/debug.jks"
if [[ ! -e "$keystore" ]]; then
    keytool -genkeypair -keystore "$keystore" -alias playtest -dname "CN=LongNight Playtest" \
        -storetype JKS -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 3650 >/dev/null 2>&1
fi
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias playtest --ks-pass pass:android \
    --key-pass pass:android --v4-signing-enabled false --out "$work/signed.apk" "$work/aligned.apk"
"$tools/apksigner" verify "$work/signed.apk"
cp "$work/signed.apk" "$out"
ls -lh "$out"
