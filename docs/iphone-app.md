# The iPhone app

The iPhone app shows the same pages as the web app, in the same way as the [Android app](android-app.md). Its shell is in the folder `ios`.

**Today it is a test app for a virtual iPhone.** It cannot go on a real iPhone, because that needs an account at Apple. The owner decides about it in #12.

## Start the check

1. Open **Actions**, then **iPhone App**, and tap **Run workflow**. Choose the branch.
2. A Mac at GitHub builds the app and starts a virtual iPhone.
3. The summary of the run shows a table with each store of the browser.
4. Download **iphone** to see the pictures and the logs.

## What the check does

The bridge keeps its log off in both phone apps. The walks on the virtual iPhone read the log of their test pages. The workflow keeps a copy named `Quiet.app` with the normal settings. It turns the log on only in `App.app` for those walks.

Tabiki keeps the map and the font maps of PDF tickets in stores of the browser. An iPhone app has no web address, so a store can fail there. The page in `tests/app/stores` writes into each store at its first start. It reads them again after a second start, and after a restart of the phone.

After that, the check opens Tabiki itself and takes a picture.

The virtual iPhone itself can fail, for example when it ends its browser before the first page. The run then says so, and the test starts one time again on a new phone. A test that fails on a good phone never starts again. `tests/app/on-iphone.sh` decides this.

## A link from a chat

SwiftUI gives a Universal Link to the app. It waits in memory until the page can show the cover. The page opens at `/s` without the secret. When the app leaves the screen, a plain sheet covers its window.

The virtual iPhone has no Apple account. Only a temporary copy of the app registers `tabiki-check`. A small chat app asks the system to open the whole link. The simulator changes only the scheme back to HTTPS. The check uses the same server in memory as Android. It checks the database, the phone log, the files of the app switcher and a crash report.

The Mac checks both addresses against the local site file with [the Apple tool `swcutil`](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links). The simulator cannot prove that Apple sends HTTPS links from the two sites to a signed app. Finish the [Apple step](hosting.md#open-a-shared-trip-in-a-phone-app) when the owner has an account.

## The database

The app keeps the trips in an SQLite file of the phone, as the [Android app](android-app.md#the-database) does. `TripDatabasePlugin.swift` uses the SQLite of the iPhone. The check runs the same rules, kills the app 20 times, and switches the phone off 2 times.

`TripFilesPlugin.swift` keeps each ticket as a file, with the same rules as on Android.

The check cannot cut the power, because a virtual iPhone writes into the files of the Mac.

## When the phone ends the page

An iPhone can end the page too, and `PageKeeper.swift` follows the same rule as on [Android](android-app.md#when-the-phone-ends-the-page). It also helps when no page was open yet. Capacitor alone then leaves the app white. After the third time within a minute, one sentence asks the person to open the app again.

## Which Mac

The check runs on `macos-26-intel` with Xcode 26.6 and a virtual iPhone with iOS 26. On 28 December 2026, GitHub had too few Macs with an Apple processor, and several jobs ended without one. [Capacitor 9 names Xcode 27](https://capacitorjs.com/docs/main/reference/support-policy), so a build for the store must use the machine `xcode-27`.

## Where things are

| What            | Where                                                                 |
| --------------- | --------------------------------------------------------------------- |
| Name of the app | `capacitor.config.ts`, and only there. The workflow gives it to Xcode |
| Version         | The latest Git tag, from `scripts/app-version.sh`                     |
| Icon            | `ios/App/App/Assets.xcassets`                                         |
| Check           | `tests/app/iphone.ts` and `tests/app/iphone-database.ts`              |

## The copy of the phone

An iPhone can copy its apps to the account of the person at Apple. The trips go into that copy. The tickets, the map, the sign-in and the settings stay out, as in the [Android app](android-app.md#the-copy-of-the-phone).

WebKit keeps the map, the sign-in and the settings in its own folders. It puts them back into the copy after 24 hours. So `PhoneBackupPlugin.swift` keeps the folders above them out at each start, and also when the app goes to the background. It names only the database as allowed, so a new folder stays out too. [Apple calls this value guidance for the system](https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup), and no guarantee.

[Apple holds the key of a normal iCloud backup](https://support.apple.com/en-us/102651), so Apple can open it. With Advanced Data Protection, only the devices of the person can. Settings says this on an iPhone.

An iPhone does not tell an app that its copy came back. So `PhoneBackupPlugin.swift` leaves a mark on each phone, and the copy leaves the mark out. Trips without a mark came from a copy, and then the list of trips names each missing ticket.

A virtual iPhone makes no copy at Apple. The test `tests/app/iphone-backup.ts` looks which files may go there. It also opens the app with trips and without the mark. Then it takes the notes off the folders of WebKit, as WebKit does it after a day, and starts the app again.
