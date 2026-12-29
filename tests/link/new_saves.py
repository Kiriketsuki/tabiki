"""Updates the app, saves real files with it, and opens the saved backup on a fresh start.

    python3 new_saves.py OLDER_APK NEW_APK BACKUP_ZIP
"""
import hashlib, json, sys, time, zipfile
from pathlib import Path

HELPERS = Path(__file__).with_name("walk.py").read_text(encoding="utf-8").split("older, backup, has_back =")[0]
exec(HELPERS)
older, new, backup = sys.argv[1:4]
HERE = Path(__file__).parent
DOWNLOADS = "/sdcard/Download"
FILES = "documentsui"
TICKET = "UniJIS-UTF16-H.pdf"
SAVED_ALL = "You saved the backup in the folder you chose"
SAVED_FILE = "You saved the file in the folder you chose"
STORE = """JSON.stringify(Object.fromEntries(['tabiki.lastBackup', 'tabiki.confirmedBackup', 'tabiki.lastBackupTrips'].map((key) => [key, localStorage.getItem(key)])))"""

def sh(command, limit=60): return adb("shell", command, limit=limit).strip()

def fail(why): show("fault"); raise SystemExit(why)

def page(expression):
    pid = sh(f"pidof {APP}").split(" ")[0]
    adb("forward", "tcp:9222", f"localabstract:webview_devtools_remote_{pid}")
    r = subprocess.run(["node", str(HERE / "page.mjs"), expression], capture_output=True, timeout=30)
    return (r.stdout + r.stderr[-300:]).decode("utf-8", "replace").strip()

def downloads(): return set(sh(f"ls -1 {DOWNLOADS}").splitlines())

def in_front(): return "".join(l for l in adb("shell", "dumpsys", "activity", "activities").splitlines() if "ResumedActivity" in l)

def wait_front(name, seconds=60):
    end = time.time() + seconds
    while time.time() < end:
        if name in in_front(): return
        time.sleep(0.5)
    fail(f"NOT IN FRONT: {name}")

def to_downloads():
    if not find("^Downloads$|^Files in Downloads", 4): tap("Show roots"); tap("^Downloads")
    time.sleep(1.5)

def choose(start):
    """Opens one file in the window of Android, and never by the search field."""
    if not find(start, 6): tap("Show roots"); tap("^Downloads")
    if not find(start, 15): fail(f"The file {start} is not in the list.")
    b = [b for t, b in words() if t.startswith(start)][-1]
    adb("shell", "input", "tap", str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))

def pull(name):
    target = OUT / name
    adb("pull", f"{DOWNLOADS}/{name}", str(target))
    if not target.is_file(): fail(f"The file {name} did not come from the phone.")
    return target

def cancel(button, answer, name):
    before = downloads(); notes = page(STORE)
    tap(button); wait_front(FILES); time.sleep(2); show(f"{name}-window-of-android")
    for _ in range(3):
        # The first Back can close only the keyboard.
        if FILES not in in_front(): break
        back()
    need(answer)
    if downloads() != before: fail("A cancelled save left a file.")
    if page(STORE) != notes: fail("A cancelled save changed the date.")
    print("OK   Cancel left no file and no new date")

def save(button, answer, name):
    before = downloads()
    tap(button); wait_front(FILES); to_downloads(); show(f"{name}-in-downloads")
    tap("^Save$"); wait_front(APP); need(answer, 60); show(f"{name}-saved")
    added = downloads() - before
    if len(added) != 1: fail(f"The phone has not one new file, but: {sorted(added)}")
    file = pull(added.pop())
    print("OK   New file:", file.name, file.stat().st_size, "bytes, sha256", hashlib.sha256(file.read_bytes()).hexdigest())
    return file

def check_zip(file):
    made, ours = zipfile.ZipFile(file), zipfile.ZipFile(backup)
    if made.testzip(): fail("The ZIP file is damaged.")
    manifest = json.loads(made.read("manifest.json"))
    for name, digest in manifest["checksums"].items():
        if hashlib.sha256(made.read(name)).hexdigest() != digest: fail(f"The checksum of {name} is wrong.")
    if manifest["left_out"] != {"trips": [], "files": []}: fail(f"The backup left something out: {manifest['left_out']}")
    old_pdf, new_pdf = ([z.read(n) for n in z.namelist() if n.endswith(".pdf")] for z in (ours, made))
    if old_pdf != new_pdf or len(new_pdf) != 1: fail("The ticket in the backup is not the same.")
    records = "portugal-sample.trkip/records.json"
    a, b = json.loads(ours.read(records)), json.loads(made.read(records))
    print("     records:", {k: len(v) for k, v in b.items() if isinstance(v, list)})
    different = [k for k in sorted(a.keys() | b.keys()) if a.get(k) != b.get(k)]
    print("     parts that differ from the first backup:", different or "none")
    # An open trip gets more routes from the app. Every older one must stay.
    if set(different) - {"routes"}: fail(f"The backup changed: {different}")
    if any(route not in b["routes"] for route in a["routes"]): fail("The backup lost a route.")
    print("OK   The ZIP file is whole, with its trip and its ticket")
    return new_pdf[0]

print(adb("root")); time.sleep(3); adb("wait-for-device")
sh("cmd uimode night no")
print(adb("push", backup, f"{DOWNLOADS}/tabiki-backup.zip"))

print("### The older app gets a trip"); print(adb("install", older, limit=120))
start(); need("No trips yet", 90); tap("^Open the backup$"); choose("tabiki-backup"); need("All numbers are equal", 60)

print("### The new app over the older one")
answer = adb("install", "-r", new, limit=120); print(answer)
if "Success" not in answer: raise SystemExit("Android refused the new app.")
print(re.findall(r"version(?:Code|Name)=\S+", adb("shell", "dumpsys", "package", APP))[:2])
adb("logcat", "-c")
start(); need("Portugal Sample", 90); tap("^Settings$"); need("^No backup on this device yet"); show("settings-before")

print("### Back up everything")
cancel("^Back up everything$", "^No backup was saved", "cancel")
need("^No backup on this device yet")
whole = save("^Back up everything$", SAVED_ALL, "backup")
need("^Last backup on this device"); ticket = check_zip(whole)
start(); tap("^Settings$", 90); need("^Last backup on this device"); print("OK   The date is still there after a new start"); show("settings-after")
notes = page(STORE)

print("### Back up first, on the question before a trip goes")
tap("^Trips$"); tap("Portugal Sample .*Europe", 90); need("^Day 1 "); tap("^Edit Portugal Sample"); time.sleep(3)
# The keyboard moves the buttons of this form. So the page itself opens the question, and only the button of the test gets a real tap.
print("question:", page("(() => { const button = [...document.querySelectorAll('[role=dialog] button, dialog button')].find((one) => one.textContent.trim() === 'Delete trip'); button?.click(); return !!button })()"))
if "mInputShown=true" in adb("shell", "dumpsys", "input_method"): back()
need("^Back up first$", 30)
check_zip(save("^Back up first$", SAVED_ALL, "one-trip"))
need("^Delete trip$"); need("^Keep trip$"); print("OK   The trip is still here, and the person can choose")

print("### Download at a ticket")
start(); tap("Portugal Sample .*Europe", 90); need("^Day 1 "); tap("^Bookings"); tap("^Flight to Lisbon"); time.sleep(2)
sh("input swipe 540 1800 540 700 300"); tap("Open UniJIS"); need("^1 of 1$", 60)
if save("^Download", SAVED_FILE, "ticket").read_bytes() != ticket: fail("The saved ticket is not the same.")
print("OK   The saved ticket has the same bytes")
if page(STORE) != notes: fail("A file or one trip changed the date of the full backup.")
print("OK   The date of the full backup did not change")

print("### A fresh start opens the file that build 8 saved")
adb("shell", "pm", "clear", APP); sh(f"rm {DOWNLOADS}/tabiki-backup.zip")
start(); need("No trips yet", 90); show("fresh-start")
tap("^Open the backup$"); choose(whole.name); need("All numbers are equal", 60); show("fresh-start-with-the-trip")
start(); tap("Portugal Sample .*Europe", 90); need("^Day 1 "); show("trip-from-the-saved-file")
tap("^Bookings"); tap("^Flight to Lisbon"); time.sleep(2)
sh("input swipe 540 1800 540 700 300"); tap("Open UniJIS"); need("^1 of 1$", 60); show("ticket-from-the-saved-file")

print("### The log of the phone")
log = adb("logcat", "-d", "-v", "time", raw=True, limit=60).decode("utf-8", "replace")
faults = [l for l in log.splitlines() if re.search(r"FATAL EXCEPTION|ANR in|RejectedExecution", l)]
for line in faults: print("LOG", line[:220])
if any(APP in line or "RejectedExecution" in line for line in faults) or re.search(rf"FATAL EXCEPTION[^\n]*\n[^\n]*Process: {re.escape(APP)}", log): raise SystemExit("The app stopped by itself.")
print("OK   No crash of the app")
print("DONE")
