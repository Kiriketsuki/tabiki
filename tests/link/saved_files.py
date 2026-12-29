"""Taps each button that should save a file, and looks where the file is."""
import sys, time
from pathlib import Path

HELPERS = Path(__file__).with_name("walk.py").read_text(encoding="utf-8").split("older, backup, has_back =")[0]
exec(HELPERS)
app, backup = sys.argv[1], sys.argv[2]
HERE = Path(__file__).parent

def sh(command, limit=60): return adb("shell", command, limit=limit).strip()

def page(expression):
    pid = sh(f"pidof {APP}").split(" ")[0]
    adb("forward", "tcp:9222", f"localabstract:webview_devtools_remote_{pid}")
    r = subprocess.run(["node", str(HERE / "page.mjs"), expression], capture_output=True, timeout=30)
    return (r.stdout + r.stderr[-300:]).decode("utf-8", "replace").strip()

STORE = """JSON.stringify({lastBackup: localStorage.getItem('tabiki.lastBackup'), lastBackupTrips: localStorage.getItem('tabiki.lastBackupTrips')})"""
SHARED = "find /sdcard/ -type f -newer /sdcard/mark ! -name s.xml 2>/dev/null"
PRIVATE = f"find /data/data/{APP} -type f -newer /sdcard/mark -size +1k 2>/dev/null | grep -iE 'zip|pdf|blob|download' | head"
MEDIA = "content query --uri content://media/external/file --projection _id:_display_name:_size:date_added --sort 'date_added DESC' | head -5"

def mark(): sh("rm -f /sdcard/mark; touch /sdcard/mark"); time.sleep(1.5)

def look(name):
    print("resumed:", [l.strip() for l in adb("shell", "dumpsys", "activity", "activities").splitlines() if "ResumedActivity" in l][:2])
    print("focus:", [l.strip() for l in adb("shell", "dumpsys", "window").splitlines() if "mCurrentFocus" in l][:2])
    show(name)
    print("NEW FILES in the shared storage:", sh(SHARED) or "NONE")
    print("NEW FILES of the app itself:", sh(PRIVATE) or "NONE")
    print("newest in the media list:", sh(MEDIA))
    print("notes of the app:", page(STORE))

print(adb("root")); time.sleep(3); adb("wait-for-device")
sh("cmd uimode night no")
print(adb("push", backup, "/sdcard/Download/tabiki-backup.zip"))
print("### The app from the link"); print(adb("install", app, limit=120)); print(re.findall(r"version(?:Code|Name)=\S+", adb("shell", "dumpsys", "package", APP))[:2])
start(); need("No trips yet", 90)
tap("^Open the backup$")
if not find("tabiki-backup", 6): tap("Show roots"); tap("^Downloads")
hit = [b for t, b in words() if t.startswith("tabiki-backup")]
if not hit: show("fault"); raise SystemExit("The backup is not in the list.")
b = hit[-1]; adb("shell", "input", "tap", str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
need("All numbers are equal", 60)

print("### The web view")
print("share:", page("JSON.stringify({share: typeof navigator.share, canShare: typeof navigator.canShare, files: navigator.canShare ? navigator.canShare({files: [new File(['a'], 'a.zip', {type: 'application/zip'})]}) : null, picker: typeof window.showSaveFilePicker, agent: navigator.userAgent})"))

print("### A control: the search finds a new file")
mark(); sh("echo control > /sdcard/Download/control.txt"); print("control:", sh(SHARED) or "THE SEARCH FINDS NOTHING"); sh("rm /sdcard/Download/control.txt")

adb("logcat", "-c")
print("### 1. Back up everything")
tap("^Settings$"); scroll_to("^Back up everything$"); print("before:", page(STORE)); show("settings-before"); mark()
tap("^Back up everything$"); time.sleep(4); show("backup-after-4-seconds"); time.sleep(16); look("backup-after-20-seconds")

print("### 2. Back up first, on the question before a trip goes")
start(); tap("Portugal Sample .*Europe", 90); need("^Day 1 "); tap("^Edit Portugal Sample"); time.sleep(3)
# The keyboard moves the buttons of this form. So the page itself opens the question, and only the button of the test gets a real tap.
print("question:", page("(() => { const button = [...document.querySelectorAll('[role=dialog] button, dialog button')].find((one) => one.textContent.trim() === 'Delete trip'); button?.click(); return !!button })()"))
if "mInputShown=true" in adb("shell", "dumpsys", "input_method"): back()
need("^Back up first$", 30); show("question-before"); mark()
tap("^Back up first$"); time.sleep(20); look("question-after-20-seconds")
print("The button for the loss is there:", bool(find("^Delete trip$", 5)))

print("### 3. Download at a ticket")
start(); tap("Portugal Sample .*Europe", 90); need("^Day 1 "); tap("^Bookings"); tap("^Flight to Lisbon"); time.sleep(2)
sh("input swipe 540 1800 540 700 300"); tap("Open UniJIS"); need("^1 of 1$", 60); show("ticket-before"); mark()
tap("^Download"); time.sleep(15); look("ticket-after-15-seconds")

print("### The log of the phone")
log = adb("logcat", "-d", "-v", "time", raw=True, limit=60).decode("utf-8", "replace")
for line in log.splitlines():
    if re.search(r"blob:|DownloadManager|DownloadListener|Not allowed to|onDownload|MediaProvider.*(insert|zip|pdf)", line, re.I): print("LOG", line[:220])
print("DONE")
