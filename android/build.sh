#!/bin/bash
# Builds and signs the APK with the Android SDK tools alone (no Gradle, no downloads).
# LIVE_HOST is the host of the deployed site; the app relays through it when the node is unreachable.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"; BT="$SDK/build-tools/35.0.0"; JAR="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"; export PATH="$JAVA_HOME/bin:$PATH"
LIVE_HOST="${LIVE_HOST:-$(sed -n "s/.*live: '\([^']*\)'.*/\1/p" ../web/js/engine/config.js)}"
V="$(sed -n 's/.*versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)"; OUT="../web/download/arbicash-$V.apk"
rm -rf build; mkdir -p build/{src,classes,assets/web,dex} ../web/download
cp -R src/. build/src/; sed -i '' "s/@LIVE_HOST@/$LIVE_HOST/" build/src/de/arbicash/app/MainActivity.java
for f in app.html dashboard.html terms.html privacy.html site.webmanifest js css fonts img data; do cp -R "../web/$f" build/assets/web/; done
rm -f build/assets/web/js/{home,scene}.js build/assets/web/css/home.css build/assets/web/img/{sky.webp,sky-s.webp,share.jpg}
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml -A build/assets build/res.zip
javac --release 11 -Xlint:-options -classpath "$JAR" -d build/classes build/src/de/arbicash/app/MainActivity.java
"$BT/d8" --release --min-api 26 --lib "$JAR" --output build/dex $(find build/classes -name '*.class' | sed 's/\$/\\$/g' | xargs -n1 echo)
(cd build/dex && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f -p 4 build/base.apk build/aligned.apk
if [ ! -f release.jks ]; then
  umask 077; openssl rand -hex 24 > release.pass
  keytool -genkeypair -keystore release.jks -storetype PKCS12 -alias arbicash -keyalg RSA -keysize 3072 -validity 10950 -storepass:file release.pass -dname "CN=Arbicash" 2>/dev/null
fi
"$BT/apksigner" sign --ks release.jks --ks-key-alias arbicash --ks-pass file:release.pass --out "$OUT" build/aligned.apk
rm -f "$OUT.idsig"; "$BT/apksigner" verify --verbose --min-sdk-version 26 "$OUT" | head -4; chmod 644 "$OUT"; ls -la "$OUT"
