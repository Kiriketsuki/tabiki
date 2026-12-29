# The tests on the virtual phones

GitHub starts a virtual Android phone and a virtual iPhone, puts the app on them and uses it. This page is for a person who changes the shell of an app or one of these tests.

When a draft changes the shell or its tests, GitHub builds and checks the package. GitHub starts the phones when the pull request is ready for review and on each later push. No phone runs on your own computer.

## The parts

| Android (`android-app.yml`) | What it does                                                                             | Time   |
| --------------------------- | ---------------------------------------------------------------------------------------- | ------ |
| `walk`                      | Uses the app as a person does, updates it, and ends its page                             | 10 min |
| `database`                  | Kills the app 20 times, cuts the power 6 times, and looks for each trip and ticket       | 13 min |
| `backup`                    | Copies the phone and restores it, also while the app saves                               | 10 min |
| `both`                      | Puts Tabiki and Tabiki Test on one phone, looks if each keeps its trip, and freezes apps | 4 min  |
| `flight`                    | Opens a trip, its saved map and a ticket without a signal, also after a restart          | 7 min  |
| `links`                     | Opens a shared trip from a chat and checks the phone log and a crash report              | 4 min  |

The Play bundle uses all Android parts and adds `pages` for a phone with 16 KB memory pages.

| iPhone (`iphone-app.yml`) | What it does                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| `stores`                  | Tests the stores of the browser and takes pictures of the app         |
| `database`                | Kills the app, switches the phone off, and lists what may go to Apple |
| `walk`                    | Opens a trip, its saved map and a ticket without the web              |
| `lost-page`               | Ends the page and looks if it comes back                              |
| `links`                   | Checks a chat tap, the trip, the logs and any crash report            |

The complete iPhone run needs between 30 minutes and an hour, because some of its Macs are slow. The two sides share the rules in `tests/app/database`.

## Checks for the stores

| Workflow             | What it checks                                                                         |
| -------------------- | -------------------------------------------------------------------------------------- |
| `play-bundle.yml`    | The bundle, then `walk`, `database`, `backup`, `both`, `flight` and `links` on Android |
| `play-bundle.yml`    | `pages` checks the start and an update on Android 16 with 16 KB memory pages           |
| `iphone-archive.yml` | The archive for a real iPhone, its privacy file, its name and its version              |
| `release-app.yml`    | Both store builds and all parts of the iPhone tests with the name of the store app     |

Both store builds compare the licences in the app with the pages and the native packages.
The release asks both phones to run all tests. A build without the phone checks gets no checksums in the report.
The iPhone tests need a separate build for the simulator. They use the same commit and version as the archive.
The job for `both` installs a local test app beside the packages from the bundle. Each one must show only its own trip.
Only the Android packages for the tests get a temporary signature. [The owner handles the store signatures](release-app.md).

## Run one part alone

Even on a draft, you can run one part by hand. Replace `<branch>` with your branch and choose one of the first three commands.

```
gh workflow run android-app.yml --ref <branch> -f part=walk
gh workflow run iphone-app.yml --ref <branch> -f part=lost-page
gh workflow run play-bundle.yml --ref <branch> -f part=pages
gh run download <run id>
```

The last line gets the pictures and the log of the phone. Look at the pictures also when the run is green. A green run can still show the wrong page.

For a shared trip, use `-f part=links` on either phone. This part reads the full log in memory and keeps only the pictures and the result. The [iPhone test](iphone-app.md#a-link-from-a-chat) uses a separate simulator. Its chat sends only a harmless marker.

## The traps

**The virtual phone itself can fail.** It ends, it freezes, or it never starts. If the scripts recognise such a fault, the part starts one time again on a new phone. A warning in the run names the reason. If the scripts do not recognise the fault, the test counts as failed and does not start again. `phone-result.sh` and `on-iphone.sh` decide this.

**Android has more than one way to draw.** With `swiftshader_indirect`, the phone is fast, but it ended when a form got its keyboard. So all parts use `lavapipe`. [Issue 470](https://github.com/Kiriketsuki/tabiki/issues/470) holds the tests of both ways.

**The keyboard takes the back button.** An open keyboard takes the first press, also while it closes. Use `closeKeyboard` in `android.ts` before a press.

**The page is ready before the screen.** Playwright finds a button some seconds before the phone draws it. Wait before a picture. A map loads its pieces first, and its numbers come last.

In Chromium without a screen, a picture of the whole page can lose a part of the map. Take the map with a `clip`, or use Firefox.

**An iPhone is slow, and nobody can tap on it.** A start of the phone can need five minutes. A script in a copy of the app does the walk. Never let it wait for a fixed time. It must wait until the Mac says that it has its picture.

**An iPhone can end its browser before the first page.** The app then loads the page again. If no page comes within two minutes, the test takes a new phone.

**WebKit changes the backup after 24 hours.** In the first day, it keeps its own folders out of the copy at Apple. After that, it puts them back. A test on a new phone does not show this. So `iphone-backup.ts` makes the files look two days old. WebKit does not always react to this during the test. Then the test takes the notes of WebKit away itself, and looks if our own note still holds.

**Android needs time to drop its last network.** The app needs the right `ACCESS_NETWORK_STATE` to see the change. Use `startFlightMode` before you open the app if the test needs a phone without a signal.

**The web view can miss a change as it starts.** The `flight` test cuts the signal before, during and after the start. It compares Android with `navigator.onLine` and the warning on the page. The test opens the trip and checks the saved streets before it loads the page again.

**Android App** adds a watch to `boot.js` and sets `SIGNAL_MARKS=yes`. The watch catches a warning before Playwright can see the screen. The Play bundle has no watch. Both builds run the same checks on the open page.

**A note in `localStorage` comes late to the disk.** The web view of Android writes several notes together, as [the source of Chromium](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/services/storage/dom_storage/local_storage_impl.cc) shows. The default delay is five seconds. A batch can reach the disk earlier or later. If the app closes before that, the older note comes back. The database has a save on the disk at once, so ask it when the answer must be right.

**Android can put its own window over the app.** One example is "Pixel Launcher isn't responding". It darkens the page below it, and it takes the taps. So take each picture with `takePicture` in `android-windows.ts`. It taps "Wait" for another app, and it fails at once when Android names our own app. A picture of a fault comes without it, so that the window stays visible.

**The page can end while the shell lives on.** After that, Playwright still shows the old page. Close the connection and make a new one, as `android-lost-page.ts` does.

**An open command can return too early.** If another app has just started Tabiki, `am start -W` returns before the process exists. Ask for the process more than one time.

**A shared file needs its right.** `am start` gives the right to read only for the address after `-d`, and not for the shared file in the extras.

**Two names can be the same.** A pin on the map has the name of its trip. Look for the trip inside `.field-journal`.

**A restart breaks the connection.** `adb reboot` ends with an error, although the phone restarts. Compare `boot_id` before and after it, and connect again.

**A copy of the phone needs a new installation.** `adb install -r` keeps the old data and restores nothing. So `android-backup.ts` first removes the app.

## When a run fails

1. Read the last line of the part. It says if the phone or the test failed.
2. If it was the test, compare the time of the fault with the log before you name a cause. Android leaves the file `phone-log.txt` and sometimes a picture with `fault` in its name. Some parts of the iPhone leave a `.log` file, and `phone-system.log` comes when the phone itself failed.
3. If a machine of GitHub failed, run the job again. Examples are a Mac that never came, or a package that did not load. The command `gh run rerun --job <databaseId>` repeats one job and the jobs that need it. The number comes from `gh run view <run id> --json jobs`. The choice `--failed` repeats all failed jobs, so it can start more Macs than you want.
4. Never add a wait before you know the cause. A wait can hide a fault of the app.

A new push to a pull request stops the older run of the same workflow for that pull request. A run by hand goes on. So wait for a result that you need, or collect your changes.

## An edit during an Android update

Run this check alone on a branch. It leaves the link to the test app alone.

```sh
gh workflow run android-app.yml --ref <branch> -f part=walk -f update=true
```

GitHub builds the [source of test build 7](https://github.com/Kiriketsuki/tabiki/actions/runs/52406946236) and the branch on one machine. Gradle gives both copies the same temporary signature.

The phone opens the sample backup in flight mode. It changes a stop and takes a PDF from another app. The check leaves the file without a booking. It gives the phone ten seconds to write the note before it stops Tabiki.

After the update, the note must name the file. The note cannot bring back the file. The check compares all 40 stops and their names. Only the original ticket can have a booking.

For two test builds with the same signature, start a fresh virtual Android 15 phone with the Google APIs image. Use Linux with the Android build tools and the packages from `npm ci`. Start with build 7 or later.

```sh
npx tsx tests/app/android-update.ts older.apk newer.apk
```

The check needs no web view debugger. It does not cover a stop before the note reaches the disk, a store update or the iPhone.

## The test app behind the link

[The Android app](android-app.md#make-a-new-test-app) says how to make a new build. People have it on their phones, so make one only when the owner of the project says so. Test the update too, because it must keep their trips.

The branch `test/409-install-the-test-app-with-firefox` holds the walk for that. It installs an older build, brings a trip into it, installs the new build over it and looks for the trip. After that, it starts the new build without any data.

1. Make the new build. It is a file of its run, and the link does not change.
2. Run `gh workflow run phone-check.yml --ref test/409-install-the-test-app-with-firefox -f branch=new:<run id>` with the number of that run. The walk puts the new build over the app behind the link. It also keeps the app behind the link as `older-app` for 14 days.
3. If the walk is good and the owner says yes, put the new build behind the link.
4. Start the walk once more, with `-f branch=<run id>` and the number of the run from step 2. It gets the new build with Firefox from the link, as a person does.

The text of the version names the last change of the pages. A change of the shell alone does not change it. The number of the build in the text of the release always changes.

## What nobody has tested

- A real phone of either kind, and an app with its key from a store.
- A real copy at Google or Apple, and a move to a new phone.
- "Open in Tabiki" on an iPhone.
- An iPhone that ends the page while the app is in the background.

## Rules

- A test uses only the made-up trip and made-up links. The logs and the pictures of the phones are public, and they can hold trip data.
- Give each limit a lot of time. A limit only stops a test that hangs.
- If a test is green on its first run, break the thing that it tests. The test must then fail.
- Say in the pull request what no phone showed. A virtual phone makes no real copy at Google or Apple, and a virtual iPhone has no flight mode.
