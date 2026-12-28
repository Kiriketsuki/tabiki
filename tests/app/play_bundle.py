"""Check the unsigned bundle itself, including code that the virtual phone cannot run."""
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ANDROID = "{http://schemas.android.com/apk/res/android}"
RIGHTS = {"android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE"}
PRIVATE = "app.tabiki.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
NATIVE = "base/lib/"


def check_manifest(text, build, version):
    manifest = ET.fromstring(text)
    identity = (
        manifest.get("package"),
        manifest.get(ANDROID + "versionCode"),
        manifest.get(ANDROID + "versionName"),
    )
    if identity != ("app.tabiki", build, version):
        raise ValueError("Check the name, build number and version of Tabiki.")
    sdk = manifest.find("uses-sdk")
    if sdk is None or int(sdk.get(ANDROID + "targetSdkVersion", 0)) < 36:
        raise ValueError("Google Play needs Android 16 or later.")
    app = manifest.find("application")
    if app is None or app.get(ANDROID + "debuggable", "false") != "false":
        raise ValueError("The store app must have debugging off.")
    rights = {
        item.get(ANDROID + "name") for item in manifest
        if item.tag.startswith("uses-permission")
    }
    # AndroidX adds one right for receivers inside this app.
    if PRIVATE in rights and any(
        p.get(ANDROID + "name") == PRIVATE
        and re.fullmatch(r"signature|(?:0x)?0*2", p.get(ANDROID + "protectionLevel", ""))
        for p in manifest.findall("permission")
    ):
        rights.remove(PRIVATE)
    if rights != RIGHTS:
        raise ValueError(f"Check these Android rights: {rights}")
    print("Android target", sdk.get(ANDROID + "targetSdkVersion"), sorted(rights))


def check_libraries(names):
    required = {"arm64-v8a/libsqliteJni.so", "x86_64/libsqliteJni.so"}
    for name in names:
        abi, library = name.split("/")
        if abi in ("armeabi-v7a", "x86"):
            partner = "arm64-v8a" if abi == "armeabi-v7a" else "x86_64"
            required.add(f"{partner}/{library}")
    if required - names:
        raise ValueError(f"Missing 64-bit libraries: {required - names}")


def check_segments(headers):
    loads = [line.split() for line in headers.splitlines() if line.lstrip().startswith("LOAD ")]
    if not loads or any(int(fields[-1], 16) < 16384 for fields in loads):
        raise ValueError("Each LOAD segment needs at least 16 KB alignment.")


def check_bundle(path, manifest):
    check_manifest(Path(manifest).read_text(), os.environ["APP_BUILD"], os.environ["APP_VERSION"])
    with ZipFile(path) as bundle, TemporaryDirectory() as temp:
        if any(re.fullmatch(r"META-INF/[^/]+\.(SF|RSA|DSA|EC)", n, re.I) for n in bundle.namelist()):
            raise ValueError("The store bundle must have no signature.")
        config = json.loads(bundle.read("base/assets/capacitor.config.json"))
        if (config["appId"], config["appName"]) != ("app.tabiki", "Tabiki"):
            raise ValueError("Capacitor has the wrong name.")
        if config.get("android", {}).get("webContentsDebuggingEnabled"):
            raise ValueError("The store app must keep the web view private.")
        if config.get("android", {}).get("loggingBehavior", config.get("loggingBehavior")) != "none":
            raise ValueError("The store app must keep the bridge log off.")
        libraries = {
            n[len(NATIVE):] for n in bundle.namelist()
            if n.startswith(NATIVE) and n.endswith(".so")
        }
        check_libraries(libraries)
        for name in sorted(libraries):
            if not name.startswith(("arm64-v8a/", "x86_64/")):
                continue
            file = Path(temp) / "library.so"
            file.write_bytes(bundle.read(NATIVE + name))
            headers = subprocess.check_output(["readelf", "-Whl", file], text=True)
            if "ELF64" not in headers:
                raise ValueError(f"{name} needs a 64-bit build.")
            check_segments(headers)
            print(name, "has 64-bit code and 16 KB alignment.")


if __name__ == "__main__":
    check_bundle(*sys.argv[1:])
