#!/usr/bin/env bash
# Builds the three APKs for the AI QA tool evaluation (qa/ and qa-answer-key/): good, tricky, obvious.
# Run from apps/mobile after `npx expo prebuild --platform android --clean` with the same EXPO_PUBLIC_API_URL.
#   EXPO_PUBLIC_API_URL=https://<api> bash scripts/build-qa-apks.sh
# Output: <repo>/qa-dist/wirky-connect-b<versionCode>.apk (git-ignored), good = base, tricky = base+1, obvious = base+2.
# Names and versions stay neutral so the QA tool cannot tell which build has bugs: the mapping is in qa-answer-key/.
set -euo pipefail
: "${EXPO_PUBLIC_API_URL:?set EXPO_PUBLIC_API_URL to the staging API}"
here="$(cd "$(dirname "$0")/.." && pwd)"
out="$here/../../qa-dist"
mkdir -p "$out"
gradle_file="$here/android/app/build.gradle"
base=$(grep -oE 'versionCode [0-9]+' "$gradle_file" | grep -oE '[0-9]+')
name=$(grep -oE 'versionName "[^"]+"' "$gradle_file" | cut -d'"' -f2 | cut -d- -f1)
export JAVA_HOME="${JAVA_HOME:-/c/Program Files/Android/Android Studio/jbr}"
export ANDROID_HOME="${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}"
export NODE_ENV=production EXPO_NO_METRO_WORKSPACE_ROOT=1
i=0
for variant in good tricky obvious; do
  code=$((base + i))
  sed -i -E "s/versionCode [0-9]+/versionCode $code/; s/versionName \"[^\"]+\"/versionName \"$name\"/" "$gradle_file"
  echo "== $variant (versionCode $code)"
  # --rerun: Gradle does not see EXPO_PUBLIC_QA_VARIANT as an input and would reuse the previous JS bundle.
  (cd "$here/android" && EXPO_PUBLIC_QA_VARIANT=$variant ./gradlew :app:createBundleReleaseJsAndAssets --rerun \
    assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --no-daemon -q)
  # Shows that each variant has its own bundle (the three sums must differ).
  unzip -p "$here/android/app/build/outputs/apk/release/app-release.apk" assets/index.android.bundle | md5sum
  cp "$here/android/app/build/outputs/apk/release/app-release.apk" "$out/wirky-connect-b$code.apk"
  i=$((i + 1))
done
ls -la "$out"
