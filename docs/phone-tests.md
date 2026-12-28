# The tests on the virtual phones

GitHub starts a virtual Android phone and a virtual iPhone, puts the app on them and uses it. This page is for a person who changes the shell of an app or one of these tests.

A pull request that changes the shell starts these runs. They also run by hand. No phone runs on your own computer.

## The parts

| Android (`android-app.yml`) | What it does                                                                       | Time   |
| --------------------------- | ---------------------------------------------------------------------------------- | ------ |
| `walk`                      | Uses the app as a person does, updates it, and ends its page                       | 10 min |
| `database`                  | Kills the app 20 times, cuts the power 6 times, and looks for each trip and ticket | 13 min |
| `backup`                    | Copies the phone and restores it, also while the app saves                         | 10 min |
| `both`                      | Puts Tabiki and Tabiki Test on one phone, and looks if each keeps its own trip     | 4 min  |
| `flight`                    | Opens a trip, its saved map and a ticket without a signal, also after a restart    | 7 min  |

| iPhone (`iphone-app.yml`) | What it does                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| `stores`                  | Tests the stores of the browser and takes pictures of the app         |
| `database`                | Kills the app, switches the phone off, and lists what may go to Apple |
| `walk`                    | Opens a trip, its saved map and a ticket without the web              |
| `lost-page`               | Ends the page and looks if it comes back                              |

The complete iPhone run needs between 30 minutes and an hour, because some of its Macs are slow. The two sides share the rules in `tests/app/database`.

## Run one part alone

```
gh workflow run android-app.yml --ref <branch> -f part=walk
gh workflow run iphone-app.yml --ref <branch> -f part=lost-page
gh run download <run id>
```

The last line gets the pictures and the log of the phone. Look at the pictures also when the run is green. A green run can still show the wrong page.

## The traps

**The virtual phone itself can fail.** It ends, it freezes, or it never starts. If the scripts recognise such a fault, the part starts one time again on a new phone. A warning in the run names the reason. If the scripts do not recognise the fault, the test counts as failed and does not start again. `phone-result.sh` and `on-iphone.sh` decide this.

**Android has more than one way to draw.** With `swiftshader_indirect`, the phone is fast, but it ended when a form got its keyboard. So all parts use `lavapipe`. [Issue 470](https://github.com/Kiriketsuki/tabiki/issues/470) holds the tests of both ways.

**The keyboard takes the back button.** An open keyboard takes the first press, also while it closes. Use `closeKeyboard` in `android.ts` before a press.

**The page is ready before the screen.** Playwright finds a button some seconds before the phone draws it. Wait before a picture. A map loads its pieces first, and its numbers come last.

**An iPhone is slow, and nobody can tap on it.** A start of the phone can need five minutes. A script in a copy of the app does the walk. Never let it wait for a fixed time. It must wait until the Mac says that it has its picture.

**An iPhone can end its browser before the first page.** The app then loads the page again. If no page comes within two minutes, the test takes a new phone.

**WebKit changes the backup after 24 hours.** In the first day, it keeps its own folders out of the copy at Apple. After that, it puts them back. A test on a new phone does not show this. So `iphone-backup.ts` makes the files look two days old. WebKit does not always react to this during the test. Then the test takes the notes of WebKit away itself, and looks if our own note still holds.

**A web view does not see everything.** Without the right `ACCESS_NETWORK_STATE`, the page on Android always believes that it has a signal. When an app behaves in a strange way, look at the rights in the manifest first. The web view can also miss a signal that goes in the second of its start. So use `startFlightMode` before you open the app.

**The page can end while the shell lives on.** After that, Playwright still shows the old page. Close the connection and make a new one, as `android-lost-page.ts` does.

## Rules

- A test uses only the made-up trip and made-up links. The logs and the pictures of the phones are public, and they can hold trip data.
- Give each limit a lot of time. A limit only stops a test that hangs.
- If a test is green on its first run, break the thing that it tests. The test must then fail.
- Say in the pull request what no phone showed. A virtual phone makes no real copy at Google or Apple, and a virtual iPhone has no flight mode.
