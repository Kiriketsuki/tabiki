#!/usr/bin/env bash
# Check the bundle, or make the packages for the phone in .github/actions/android-phone.
set -euo pipefail
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
bundle=$2
jar=bundletool-all-1.18.3.jar
digest=a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29
curl -fsSL --retry 3 "https://github.com/google/bundletool/releases/download/1.18.3/$jar" -o "$work/$jar"
echo "$digest  $work/$jar" | sha256sum --check

bundletool() { java -jar "$work/$jar" "$@"; }

case "$1" in
  check)
    bundletool validate --bundle="$bundle"
    bundletool dump manifest --bundle="$bundle" > "$work/manifest.xml"
    python3 tests/app/play_bundle.py "$bundle" "$work/manifest.xml"
    bundletool dump config --bundle="$bundle" > "$work/config.json"
    grep PAGE_ALIGNMENT_16K "$work/config.json"
    ;;
  phone|measure)
    # Only the virtual phone needs a signature. Nothing from this folder leaves the job.
    openssl rand -hex 32 > "$work/pass"
    keytool -genkeypair -keystore "$work/once.p12" -storetype PKCS12 \
      -storepass:file "$work/pass" -alias once -keyalg RSA -dname 'CN=Virtual phone' -validity 1
    bundletool build-apks --bundle="$bundle" --output="$work/phone.apks" \
      --ks="$work/once.p12" --ks-pass="file:$work/pass" --ks-key-alias=once \
      --key-pass="file:$work/pass"
    if [ "$1" = measure ]; then
      bundletool build-apks --bundle="$3" --output="$work/r8.apks" \
        --ks="$work/once.p12" --ks-pass="file:$work/pass" --ks-key-alias=once \
        --key-pass="file:$work/pass"
      for abi in arm64-v8a x86_64; do
        echo "{\"supportedAbis\":[\"$abi\"],\"supportedLocales\":[\"en-US\"],\"screenDensity\":420,\"sdkVersion\":35}" > "$work/phone.json"
        echo "Phone $abi, Android 15, 420 dpi, en-US. Downloads in bytes."
        for mode in phone r8; do
          echo "Build $mode"
          bundletool get-size total --apks="$work/$mode.apks" --device-spec="$work/phone.json"
        done
      done
      exit 0
    fi
    tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
    # Check the packages for a real ARM phone too.
    for abi in arm64-v8a x86_64; do
      echo "{\"supportedAbis\":[\"$abi\"],\"supportedLocales\":[\"en-US\"],\"screenDensity\":420,\"sdkVersion\":${PHONE_API:-35}}" > "$work/phone.json"
      echo "Estimated download in bytes for $abi:"
      bundletool get-size total --apks="$work/phone.apks" --device-spec="$work/phone.json"
      bundletool extract-apks --apks="$work/phone.apks" --device-spec="$work/phone.json" --output-dir="$work/$abi"
      for apk in "$work/$abi"/*.apk; do
        "$tools/zipalign" -c -P 16 4 "$apk"
        "$tools/apksigner" verify "$apk"
      done
    done
    mv "$work/x86_64" "$3"
    ;;
  *) echo 'Choose check or phone.' >&2; exit 1 ;;
esac
