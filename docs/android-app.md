# The Android app

The Android app shows the same pages as the web app. [Capacitor](https://capacitorjs.com) puts them into a small shell in the folder `android`. The [plan](https://github.com/Kiriketsuki/tabiki/issues/12#issuecomment-8125547591) holds the reasons and the next steps.

**The download gives you Tabiki Test.** Keep a backup of each trip. The web app, Tabiki Test and Tabiki each keep their own trips.

## Install the test app on a phone

1. Open this link on the phone: https://github.com/Kiriketsuki/tabiki/releases/download/test-app/tabiki-test.apk
2. Open the file. Android asks if your browser may install apps. Allow it.
3. Tap **Install**. Google can show a warning, because the app does not come from its store.
4. After that, take the right to install apps away from the browser again.

The link always gives the newest test app. Install it over the old one, and the trips stay.

The test app starts empty, and the trips in the web app stay where they are. To see your trips in the test app, make a backup in the settings of the web app. Then open its ZIP file in the test app.

The [first Google check](https://developer.android.com/developer-verification/guides/faq) covers some stores and leaves direct downloads out.
Google plans to extend the check in 2027. [The steps for Tabiki Test](release-app.md#the-free-account-for-tabiki-test) cover the free account and the existing name.

## Make a new test app

1. Open **Actions**, then **Test App**, and tap **Run workflow** on `main`.
2. The run builds the app, starts it on a virtual phone and signs it. It keeps the app as the file `tabiki-test`. The link does not change.
3. [Test the update](phone-tests.md#the-test-app-behind-the-link) over the app that stands behind the link.
4. Run **Test App** again. Write the number of the first run into the field. This run puts exactly the tested app behind the link.

The second run stops when the app is not newer than the one behind the link. Android refuses an app with a lower build number as an update. With an equal number, nobody could tell two builds apart. For a wanted step back, choose **older**. A phone with the newer app then keeps it.

Only this workflow can use the key, and only on `main`. The key is a secret of the environment `test-app`. The owner has a copy outside of this repository. Without this key, a new test app cannot replace the old one.

The workflow **Android App** makes another build for the checks of a pull request. It has a new key for each run, so never install it on a real phone.

## Two apps on one phone

By default, `npx cap sync android` selects Tabiki Test (`app.tabiki.test`). Only `TABIKI_APP=store npx cap sync android` selects Tabiki (`app.tabiki`).
Run the first command again to return to the test app.

Both phones and their tests read the name from `capacitor.config.ts`. A Gradle flavor would give Android a second place to choose the name.
The Java classes stay in `app.tabiki.shell`. Android gives each app its own files and database.

The check `tests/app/android-both.ts` opens both apps on one virtual phone. It gives the same sample trip a different name in each app.
It stops both apps and checks which trip each one shows after a new start.

## The bundle for Google Play

The workflow **Google Play bundle** makes `tabiki.aab` without a signature. The build number comes from the run.
The workflow gives the bundle to [bundletool](https://developer.android.com/tools/bundletool).
Only the packages for the virtual phone get a temporary signature. Each job removes its key before the phone starts.

The phone installs all parts for its screen, language and processor. The walk, the update, the database and the copy use these parts.
The flight test saves a map and opens it again after a restart without a signal.
Another phone installs a local build of Tabiki Test beside the packages from the bundle. Each app must show only its own trip.
The run also reports the size of the download for an ARM phone and the virtual phone.
The [walk on the virtual phone](https://github.com/Kiriketsuki/tabiki/actions/runs/52341424751) could read the page. The store app itself keeps debugging off.
No step changes the download of Tabiki Test.
For a release, follow [the steps for the owner](release-app.md#android-on-google-play).

Version 1 keeps R8 off. In [the size check](https://github.com/Kiriketsuki/tabiki/actions/runs/52374740752/job/161999767255), R8 cut the estimated ARM64 download from 8.64 MB to 6.12 MB.
No phone ran the smaller build. The owner chose the build that passed the phone checks. [Issue 604](https://github.com/Kiriketsuki/tabiki/issues/604) keeps the next tests for later.

### Rules for new phone apps on 28 December 2026

- [Android version](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en). Google asks for Android 16 (API 36) or later. Tabiki targets Android 17 (API 37).
  [Gradle](../android/variables.gradle) sets Android 8 (API 26) as the minimum. These tests use Android 15 and 16.
- [Memory pages of 16 KB](https://developer.android.com/guide/practices/page-sizes). Google requires support on 64-bit devices for apps that target Android 15 or later. SQLite brings its own native code.
  The check reads each 64-bit library with `readelf`. Each LOAD segment needs an alignment of at least 16 KB.
  The bundle must ask for `PAGE_ALIGNMENT_16K`. The tool `zipalign` checks the packages for both ARM and Intel.
- [64-bit code](https://developer.android.com/google/play/requirements/64-bit). Each 32-bit library needs a 64-bit copy for the same kind of processor. The check also looks for SQLite in `arm64-v8a` and `x86_64`.
- [Rights](https://support.google.com/googleplay/android-developer/answer/16558241?hl=en). Ask only for rights the app needs. Tabiki uses [two normal rights](https://developer.android.com/develop/connectivity/network-ops/connecting).
  It needs the internet for maps and shared trips. It reads the network state to tell you when the signal goes.
  AndroidX adds one private right for messages inside the app. The check reads the final list after all packages have added their rights.

An extra virtual phone checks that each memory page holds 16 KB. It opens the database and installs the same packages again over the app.
The virtual phones use Intel. A real ARM phone still needs a test.

## The database

The app keeps the trips in an SQLite file of the phone. Android never clears that file by itself. The app brings its own SQLite, so each phone has the same version. `TripDatabasePlugin.java` knows only three commands: open, run one statement, delete. All rules of a save are in `src/shared/db`, and the web app uses the same ones.

Each run tests the database in three ways:

1. The rules in `tests/app/database/rules.ts` run on the virtual phone. The unit tests run them on the database of the web app too.
2. The test saves again and again. It kills the app 20 times at random moments, and it cuts the power of the phone 6 times. After each start, the trip must be whole, and no ready save may be gone.
3. The test kills the app 8 times during its very first start, while it makes its tables. The next start must work.

The run prints how many kills came inside a save. It fails when there were none, because it then proves nothing.

## The tickets

Each attached file is a normal file in the folder of the app. The part `TripFilesPlugin.java` gives a file its name only when all of it is on the disk. The kill test saves a ticket with each trip, and it looks for the whole file after each start.

## A file from another app

A person can open or share a ticket in another app and choose Tabiki. PDF files, pictures and emails work. `IncomingFilesPlugin.java` copies the file at once, and Tabiki asks which booking gets it. Another app chooses the address of the file. So the part takes only the safe way between two apps, and it never opens a file of Tabiki itself.

## The copy of the phone

Android can copy the trips to the Google account of the person, about once in a night. `backup_rules.xml` says what goes where.

| Way                         | Trips               | Tickets |
| --------------------------- | ------------------- | ------- |
| Copy at Google              | Yes, only encrypted | No      |
| New phone by cable or Wi-Fi | Yes                 | Yes     |

- Google saves nothing of an app above 25 MB. 50 trips with 2000 stops need about 1 MB, and one ticket can have 25 MB. So no ticket goes there.
- The database holds booking codes and the secrets of shared links. So the phone needs a screen lock, which encrypts the copy. Android 8 cannot do that and makes no copy.
- The map, the sign-in and the settings stay out.

After a restore, the list of trips says that the trips are back. It also names each missing ticket. A person can open a backup file there, and the app takes only the missing tickets from it. A normal restore would also bring back the older trips. The file `TripBackupAgent.java` leaves a mark for that. The test `tests/app/android-backup.ts` makes a copy, removes the app and installs it again.

## A link from a chat

Android opens `LinkActivity` for the two [share addresses](hosting.md#open-a-shared-trip-in-a-phone-app). This short screen stays out of recent tasks. It gives the link to the app in memory and opens the normal screen without the address. The cover waits for **Open trip**. With a form open, finish writing first and tap **Open shared trip**.

The `links` check gives the virtual phone local approval for the debug app. It checks the two addresses and sends a VIEW intent. Only the server in memory answers. The check reads the database, all log buffers, recent tasks and the crash report of the test app. It keeps no copy of the log. The signed app still needs the check at both sites.

## The back button

The back button closes the top window in the same way as its own button, so a form asks before it drops words. With no window open, it goes one page back. From the list of trips, it leaves the app. `src/shared/top-part.ts` finds the top part, and `src/app/step-back.ts` uses the same rule in the browser.

## When the phone ends the page

Android can end the part of the app that draws the page. This happens when another app needs the memory. `PageKeeper.java` then opens the same page again. If the page goes two times within a minute, the first page of the app comes. After the third time, Android ends the app.

Some calls of the lost page can still wait in the phone. They come to a plugin after its screen closed. `WorkLine.java` refuses each late call, because an error there ends the whole app. Use `WorkLine` for each plugin that works outside the main thread. `WorkLineTest.java` checks it, and `android-lost-page.ts` sends late calls on a virtual phone.

Android can open a new screen before the old one closes. `ScreenLock.java` lets a file move or a database statement finish first. It then refuses work that still waits on the old screen. The new screen closes the old database connection before it opens its own. The camera waits until the app removes old photos. `ScreenLockTest.java` checks both orders of the screen change.

A form leaves a note while it holds words that nobody saved. After a lost page, the app finds the note and says that these words are gone. `src/shared/unsaved-words.ts` holds this rule, and it works on both phones.

## The signal

The web view can miss the loss of the last network while it starts.
The shell asks Android for the default network when a page starts and when the app returns.
For later changes it uses the notice from Android. A second check can still name the network that just went away.
The code in `PageSignal.java` tells the web view the answer with `setNetworkAvailable`. The app contacts no server for this check.

The trip uses its saved map when it has one. Without a signal, the map skips requests for missing streets.

When a phone switches from Wi-Fi to mobile data, the web view can briefly show “No signal”.
The [phone log](https://github.com/Kiriketsuki/tabiki/issues/587#issuecomment-8167887489) shows this change. Trips and saved changes stay safe.

## The bars of the phone

The clock and the signs follow the colours of the page, also when Settings has another choice than the phone. `src/app/phone-bars.ts` tells the phone. An older web view does not reach to the edges, so `PageColorPlugin.java` paints the colour of the page there.

## Where things are

| What                      | Where                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| Name of the app           | `capacitor.config.ts`, and only there                                                           |
| Version                   | The latest Git tag, from `scripts/app-version.sh`. The number of the run makes each build newer |
| Android versions          | `android/variables.gradle`                                                                      |
| Source of the packages    | `android/settings.gradle`. The mirror of Google comes before Maven Central                      |
| Icon and start picture    | `android/app/src/main/res`                                                                      |
| Walk on the virtual phone | `tests/app/android.ts`                                                                          |
| Test of the database      | `tests/app/android-database.ts`                                                                 |
| Start of a virtual phone  | `.github/actions/android-phone` and `tests/app/on-phone.sh`                                     |

`npx cap sync android` copies the built pages and the name into the shell. Git does not keep these copies.

## The virtual phones

[The tests on the virtual phones](phone-tests.md) says how to run one part alone, and which traps wait there.

GitHub runs six parts at the same time, and each part has its own new phone. They cover the walk, the database, the copy of the phone, the two apps, flight mode and links from a chat.

The virtual phone itself can end. The run then says "The virtual phone ended", and that part starts one time again on a new phone. A test that fails while the phone still runs never starts again. `tests/app/phone-result.sh` decides this.

## Rules

- The app asks for two rights: to use the internet, and to see if there is a signal. Android asks the person nothing for them.
- A key never goes into this repository.
- The real app gets the name `app.tabiki` and its own key.
