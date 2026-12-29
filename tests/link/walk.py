"""Installs the test app from its link with Firefox, as a person does. Taps by words."""
import os, re, subprocess, sys, time
from pathlib import Path

LINK = "https://github.com/Kiriketsuki/tabiki/releases/download/test-app/tabiki-test.apk"
APP = "app.tabiki.test"
FIREFOX = "org.mozilla.firefox"
OUT = Path("phone-check"); OUT.mkdir(exist_ok=True)
n = 0

def adb(*a, raw=False, limit=60):
    try:
        r = subprocess.run(["adb", *a], capture_output=True, timeout=limit)
    except subprocess.TimeoutExpired:
        return b"" if raw else ""
    return r.stdout if raw else (r.stdout + r.stderr).decode("utf-8", "replace")

def words():
    adb("shell", "rm", "-f", "/sdcard/s.xml")
    adb("shell", "uiautomator", "dump", "/sdcard/s.xml", limit=30)
    out = []
    for m in re.finditer(r"<node [^>]*>", adb("shell", "cat", "/sdcard/s.xml")):
        get = lambda k: (re.search(rf'\b{k}="([^"]*)"', m.group(0)) or [0, ""])[1]
        box = [int(v) for v in re.findall(r"\d+", get("bounds"))]
        text = get("text") or get("content-desc")
        if text and len(box) == 4 and box[3] > box[1]: out.append((text.replace("&#10;", " "), box))
    return out

def show(name):
    global n
    n += 1
    (OUT / f"{n:02}-{name}.png").write_bytes(adb("exec-out", "screencap", "-p", raw=True))
    print(f"\n== {name}")
    for text, _ in words(): print("   ", text[:170])
    sys.stdout.flush()

def find(pattern, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        for text, box in words():
            if re.search(pattern, text, re.I): return text, box
        time.sleep(0.5)
    return None

def tap(pattern, seconds=30, must=True):
    hit = find(pattern, seconds)
    if not hit:
        if must:
            show("fault"); raise SystemExit(f"NOT FOUND: {pattern}")
        return False
    text, b = hit
    adb("shell", "input", "tap", str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
    print("TAP", text[:80]); time.sleep(1.5); return True

def need(pattern, seconds=30):
    hit = find(pattern, seconds)
    if not hit: show("fault"); raise SystemExit(f"NOT THERE: {pattern}")
    print("OK  ", hit[0][:150])

def gone(pattern, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if not any(re.search(pattern, t, re.I) for t, _ in words()): return True
        time.sleep(1)
    return False

def flight_mode(state): adb("shell", "cmd", "connectivity", "airplane-mode", state)

def start():
    adb("shell", "am", "force-stop", APP)
    adb("shell", "am", "start", "-W", "-n", f"{APP}/app.tabiki.shell.MainActivity")

def back(): adb("shell", "input", "keyevent", "BACK"); time.sleep(1.5)

def front(): return APP in "".join(l for l in adb("shell", "dumpsys", "activity", "activities").splitlines() if "ResumedActivity" in l)

def scroll_to(pattern, turns=14):
    """The bar at the bottom starts at 2160, and the words must stand above it."""
    for _ in range(turns):
        hit = find(pattern, 2)
        if hit and hit[1][3] < 2150: return hit
        adb("shell", "input", "swipe", "540", "1700", "540", "900", "400"); time.sleep(1)
    show("fault"); raise SystemExit(f"NOT ON THE PAGE: {pattern}")

def bars(paper):
    # Android lists only a request for dark signs. An empty list means light signs.
    print("BARS on", paper, sorted(set(re.findall(r"apr=[A-Z_ ]*", adb("shell", "dumpsys", "window", APP)))))

def is_dark():
    raw = adb("exec-out", "screencap", raw=True)
    wide, high = (int.from_bytes(raw[i:i + 4], "little") for i in (0, 4))
    at = len(raw) - wide * high * 4 + (high // 2 * wide + wide - 8) * 4
    return sum(raw[at:at + 3]) < 240

def need_dark(name):
    show(name)
    if not is_dark(): raise SystemExit("The app forgot the setting Dark.")
    print("OK   The setting Dark is there")
    bars("dark paper")

def look_for_a_crash():
    """Prints each crash with the lines after it, and the reasons that Android kept for each end of the app."""
    log = adb("logcat", "-d", "-v", "threadtime", raw=True, limit=60).decode("utf-8", "replace")
    (OUT / "phone-log.txt").write_text(log, encoding="utf-8")
    lines, ours = log.splitlines(), False
    for at, line in enumerate(lines):
        if not re.search(r"FATAL EXCEPTION|ANR in |RejectedExecution|Fatal signal", line): continue
        near = lines[at:at + 14]
        # The names of the app and of its process stand in the first lines after the fault.
        mine = any(APP in one for one in near[:4])
        ours = ours or mine
        print("CRASH", "of Tabiki" if mine else "of another app")
        for one in near: print("LOG", one[:230])
    ends = adb("shell", "dumpsys", "activity", "exit-info", APP)
    (OUT / "ends-of-the-app.txt").write_text(ends, encoding="utf-8")
    for line in ends.splitlines():
        if re.search(r"reason=|timestamp=|description=", line): print("END", line.strip()[:230])
    if ours or re.search(r"reason=(4|5|6) ", ends): print("The app stopped by itself."); return True
    print("OK   No crash of the app in the log of the phone"); return False

def end_with(walk):
    """The log must also come when a step fails."""
    try:
        walk()
    finally:
        stopped = look_for_a_crash()
    if stopped: raise SystemExit("The app stopped by itself.")
    print("DONE")

older, backup, has_back = sys.argv[1], sys.argv[2], "yes" in sys.argv[3:]

def walk():
    adb("shell", "cmd", "uimode", "night", "no"); adb("logcat", "-G", "16M")
    adb("push", backup, "/sdcard/Download/tabiki-backup.zip")

    print("### The older app with a trip"); print(adb("install", older, limit=120))
    start(); need("No trips yet", 90)
    tap("^Open the backup$")
    if not find("tabiki-backup", 6): tap("Show roots"); tap("^Downloads")
    hit = [b for t, b in words() if t.startswith("tabiki-backup")]
    if not hit: show("fault"); raise SystemExit("The backup is not in the list.")
    b = hit[-1]; adb("shell", "input", "tap", str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
    need("All numbers are equal", 60); show("older-app-with-a-trip")
    if has_back:
        print("### The older app saves the map")
        tap("^Trips$"); tap("Portugal Sample .*Europe", 90); need("^Day 1 ")
        tap("^Find a place$"); tap("^Save map$"); time.sleep(3); tap("^Save map$"); need("^Map saved", 240)
        need("Ready for flight mode", 60); show("older-app-saved-the-map"); tap("^Close$")
    new = os.environ.get("NEW_APP", "")
    tap("^Settings$")
    if new:
        # Build 7 shows a date here, but it saves no file. The newer app must forget that date.
        tap("^Back up everything$"); need("^Last backup on this device", 60); show("older-app-shows-a-false-date")
    tap("^Dark$"); time.sleep(3); need_dark("older-app-in-dark")

    if new:
        # This app is not behind the link yet, so no browser can get it.
        print("### The new app over the older one"); answer = adb("install", "-r", new, limit=120); print(answer)
        if "Success" not in answer: raise SystemExit("Android refused the new app.")
    else:
        print("### Firefox")
        adb("shell", "pm", "grant", FIREFOX, "android.permission.POST_NOTIFICATIONS")
        adb("shell", "am", "start", "-n", f"{FIREFOX}/.App")
        # The welcome pages of a new Firefox. The phone at GitHub shows each of them slowly.
        quiet = 0
        while quiet < 3:
            page = words(); names = [t.lower() for t, _ in page]
            word = next((w for w in ("not now", "cancel", "skip", "continue") if w in names), None)
            quiet = 0 if word else quiet + 1
            if word: tap(f"^{word}$", 5, must=False)
            time.sleep(2)
        show("firefox-is-ready")
        adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", LINK, FIREFOX)
        need("Download file", 90); show("firefox-asks")
        tap("^Download$")
        for turn in range(4): show(f"after-the-download-{turn}")
        if not tap("^Open$|^OPEN$", 2, must=False):
            tap("More options|^Menu"); tap("^Downloads"); show("downloads"); tap("tabiki-test.*apk")
        time.sleep(3); show("android-asks")
        if tap("^Settings$", 5, must=False):
            show("allow"); tap("^Allow from this source"); time.sleep(3); show("back-from-the-switch")
        if not find("^(Update|Install)$", 8): tap("tabiki-test.*apk"); time.sleep(3)
        show("install-question"); tap("^(Update|Install)$"); need("App installed|App updated", 90); show("installed")
    print(re.findall(r"version(?:Code|Name)=\S+", adb("shell", "dumpsys", "package", APP))[:2])

    print("### The newer app keeps the trip")
    start() if new else tap("^Open$")
    need("Portugal Sample", 90); need_dark("newer-app")
    if new:
        tap("^Settings$"); need("^No backup on this device yet"); show("newer-app-forgets-the-false-date")
        if find("^Last backup on this device", 2): raise SystemExit("The newer app still shows the false date.")
    flight_mode("enable"); start()
    if has_back:
        need("No signal. Tabiki saves everything on this device", 60)
        came = gone("Loading the map", 90); time.sleep(3); show("list-in-flight-mode")
        print("OK   The map of the list comes without a signal" if came else "THE MAP OF THE LIST NEVER CAME")
    tap("Portugal Sample .*Europe", 90); need("^Day 1 ")
    if has_back:
        need("No signal. You see your saved map", 60); time.sleep(15)
        print("OK   The map from the older app is still saved")
    show("trip-in-flight-mode")
    tap("^Bookings"); tap("^Flight to Lisbon"); time.sleep(2)
    adb("shell", "input", "swipe", "540", "1800", "540", "700", "300"); tap("Open UniJIS"); need("^1 of 1$", 60); show("ticket-in-flight-mode")
    if has_back:
        print("### The back gesture")
        back(); need("Open UniJIS|Flight to Lisbon")
        for _ in range(4):
            # A slow phone needs some seconds for the list. One Back too much would leave the app.
            if find("^Your trips$", 10): break
            print("BACK from", [text[:40] for text, _ in words()][:4], "in front:", front(), "process:", adb("shell", "pidof", APP).strip()); back()
        need("^Your trips$"); print("in front:", front()); back(); print("in front after the last back:", front())
        if front(): raise SystemExit("The app did not go away.")
        print("### What Tabiki knows, without a signal")
        start(); tap("^Settings$", 90); scroll_to("What Tabiki knows about you"); tap("What Tabiki knows about you")
        need("Tabiki never sends a report by itself" if new else "In short"); show("what-tabiki-knows")
        # The list of words can leave out the first lines of the box, and the picture shows them.
        adb("shell", "uiautomator", "dump", "/sdcard/s.xml", limit=30)
        nodes = re.findall(r"<node [^>]*>", adb("shell", "cat", "/sdcard/s.xml"))
        near = next((i for i, one in enumerate(nodes) if "never sends a report" in one), 0)
        for one in nodes[max(0, near - 6):near + 2]: print("NODE", re.sub(r' (index|resource-id|package|checkable|checked|clickable|enabled|focusable|focused|scrollable|long-clickable|password|selected)="[^"]*"', "", one)[:400])
        (OUT / "privacy-page.xml").write_text("\n".join(nodes), encoding="utf-8")
        print("OK  ", scroll_to("^The backup of an Android phone")[0]); show("the-backup-of-the-phone")
        back(); need("^Settings$"); print("OK   The back gesture goes back to Settings")
    flight_mode("disable")
    if has_back:
        print("### The saved map")
        time.sleep(15); start(); tap("Portugal Sample .*Europe", 90); need("^Day 1 ")
        if not gone("without a signal\\.$", 60): raise SystemExit("The line about the signal stays.")
        print("OK   The line goes away with the signal")
        flight_mode("enable"); need("No signal. You see your saved map", 60)
        start(); tap("Portugal Sample .*Europe", 90); need("No signal. You see your saved map", 60)
        time.sleep(15); show("saved-map-in-flight-mode")
        flight_mode("disable")
        if not gone("You see your saved map", 90): raise SystemExit("The line about the saved map stays.")
        print("OK   The line about the saved map goes away with the signal"); show("signal-is-back")

    print("### The first start of a new person")
    adb("shell", "pm", "clear", APP); start(); need("No trips yet", 90); time.sleep(4); show("first-start")
    bars("light paper")
    if tap("made-up trip", 8, must=False):
        need("^Day 1 ", 90); time.sleep(4); show("made-up-trip")
        tap("Add to this trip"); tap("^Add a stop$|^Stop$"); time.sleep(4); show("form-of-a-stop")

end_with(walk)
