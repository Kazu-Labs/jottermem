#!/usr/bin/env bash
# One offline preview APK. No Gradle plugins or network repositories.
set -euo pipefail
cd "$(dirname "$0")"
tools=${BUILD_TOOLS:-${ANDROID_HOME:?}/build-tools/35.0.0}
platform=${ANDROID_JAR:-${ANDROID_HOME:?}/platforms/android-35/android.jar}
python3 ../build.py
out=$(mktemp -d ../build/android.XXXXXXXX)
mkdir "$out/classes" "$out/assets" "$out/dex"
cp ../build/index.html "$out/assets/"
compiler=(javac -source 8 -target 8)
if [[ -n ${ECJ_JAR:-} ]]; then compiler=(java -jar "$ECJ_JAR" -1.8); fi
"${compiler[@]}" -encoding UTF-8 -bootclasspath "$platform:$tools/core-lambda-stubs.jar" -d "$out/classes" ./*.java
"$tools/d8" --lib "$platform" --min-api 29 --output "$out/dex" "$out"/classes/com/kazulabs/jottermem/*.class
"$tools/aapt2" compile --dir res -o "$out/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$out/assets" -o "$out/app.apk" "$out/resources.zip"
(cd "$out/dex" && zip -q ../app.apk classes.dex)
"$tools/zipalign" -f 4 "$out/app.apk" "$out/aligned.apk"
key=../build/preview.keystore
if [[ ! -e $key ]]; then
  keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias preview \
    -keyalg RSA -keysize 2048 -validity 365 -dname "CN=Jottermem Local Preview"
fi
apk=../build/Jottermem-preview.apk
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out "$apk" "$out/aligned.apk"
"$tools/apksigner" verify --verbose "$apk"
echo "$apk"
