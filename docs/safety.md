# Who can see a trip

Keep the group link and the backup file private. They give different access to a trip.

- **Anyone with the complete link** can read the plan and later updates without an account. They can forward the link.
- **A viewer without a signal** keeps the last copy. After the planner stops the link, Tabiki removes that copy only when the next check with a signal confirms the stop.
- **Anyone with a [manual backup](../src/domains/trip-data/adapters/backup-links.ts)** can read its trips, booking codes and tickets. A planner link in the backup can include the email address of the planner. The link opens later versions until the planner stops it. The file stays readable.
- **Someone with an unlocked phone** can read the trips and tickets on it. Lock the phone before you hand it to someone else.

## What the planner sends

The [shared copy](../src/domains/sharing/services/shared-copy.ts) includes dates, stops, places, times and booking details. The planner chooses whether to add booking codes, prices, notes and a name. The group sees whether a ticket exists. The file stays out.

The phone [draws 32 random bytes](../src/domains/sharing/services/share-lock.ts) with Web Crypto. HKDF makes a separate trip number and an AES-256-GCM key. The lock covers the trip number and version too.

The secret goes [after the number sign](../src/domains/sharing/link-address.ts) in the link. The [browser omits that part](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment) when it asks for the page. The [link page](../src/domains/sharing/views/OpenLinkView.vue) waits for a tap before it asks for the trip.

The [viewer](../src/domains/sharing/services/open-service.ts) checks a new copy before it replaces the old one. A damaged copy or an older version leaves the last good trip in place. A new phone has no earlier version to compare. A stop cannot recall a screenshot or a backup.

## What the host knows

Firebase sees the locked copy, its size, the trip and planner numbers, the version, the state, the time and the network address. The host also supplies the web app that opens the trip. A person must trust that code.

The [Firebase web key](https://firebase.google.com/docs/projects/api-keys) names the project. The [server rules](../firestore.rules) let a viewer read one copy without an account. They refuse lists. Only a planner on the host list can publish, and only the owner can change or stop that link.

Each update adds one to the version. A stop removes the body and leaves a record of the stop. A live copy can hold at most 900,000 bytes. The [emulator tests](../tests/share) check these rules without a live account.

The [free limits](hosting.md#free-limits) cover the whole project. Heavy traffic can delay updates for everyone. The [app](../src/domains/sharing/keep-following.ts) checks for changes when it opens, when a signal returns and every five minutes on screen.

## Files from other people

- The [import](../src/domains/trip-data/services/import-service.ts) reads trip files as text and checks dates, times and links between records. A ZIP file can take more space when it opens. [Check the size limits](https://github.com/Kiriketsuki/tabiki/issues/572) for single files, ZIP files, folders and pasted text before release.
- A [full backup](../src/domains/trip-data/adapters/backup-archive.ts) has separate rules. Tabiki checks names, file sizes, checksums and which booking owns each file. A checksum cannot tell you who made a backup. Restore only a file you trust.
- Another app can [offer a file](../src/app/phone-incoming.ts). You choose the booking or discard the file. Tabiki gives each [ticket](../src/domains/booking/services/AttachmentService.ts) a storage name and accepts up to 25 MB per new ticket.
- The [file list](../src/domains/booking/components/AttachmentList.vue) shows pictures and opens PDFs in the local viewer. It offers an email as a download. The app you choose then handles that file.

## The web page and the phone

The [page rules](../firebase.json) limit scripts and network connections. The [privacy page](../public/privacy.html) names the services that receive a map area or a search. The [offline worker](../src/shared/offline-files-worker.js) keeps the app available without a signal. The PDF viewer and the tickets use separate stores.

**Delete all trips** first tries to stop the links. If a link stays open, [Tabiki asks again](../src/app/components/DeleteAllTrips.vue). Choose **Keep my trips** to try again with a signal. If you continue, the group may still have access.

Tabiki removes local trips, bookings, tickets and saved maps. It [keeps settings](../src/shared/db/delete-traces.ts) and the app itself. Select **Sign out of sharing too** to remove the sign-in. A download or a copy on another device stays there.

Both apps show [local pages](../scripts/shell-pages.mjs) in a web view. The phone tests use debug builds. Before release, check the release builds for debug access, the picture in the app switcher and file access while the phone stays locked.

After you open a shared trip, the phone can include its link secret in a normal backup at Apple or Google. The [viewer](../src/domains/sharing/repositories/FollowedTripRepository.ts) keeps it in the trip database.

Someone with the unlocked iPhone and a trusted Mac can [read its log](https://support.apple.com/guide/console/log-messages-cnsl1012/1.1/mac/27). Apple can receive diagnostics if the owner [shares a report](https://support.apple.com/en-us/108971).

The virtual iPhone can miss log messages and the crash report of the app. [Check both on a real iPhone with the signed app](iphone-app.md#a-link-from-a-chat) before the file for Apple goes online.

- [Android](android-app.md) accepts tickets through the system file picker and share menu. Its [backup rules](../android/app/src/main/res/xml/backup_rules.xml) allow the database and its journal in an encrypted cloud backup. A direct transfer to another phone can include tickets.
- The [iPhone test app](iphone-app.md) accepts files through the system. It allows the trip database in iCloud and asks the phone to leave tickets and web data out. [Apple explains who can read the backup](https://support.apple.com/en-us/102651). The [iPhone release checklist](https://github.com/Kiriketsuki/tabiki/issues/13) requires a change to the privacy page before release.

## Who builds the app

A pull request can run its own code in a test. [GitHub limits access for a fork](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflows-in-forked-repositories). Use the sample trip for tests. Keep private files out of logs and pictures.

The [test app workflow](../.github/workflows/test-app.yml) starts by hand. The build requires `main`. Only the separate sign job uses the `test-app` environment. Another job puts a tested app behind the link, and it has no key. Check its branch rule at GitHub after any change to repository settings.

When you update kTemplate, keep the full commit numbers in `uses` for external actions and reusable workflows.

[Publishing](hosting.md), [releases](../.github/workflows/release.yml) and [issue branches](../.github/workflows/issue-branch-handler.yml) have separate jobs with their own rights. The [npm lock file](../package-lock.json) gives each package a version and a checksum. The owner compares the packages with the public list of known faults before each release.
