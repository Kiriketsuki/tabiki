# The iPhone app

The iPhone app shows the same pages as the web app, in the same way as the [Android app](android-app.md). Its shell is in the folder `ios`.

**The checks use a virtual iPhone.** The store build targets iPhones from iOS 16.4. An install on a real iPhone needs a signature.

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

The virtual iPhone has no Apple account. Only a temporary copy of the app registers `tabiki-check`. A small chat sends a harmless numbered marker through iOS. The simulator copy checks the whole marker. It then gives the complete HTTPS test link to the same handler as a real tap. The link comes from a temporary file inside that copy. The archive check rejects the test scheme.

The test uses the same server in memory as Android. It checks the database and the app switcher. It asks the simulator to keep debug messages and searches the whole log after the walk. It counts the messages before and after each tap. A missing message gives a warning. An empty log or a match for part of a secret fails the test.

The Mac ends a control process with the same signal as Tabiki. A report for this process alone says nothing about the app. The test checks each new crash file. It warns if the simulator gives no app report. It fails if a report for the app arrives but the test cannot read it or match it to the right process.

The Mac checks both addresses against the local site file with [the Apple tool `swcutil`](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links). The simulator cannot prove how iOS delivers or logs a real Universal Link.

Before the [Apple file](hosting.md#open-a-shared-trip-in-a-phone-app) goes online, use a [private test site](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.associated-domains) and a development profile. Add `?mode=developer` only to the test domain entries. On a real iPhone, turn on Associated Domains Development. Install the signed app. Tap both HTTPS addresses from Messages with a made-up trip. Check the cover, the whole link, the app switcher and the requests. Search the full live and saved logs, including debug messages, and any crash report for each part of the test secret. Keep the logs private. Stop if any part appears or either tap fails. Remove the test mode before release.

## The database

The app keeps the trips in an SQLite file of the phone, as the [Android app](android-app.md#the-database) does. `TripDatabasePlugin.swift` uses the SQLite of the iPhone. The check runs the same rules, kills the app 20 times, and switches the phone off 2 times.

`TripFilesPlugin.swift` keeps each ticket as a file, with the same rules as on Android.

The check cannot cut the power, because a virtual iPhone writes into the files of the Mac.

## Without a signal

The test `tests/app/iphone-walk.ts` saves the map of a trip. Then it opens the trip, the map and a Japanese ticket without the web, also after a restart of the phone. No tool can tap inside the app, so a script in a copy of the app does it. A virtual iPhone has no flight mode. So the page loses the right to use any web address, and it hears that there is no signal.

## Save a file

Tabiki checks the size of its private copy before it opens Files. Files confirms a save with one address.
[Apple describes the export](<https://developer.apple.com/documentation/uikit/uidocumentpickerdelegate/documentpicker(_:didpickdocumentat:)>) as a copy outside the app.
The address confirms the save. It gives the app no right to read the new file or check its size again.

The test opens Files and compares the trip and ticket in the private copy. It then ends the app and checks the next start.
A person still needs to try Save and Cancel in Files, also with a folder in the cloud.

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

## Before the first iPhone release

1. The privacy page changes first, see [issue 13](https://github.com/Kiriketsuki/tabiki/issues/13). The owner must approve the words about the iCloud copy.
2. Check the answers below against the build and the services it uses. Answer the questions in App Store Connect.
3. Check the rules for encryption in each country of sale. The owner must decide which answer applies.

### What the privacy file says

Xcode copies `ios/App/App/PrivacyInfo.xcprivacy` into the app. [Apple counts data a service can read and keeps beyond the request](https://developer.apple.com/app-store/app-privacy-details/).
The file names four kinds of data for the planner account. Each serves a function of the app. None serves ads or tracking.

- **Email address.** `signIn` in `src/domains/sharing/services/firebase-share-store.ts` sends the address to Firebase Authentication.
- **User ID.** `signIn` reads the account number. `writeShare` in the same file saves it as the owner of a shared trip.
- **Product interaction.** `put` and `writeShare` save the version and whether the planner still shares the trip.
- **Other data.** `signIn` sends the password. [Firebase](https://firebase.google.com/support/privacy) also keeps network addresses to prevent abuse.

The code in `firebase-share-store.ts` uses HTTPS requests. It adds no service for ads or measurements.
`share-lock.ts` locks the trip before `put` sends it. The server keeps the locked bytes. It gets no key and cannot read the trip.
The iPhone can include the trips in its own backup. The app maker cannot read that copy either.

Some requests work without a planner account. The map asks for areas in `use-map-core.ts` and `tile-download.ts`.
The search in `OverpassClient.ts` sends the map area and the search words or kind of place.
The request in `CurrencyService.ts` asks for the same rates for everyone.
The map area may be far from the phone. These calls never ask the phone for its location.
Before submission, check what each server keeps, including search terms and network addresses. Check the actual server in `VITE_PLACE_SERVER`.

The app checks the free space before it saves a file. It needs room for the private copy and the file in Files.
The privacy file gives [reason E174.1](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api) for that check. The number stays on the phone.
`TripFilesPlugin.swift` and `IncomingFilesPlugin.swift` read file sizes. They use neither a file date nor a call to `stat`.
`PageKeeper.swift` reads the clock with `Date()`. It never asks how long the phone has run.
Capacitor has its own privacy file in `node_modules/@capacitor/ios/Sources/Capacitor`.
Review the report from Xcode before you submit the app.

### What Tabiki locks

`src/domains/sharing/services/share-lock.ts` uses Web Crypto in the system web view. It uses HKDF with SHA-256 and AES-GCM with a 256-bit key.
The group needs the complete link to open its copy. The transport also uses HTTPS.
`src/domains/trip-data/adapters/backup-archive.ts` checks the files with SHA-256. That check does not lock the backup ZIP.

[Apple asks about encryption](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/) even when the operating system supplies it.
The build leaves [`ITSAppUsesNonExemptEncryption`](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption) out of `Info.plist`.
The value `NO` means no encryption or only exempt uses. The value `YES` means the app uses non-exempt encryption.
The owner must decide with [the questions from Apple](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/).
Apple may ask for documents and give a code for `ITSEncryptionExportComplianceCode`.

## The unsigned archive

**iPhone archive** builds Tabiki with Xcode 27 for a real iPhone. It keeps `Tabiki.xcarchive.zip`.
`tests/app/iphone-archive.py` checks the privacy file, name, version, build number and supported phones inside the archive.
The workflow checks the ARM code and stops if it finds a signature. The archive cannot go on a phone as it stands.
For a release, follow [the steps for the owner on a Mac](release-app.md#iphone-on-the-app-store).
