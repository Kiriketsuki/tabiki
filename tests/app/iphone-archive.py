"""Check the privacy answers in the source, the simulator app and the archive."""
import json
import os
import plistlib
import sys
from pathlib import Path


def read_plist(path):
    with path.open("rb") as stream:
        return plistlib.load(stream)


def check(actual, expected, name):
    if actual != expected:
        raise ValueError(f"Check {name}. Expected {expected}, got {actual}.")


def privacy(folder):
    answers = read_plist(folder / "PrivacyInfo.xcprivacy")
    check(answers["NSPrivacyTracking"], False, "tracking")
    check(answers["NSPrivacyTrackingDomains"], [], "tracking domains")
    check(answers["NSPrivacyAccessedAPITypes"], [{
        "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryDiskSpace",
        "NSPrivacyAccessedAPITypeReasons": ["E174.1"],
    }], "space for the private copy and the file in Files")
    fields = answers["NSPrivacyCollectedDataTypes"]
    names = ["EmailAddress", "OtherDataTypes", "ProductInteraction", "UserID"]
    check(sorted(f["NSPrivacyCollectedDataType"] for f in fields),
          ["NSPrivacyCollectedDataType" + name for name in names], "planner data")
    for field in fields:
        check(field["NSPrivacyCollectedDataTypeTracking"], False, "tracking")
        check(field["NSPrivacyCollectedDataTypeLinked"], True, "planner account")
        check(field["NSPrivacyCollectedDataTypePurposes"],
              ["NSPrivacyCollectedDataTypePurposeAppFunctionality"], "purpose")
    info = read_plist(folder / "Info.plist")
    camera = info.get("NSCameraUsageDescription")
    if not isinstance(camera, str) or not camera.strip():
        raise ValueError("The iPhone needs a reason to open the camera for a booking.")
    for key in info:
        if key.startswith(("NSMicrophone", "NSLocation")):
            raise ValueError(f"Tabiki does not need {key}.")
    check("CFBundleURLTypes" in info, False, "a custom URL scheme")
    check("tabiki-check" in repr(info), False, "the simulator scheme")
    check("ITSAppUsesNonExemptEncryption" in info, False, "the owner's export decision")
    return info


def archive(path):
    app = path / "Products/Applications/App.app"
    info = privacy(app)
    check(b"tabiki-check" in (app / "App").read_bytes(), False, "the simulator code")
    check(info["UIDeviceFamily"], [1], "iPhone only")
    check(info["MinimumOSVersion"], "16.4", "oldest iOS version")
    check(info["CFBundleSupportedPlatforms"], ["iPhoneOS"], "real phone")
    check(info["CFBundleIdentifier"], "app.tabiki", "store identifier")
    check(info["CFBundleDisplayName"], "Tabiki", "store name")
    check(info["CFBundleShortVersionString"], os.environ["APP_VERSION"], "version")
    check(info["CFBundleVersion"], os.environ["GITHUB_RUN_NUMBER"], "build number")
    check((app / "_CodeSignature").exists(), False, "signature")
    check((app / "embedded.mobileprovision").exists(), False, "provisioning profile")
    config = json.loads((app / "capacitor.config.json").read_text())
    check(config["appId"], info["CFBundleIdentifier"], "Capacitor identifier")
    check(config["appName"], info["CFBundleDisplayName"], "Capacitor name")
    logging = config.get("ios", {}).get("loggingBehavior", config.get("loggingBehavior"))
    check(logging, "none", "the bridge log")
    print("Tabiki for iPhone", info["CFBundleShortVersionString"], info["CFBundleVersion"])


if len(sys.argv) == 1:
    privacy(Path("ios/App/App"))
elif len(sys.argv) == 3 and sys.argv[1] == "--app":
    privacy(Path(sys.argv[2]))
elif len(sys.argv) == 2:
    archive(Path(sys.argv[1]))
else:
    sys.exit("Use iphone-archive.py [--app App.app | Tabiki.xcarchive]")
