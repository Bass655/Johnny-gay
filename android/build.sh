#!/bin/sh
# สร้าง APK: ANDROID_SDK=... KEY=ไฟล์กุญแจ.p12 KEY_PASS=... sh android/build.sh ปลายทาง.apk
# ต้องใช้กุญแจเดิมทุกครั้ง ไม่งั้นมือถือจะไม่ยอมอัพเดททับของเดิม
set -e; OUT=$(realpath -m "$1"); cd "$(dirname "$0")/.."
B=$ANDROID_SDK/build-tools/35.0.0; J=$ANDROID_SDK/platforms/android-35/android.jar; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
sh demo/build.sh "$T/assets/web"; mkdir -p "$T/src" "$T/gen" "$T/cls" "$T/dex"; cp -r android/java/. "$T/src"; cp android/AndroidManifest.xml "$T/"
# ใช้ตอนทดสอบเท่านั้น: ชี้ไปเซิร์ฟเวอร์ http ในเครื่อง
if [ -n "$TEST_ADDRESS" ]; then sed -i "s#static final String ADDRESS = .*#static final String ADDRESS = \"$TEST_ADDRESS\";#; s#!\"https\".equalsIgnoreCase(u.getScheme()) || ##; s#return \"https://\" + u#return u.getScheme() + \"://\" + u#; s#|| !u.getHost().contains(\".\")##; s#super.onCreate(state);#super.onCreate(state); WebView.setWebContentsDebuggingEnabled(true);#" "$T/src/app/naijon/MainActivity.java"; sed -i 's#<application #<application android:usesCleartextTraffic="true" #' "$T/AndroidManifest.xml"; fi
"$B/aapt2" compile --dir android/res -o "$T/res.zip"
"$B/aapt2" link -o "$T/a.apk" -I "$J" --manifest "$T/AndroidManifest.xml" --java "$T/gen" -A "$T/assets" -0 mp4 "$T/res.zip"
javac -nowarn --release 17 -cp "$J" -encoding UTF-8 -d "$T/cls" $(find "$T/src" "$T/gen" -name '*.java')
"$B/d8" --release --min-api 26 --lib "$J" --output "$T/dex" $(find "$T/cls" -name '*.class')
(cd "$T/dex" && zip -q "$T/a.apk" classes.dex); "$B/zipalign" -f 4 "$T/a.apk" "$T/b.apk"
"$B/apksigner" sign --ks "$KEY" --ks-type PKCS12 --ks-pass env:KEY_PASS --out "$OUT" "$T/b.apk"; rm -f "$OUT.idsig"; "$B/apksigner" verify "$OUT"; ls -l "$OUT"
