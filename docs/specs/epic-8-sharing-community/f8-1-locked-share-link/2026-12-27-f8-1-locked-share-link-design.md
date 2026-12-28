# F8.1 Locked Share Link

**Issue**: [#8](https://github.com/Kiriketsuki/tabiki/issues/8), with the host for [#7](https://github.com/Kiriketsuki/tabiki/issues/7)
**Epic**: 8 - Sharing & Community
**Date**: 2026-12-27
**Status**: Accepted on 27 December 2026. The last section lists the decisions.

## Goal

The planner publishes a trip and sends one link. The travel group opens the link and gets the latest version, with no account. The server stores a locked copy that it cannot read.

This design leaves out accounts for viewers, attachments, editing by the group and push messages.

## Summary

| Question | Answer                                                                                        |
| -------- | --------------------------------------------------------------------------------------------- |
| Host     | Firebase Hosting for the app and Firestore for the shared trips, on the free Spark plan       |
| Lock     | AES-256-GCM on the phone. The key is in the part of the link after `#`                        |
| Storage  | One share is one Firestore document, so one write replaces a whole version                    |
| Updates  | The viewer app asks for a newer version when it opens, when it returns and every five minutes |
| Control  | The planner signs in. Security rules check the sign-in. Viewers never sign in                 |
| Content  | Plan, places and times are always shared. Booking codes, costs and notes are off by default   |
| Moving   | A script copies the locked trips to another host. The links go on                             |

## Words

| Word        | Meaning                                                                           |
| ----------- | --------------------------------------------------------------------------------- |
| Planner     | The person who plans the trip and publishes it                                    |
| Viewer      | A person in the travel group who opens the link                                   |
| Host owner  | The person who owns the Firebase project. For now, this is also the planner       |
| Share       | One published trip in Firestore                                                   |
| Link secret | 32 random bytes in the link. The app makes the share id and the key from it       |
| Shared copy | The trip after the app removes everything that the planner left out               |
| Rules       | The Firestore security rules. Google checks each request from an app against them |

## 1. Host

The app uses only parts of Firebase that need no credit card. All limits come from the vendor pages on 27 December 2026.

| Need                    | Spark plan                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App files               | [10 GB of storage](https://firebase.google.com/docs/hosting/usage-quotas-pricing) and [360 MB of transfer a day](https://firebase.google.com/pricing)                   |
| Own headers and domain  | [Headers in `firebase.json`](https://firebase.google.com/docs/hosting/full-config) and [a custom domain with a certificate](https://firebase.google.com/pricing)        |
| Shared trips            | [1 GiB of storage, 50,000 reads and 20,000 writes a day, 10 GiB of transfer a month](https://firebase.google.com/docs/firestore/quotas)                                 |
| Sign-in with a password | [50,000 people a month](https://firebase.google.com/pricing)                                                                                                            |
| **Not on Spark**        | [Cloud Functions](https://firebase.google.com/pricing) and [Cloud Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)           |
| **Needs billing**       | [Automatic deletion](https://firebase.google.com/docs/firestore/quotas) and [Google's own export](https://firebase.google.com/docs/firestore/manage-data/export-import) |

- **Never link a billing account to the project.** That [moves the project to the paid plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). A budget alert does not stop the costs.
- **Firestore over the limit:** checks and publishing fail until [midnight Pacific time](https://firebase.google.com/docs/firestore/quotas). That is 15:00 or 16:00 in Singapore. Saved trips still work.
- **Hosting over the limit:** the site can go offline [until the next month](https://firebase.google.com/docs/hosting/usage-quotas-pricing). Installed apps still open and still get new versions of a trip.
- **Room:** the built app is 1.9 MB after compression. The daily transfer covers about 190 first visits.

### Address

The alpha runs at `tabiki.tetsuhiro.dev`. The beta runs at `tabiki.app`, which the owner buys.

The browser ties all trips on a phone to the address, so a new address starts empty. The planner makes a backup (issue #5) at the old address and restores it at the new one. The old address stays online until this is done.

The first link for the group goes out from `tabiki.app`. No viewer then has to move. Nobody uses the free `web.app` address of the project, because its trips would stay behind.

## 2. Lock

### The link

```
https://<address>/s#<link secret>
```

The link secret is 32 random bytes, which make 43 characters. The app uses HKDF-SHA-256 to make two values from it:

- the **share id**, 16 bytes in 32 hex characters, which is the name of the document
- the **content key**, 32 bytes, which never leaves the phone

The browser does not send the part after `#` to a server. It is not in the [request address](https://www.rfc-editor.org/rfc/rfc9110.html#section-7.1) and not in the [`Referer` header](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.1.3).

### The cipher

The app uses AES-256-GCM from the browser's own Web Crypto. It adds no crypto library.

- The app zips the trip text and then locks it. Each lock gets a new random 12-byte nonce. One byte with the format version and the nonce go in front of the locked bytes.
- The lock also covers a label with the format version, the share id and the version number. The label names no host.
- If the server changes or swaps the bytes, the unlock fails. The app then keeps the last good copy.

### Who sees what

| Who                                 | Sees                                                                         | Does not see                                     |
| ----------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------ |
| Google                              | Share id, size, version, times, network addresses and the planner's sign-in  | Trip name, dates, places, booking codes, the key |
| Chat app with end-to-end encryption | That a message exists                                                        | The link                                         |
| Chat app without it                 | The full link. Its operator can open the trip                                | Nothing. It can see everything                   |
| Link preview                        | A general Tabiki page with no trip name, because it asks the server for `/s` | The trip                                         |
| Map and place services              | The map area that a viewer looks at, as in the app today                     | The link and the rest of the trip                |

Three things changed from the old design:

- Google knows the planner's email address and sign-in times. It processes them [in the United States](https://firebase.google.com/support/privacy). The old server knew only the hash of a random key.
- Google sees which shares belong to the same planner, because each share holds the planner's random id. A viewer can see this id too, but not the email address.
- Google sees no number or size of attachments, because there are none.

As before, the server sees network addresses. Firebase Hosting keeps them for [a few months](https://firebase.google.com/support/privacy).

A preview service that runs the page code has the full link. So the page `/s` loads nothing by itself. It shows an **Open trip** button, and the app loads the trip after a tap.

### Limits of the lock

- Anyone who has the link can read the trip. The planner must send it only to the group.
- The host serves the app code. A person who takes over the Google account of the host owner can publish code that steals keys. The store apps in version 1 lower this risk, because their code ships inside the app.
- The server can withhold a new version. It cannot give an older version to a viewer who already has a newer one, because the app refuses a lower number.

## 3. Control

### Why the planner signs in

A rule sees only the sign-in, the request and stored documents. To check a publish code or a planner key, the app would have to store it in Firestore as plain text. So both are gone.

| Option                       | A stranger                         | A new phone                                       | Choice  |
| ---------------------------- | ---------------------------------- | ------------------------------------------------- | ------- |
| Publish code and planner key | Stays out, but Google holds both   | Needs the backup                                  | No      |
| Anonymous sign-in            | Can sign in too, so we need a list | Is a new person. The host owner must add it again | No      |
| Email and password           | Is not on the list                 | Signs in and is the same person                   | **Yes** |

The host owner does this once in the Firebase console:

1. Add a user with an email address and a long random password.
2. Add an empty document `planners/<user id>`.

The planner signs in once on the share screen. The app keeps the [refresh token](https://firebase.google.com/docs/auth/admin/manage-sessions), not the password. The Firebase web key in the app [is not a secret](https://firebase.google.com/docs/projects/api-keys).

### The rules

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    // Only the host owner can add a planner, in the Firebase console.
    function isPlanner() {
      return request.auth != null
        && exists(/databases/$(db)/documents/planners/$(request.auth.uid));
    }
    function isLive(d) {
      return d.keys().hasOnly(['owner', 'v', 'state', 'body'])
        && d.state == 'live'
        && d.body is bytes && d.body.size() <= 900000;
    }
    function isStopped(d) {
      return d.keys().hasOnly(['owner', 'v', 'state'])
        && d.state == 'stopped';
    }

    match /shares/{id} {
      allow get: if true;
      allow create: if isPlanner()
        && id.matches('[0-9a-f]{32}')
        && request.resource.data.owner == request.auth.uid
        && request.resource.data.v == 1
        && (isLive(request.resource.data) || isStopped(request.resource.data));
      allow update: if isPlanner()
        && resource.data.owner == request.auth.uid
        && request.resource.data.owner == request.auth.uid
        && resource.data.state == 'live'
        && request.resource.data.v == resource.data.v + 1
        && (isLive(request.resource.data) || isStopped(request.resource.data));
    }
  }
}
```

Firestore refuses everything that no rule allows:

| Attempt                                      | Why it fails                                                  |
| -------------------------------------------- | ------------------------------------------------------------- |
| A viewer writes                              | A viewer has no sign-in                                       |
| A second planner changes the share           | `owner` is another person                                     |
| Someone lists or counts shares               | The rules allow `get` but not `list`                          |
| Someone guesses a share                      | The id has 16 random bytes                                    |
| A stranger makes a share                     | The stranger is not in `planners`, and no app can write there |
| An old or a second phone overwrites a change | The version must be exactly one higher                        |
| Someone brings a stopped share back          | A stopped share accepts no write                              |

A share can start in the state `stopped`. A planner can stop a link while the first publish is still on its way. The stopped document then takes version 1, and the server refuses the late publish.

`tests/share/rules.test.ts` checks these rules on the Firestore emulator. The requests cover these attempts, the size limit and two publishes at the same time.

### Stop a link

**Stop sharing** replaces the document with `owner`, `v` and `state: stopped`. This removes the locked text, and the state is final. The document stays, so the viewer apps learn about the stop.

The phone keeps the tap until the server confirms the stop. Until then, the screen says "Not stopped yet. The group can still open the trip." The app tries again when the signal comes back, when the planner returns to the app and each minute.

**Make a new link** gives a stopped trip a new share. Use it when the link reached the wrong person. First stop the old link. The app shows the button only after the server confirms the stop, because an open link must stay visible to the planner. The new link opens nothing until the planner publishes. The group needs the new link.

A stop is done only when the server holds the stopped document. If no bytes of the link ever left the phone, the app needs no document.

If the planner deletes a shared trip, the app stops its link. The phone forgets the link only after the server confirms the stop.

**Delete all trips** in the settings is one act for all links. The app withdraws all that waits, stops each link and then deletes the trips. Until the end, no window can start a new act. If a link stays open, the app names the trip and asks again. Each other open window then starts again with an empty app.

A share has no end date, because automatic deletion needs billing. About 1,100 shares of the largest size fit into the free storage.

### Move to a new phone

| The planner has                | Result                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| The backup and the password    | Restore, sign in and publish the next version                                                           |
| Only the password and the link | Sign in and paste the link. The app can stop the share. A new plan then needs a new link                |
| A lost or stolen phone         | The host owner deletes the planner's document in `planners`. The lost phone cannot publish from then on |
| No password                    | The host owner sends a reset mail from the Firebase console                                             |

After a loss, change the password, wait one hour and add the document again. A new password ends the old sign-in [within one hour](https://firebase.google.com/docs/auth/admin/manage-sessions).

The backup from issue #5 holds the link secrets but not the sign-in. A person with the backup file can read each shared trip, but cannot change or stop it. The backup screen must say so. Neither secret goes into a `.trkip` export, the skill package, the shared copy or a log line.

## 4. Updates

### Publish

The planner taps **Publish changes**. The app does not publish while the planner edits. If the trip differs from the last published copy, the trip screen shows "Not published yet". With no signal, the app remembers the tap. It then sends the trip as it was at the last tap. It tries again at the start, when the signal comes back, when the planner returns to the app and each minute.

**The promise:** the group never gets more than the planner chose at the last tap.

The app can be open in two windows, and each window can wait for a slow network. So no window keeps a state of its own. All of it is in one row of the table `shares`:

- **One ticket for each act.** These acts take the next ticket number: publish, switch, stop, **Keep the newer version**, sign-out and delete. A trigger in the database does this for each delete of a trip. The number and the act change in one transaction.
- **The copy belongs to the tap.** The same transaction makes the copy and stores it, with the switches that the screen showed. The tap also names the planner on the screen. If another person signed in meanwhile, the app does nothing and shows the new name.
- **Work writes only with its own ticket.** If the row holds a newer number, the work ends and changes nothing.
- **The last look and the send are one step.** The app reads the row again after each renewal of the sign-in. It starts the request while it still locks out each other window. The ticket must still be the last one, the sign-in must be the one of the tap, and the trip must exist.
- **An error ends only its own sign-in.** An old answer never signs out a newer sign-in. Each sign-in has a random name of its own, because the server can give one refresh token to two sign-ins.
- **The version only goes up.** The row lists the bytes that left the phone, so the app knows its own bytes when they arrive late.

`tests/unit/domains/sharing/two-windows.test.ts` checks this with 4,000 random sequences. Each one has two windows and up to 12 acts, and each wait can end in any order.

- After a changed switch, a copy that waits stays on the phone. The planner then taps again.
- Each waiting publish holds the planner who tapped. Another sign-in never sends it. The screen names the address that must sign in, and the second planner can drop the publish.
- The check for lines that look like a code reads the exact copy that goes out. If it finds a new line, the app sends nothing and shows the line.
- A test day keeps the real plan outside the trip. If the test changed the plan, a tap on publish sends nothing, and the screen says why.
- After another phone published, this phone claims nothing about the content. The screen says "Another phone published the last version."

1. The app makes the shared copy and locks it with the next version number.
2. The app saves the locked bytes on the phone and sends them in one write.
3. Firestore replaces the whole document or changes nothing.

One document can hold 1 MiB. The rules allow 900,000 locked bytes, which leaves room for the other fields. The seven-day sample trip is 14 KB before the zip. If a trip is too large, the app says so before it sends anything.

If Firestore refuses the write, the app reads the share again:

- **The same bytes are there:** the earlier write arrived, but its answer did not. The publish is done.
- **A newer version is there:** the app shows "Another phone published a newer version". It asks before it replaces that version.
- **The planner stopped the share:** the app offers a new link.
- **Nothing changed:** the server does not accept this account. The app says "This account cannot publish trips" and asks for the account of a planner.

### Get a new version

The viewer app checks when:

- the app opens or returns to the front
- the phone gets a signal again
- five minutes pass while the app is on the screen
- the viewer taps **Check now**

A check asks only for the fields `v` and `state`. If `v` is higher, the app gets the whole document. It unlocks the text, checks it and replaces the old copy in one database transaction. A closed app does not check, because the design has no push messages.

### Cost for ten people

The estimate assumes that each person opens the app 20 times a day and keeps it open for one hour.

- Ten people send 320 checks a day. Each check is one read. This is 0.6 percent of the free reads.
- A new version costs one more read for each person. A publish costs one write and one read for the planner list.
- With 20 KB for one locked trip, ten new versions a day for ten people make 60 MB a month. This is under 1 percent of the free transfer.

A stranger can use up the 50,000 reads with requests for random ids. New versions then wait until the next reset. This design accepts that risk for a group of ten.

### Firebase code in the app

The sizes are for `firebase` 12.19.0 with Firestore and the sign-in, bundled with esbuild and compressed with gzip.

| Option         | Added download | Difference                                                                                     |
| -------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| Full package   | 166 KB         | Shows a change within seconds. Has its own offline store, which the app does not need          |
| Lite package   | 53 KB          | Reads and writes on request. Has no live updates                                               |
| Plain requests | About 1 KB     | Does the same as the lite package with `fetch` and four addresses. We maintain this small part |

**Use plain requests.** The app already has its own database and its own checks. The full package saves few reads, because a live connection costs [one read for each start and each change](https://firebase.google.com/docs/firestore/pricing).

- **Sign in:** [`accounts:signInWithPassword`](https://firebase.google.com/docs/reference/rest/auth), then `securetoken.googleapis.com/v1/token` for each new hour.
- **Check and get:** [`GET shares/{id}`](https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/get). A check adds a `mask` for `v` and `state`.
- **Make, publish and stop:** [`PATCH shares/{id}`](https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/patch) with all fields.

### No signal

The viewer reads the saved copy. The screen shows two times: "Published 14:05" and "Checked 14:10". The locked text holds the first time. A failed check changes nothing in the saved copy.

### When a link does not open

| Case                         | Message                           | Next step                                      |
| ---------------------------- | --------------------------------- | ---------------------------------------------- |
| The chat cut the link        | This link is not complete         | Copy the whole link and paste it on the page   |
| The share does not exist     | This trip is not online           | Ask the planner for a new link                 |
| The planner stopped the link | The planner stopped this link     | Ask the planner for a new link                 |
| Damaged bytes                | Tabiki cannot read this trip      | Ask the planner to publish it again            |
| Newer format                 | This trip needs a newer Tabiki    | Close all Tabiki pages and open the link again |
| No signal                    | There is no signal                | **Try again**                                  |
| The server is busy           | The server cannot answer now      | **Try again**                                  |
| No storage in this browser   | This browser cannot keep the trip | Open the link in Safari or Chrome              |

If the phone already has a copy, it opens that copy. Only a stop deletes it.

### Old copies

| Case                                    | Server answer         | Viewer app                                                            |
| --------------------------------------- | --------------------- | --------------------------------------------------------------------- |
| New version                             | Higher `v`            | Replaces the saved copy                                               |
| The planner stopped the link            | `state` is `stopped`  | Deletes the saved copy, then shows "The planner stopped this link"    |
| The share does not exist                | `404`                 | Keeps the saved copy and shows "This trip is not online"              |
| No free requests left, or another error | `429`, `403` or `5xx` | Keeps the saved copy and tries again at the next check                |
| Newer format than the app knows         | Higher `v`            | Keeps the saved copy and shows "Update Tabiki to see the new version" |

Only `stopped` deletes a copy. A mistake on the host or a deleted project never does.

A phone with no signal keeps its copy until the next check. The app cannot delete a screenshot or a copy that someone made.

### The iPhone case

Safari and an app on the iPhone home screen [do not share their data](https://webkit.org/tracking-prevention/). A link from a chat opens in the browser, not in the installed app. Safari also deletes the data of a site after [seven days without a visit](https://webkit.org/tracking-prevention/). The home screen app does not have this rule.

So the page `/s` shows a short hint on an iPhone:

1. Copy the link.
2. Add Tabiki to the home screen and open it.
3. Tap **Open a shared trip** and paste the link.

The hint appears only after the trip is open.

The viewer can also read the trip in Safari at once. The hint says that only the home screen app is safe for flight mode. The store apps in version 1 can open the link directly, which is work for issue #12.

## 5. Content

The app builds the shared copy from a fixed list of fields. It drops every field that is not on the list, because trip files can hold unknown extra fields.

| Content                                                                                  | Default | Switch            |
| ---------------------------------------------------------------------------------------- | ------- | ----------------- |
| Trip name, dates, destinations with `time_zone`, day titles, cities of a day             | Shared  | None              |
| Stops: name, type, time and length, place, address, category, booking mark and `skipped` | Shared  | None              |
| Map pins                                                                                 | Shared  | None              |
| Bookings: name, type, provider, status, dates, times, address, terminal, flight number   | Shared  | None              |
| A mark on each booking that has a code, when the planner leaves the code out             | Shared  | None              |
| Booking codes, seats, booking notes, special instructions and custom booking fields      | Off     | **Booking codes** |
| Costs of stops and bookings, and the budget                                              | Off     | **Costs**         |
| Notes of the trip, of a day and of a stop                                                | Off     | **Notes**         |
| Tickets, documents and photos                                                            | Not yet | None in the beta  |
| Trip tags, phone number, room, cabin, number of people and diet of a booking             | Never   | None              |
| `fixed`, offline map areas, place cache, link secrets, sign-in and unknown fields        | Never   | None              |

The defaults are safe because a booking code and a last name are often enough to change a flight.

- The [travel day design](../../epic-6-live-trip-mode/f6-2-travel-day/2026-12-27-f6-2-travel-day-design.md) adds `skipped`, `fixed` and `time_zone`. Without `skipped`, a viewer sees a skipped stop as the next stop. A viewer cannot move stops, so `fixed` stays out.
- The mark is the field `has_code`. It says only that a code exists. The viewer then sees "Booked. Your planner has the code." and knows whom to ask. With no mark, the viewer sees "Booked. No code saved."
- The field `has_ticket` says only that the planner has a file for the booking. It never holds a name, a number or the content of a file. The viewer then knows that a ticket exists and whom to ask.
- The planner can write a name for the group, up to 40 characters. It stands in the trip as `planner_name`, inside the locked copy. Today then says "Booked. Ana has the code." Without a name, the field is missing and the words stay "Your planner".
- With the costs off, the currency of the trip is `XXX`, the ISO code for "no currency", because a trip file needs one.
- **Notes** is off by default. People keep order numbers in their notes.
- With **Booking codes** off, the app replaces each known booking code in each shared text with `[code not shared]`. A known code is a `confirmation_code` of this trip with four characters or more. A stop or a booking whose id holds a code gets another id.
- The share screen looks for text that looks like a code. It reads the names of the trip, the days, the stops and the bookings, and with **Notes** on also the notes. It shows these lines and asks the planner before a publish. The app asks only once for each line.
- The app remembers the switches for each trip. A changed switch works from the next publish. It cannot take back what a viewer already saw.

### Attachments stay out of the beta

Files belong in Cloud Storage, and that needs the paid plan. Firestore can hold a file only in pieces of less than 1 MiB. A file of 25 MB makes about 28 documents, so a publish is no longer one write. Ten shares with 100 MB each fill the free storage.

The planner sends tickets in the group chat. The share screen says "Tabiki does not share files yet". The lock and the link can carry files later without a change to old shares.

## 6. Move to another host

The link holds our address and the link secret, and nothing from Firebase. The label of the lock also names no host. So each link and each locked trip works on any host.

The app reaches the server only through one small interface, `ShareStore`, with the functions `signIn`, `check`, `get` and `put`. A second host needs a second version of this file.

The host owner moves all shares in this order:

1. Deploy rules that refuse each write. Viewers can still read.
2. Run `scripts/export-shares`. It signs in as the host owner and writes `id`, `owner`, `v`, `state` and the locked text of each share to one JSON file. It costs one read for each share.
3. Import the file at the new host and make a sign-in for each planner there.
4. Publish an app version that asks the new host. Point `tabiki.app` to the new host if the app files move too.
5. Keep the old shares readable for 90 days. An app that nobody updated still shows its saved copy after that, because a missing share deletes nothing.

The export file holds the same locked text that Google has. Without a link, nobody can read it.

## Fit with the code

| Part                                   | Change                                                                                                                                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domains/sharing/`                 | New domain for the lock, the shared copy, `ShareStore`, publish, open and update                                                                                                       |
| `firebase.json` and `firestore.rules`  | The three headers from `vite.config.ts`, the path `/s` and the rules. `firebase.emulators.json` names the rules for the tests, so that no deploy sends them by accident                |
| Build settings                         | `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_API_KEY` name the server. Without them, the app has no sharing                                                                           |
| `scripts/export-shares`                | New script for the move to another host                                                                                                                                                |
| `trip-data/services/export-service.ts` | No change. Sharing builds its own `TripFolder` from the lists in section 5 and uses only `serializeFolder`                                                                             |
| `trip-data/services/import-service.ts` | The viewer uses the same parser, checks and replace statements                                                                                                                         |
| Database                               | Two new tables: `shares` for the planner and `followed_trips` for the viewer. They have no `CASCADE` link to `trips`, because a replace deletes the trip row first                     |
| Router                                 | New paths `/s` for the viewer and `/trips/<trip>/share` for the planner. The app removes the secret from the address bar after it saves the link. A **Copy link** button gives it back |

**Ids are global.** Stops and bookings use the id from the file as the primary key, and the trip id is its slug. The planner's own trip and its shared copy then collide on one phone. The viewer app gives the trip the id `shared-<share id>`. All other ids get this id as a prefix, and the links between them follow. The id holds no part of the trip name, because the host can log the address of the page.

A viewer cannot edit a followed trip. The lock is in the database: a trigger on each table refuses the change. More than 60 places in the app write to a trip, and the lock covers each of them. Only an update of the link opens the trip, and it closes the trip again in the same transaction. The app writes its own routes, so that table has no lock.

## 7. Tests with no Firebase account

GitHub runs the Firestore and sign-in emulators on its own machine. The project name `demo-tabiki` starts with `demo-`, so the tools [reach no real project](https://firebase.google.com/docs/emulator-suite/connect_firestore). The tests need no account and no secret.

```
npm run test:share
```

- The workflow installs [Java 25](https://firebase.google.com/docs/emulator-suite/install_and_configure), which the Firestore emulator needs.
- The tests use the same plain requests as the app. They add no Firebase test package.
- The emulator [does not enforce all limits](https://firebase.google.com/docs/emulator-suite/connect_firestore). So the rules and the app both check the size.
- Only the workflow that puts the app online holds a Firebase secret. It deploys the rules together with the app, after the tests pass.

## 8. Order of work

Each step is one pull request. Each test comes first and fails first.

| Step | Work                                                   | Test that proves it                                                                                                                                                                                                  |
| ---- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | Issue #7: the app is online at the alpha address       | A request to `/` and to `/s` returns the three headers from `vite.config.ts`                                                                                                                                         |
| 1    | Lock and unlock                                        | A round trip works. A wrong key, a changed byte, a wrong share id and a wrong version number all fail                                                                                                                |
| 2    | Shared copy with the three switches                    | The Portugal sample trip gives the right fields for each switch. An unknown field is gone. `skipped`, `time_zone` and the code mark are there                                                                        |
| 3    | Rules, sign-in and `ShareStore`                        | The table of attempts in section 3 fails on the emulator. The planner makes, publishes and stops a share. The stored bytes hold no readable trip text                                                                |
| 4    | Share screen, **Publish changes** and **Stop sharing** | The planner publishes the sample trip and gets a link. A lost answer does not publish twice. A second phone gets the question before it replaces a version. A stop never shows as done before the server confirms it |
| 5    | Open a link, read-only                                 | A second browser opens the link and shows the trip. The planner's own browser can open it too. No edit is possible                                                                                                   |
| 6    | Updates and no signal                                  | A change reaches the second browser. The trip still opens with the network off. The app refuses a lower version. A `404` and a `429` keep the copy                                                                   |
| 7    | A stop at the viewer and **New link**                  | The stopped copy disappears from the second browser. The old link shows the message                                                                                                                                  |
| 8    | Export script                                          | Export from one emulator and import into an empty one. The same link opens the same trip                                                                                                                             |
| 9    | New phone, after issue #5                              | A restored backup and a sign-in publish the next version. A pasted link can stop the share. The backup and a `.trkip` export hold no sign-in                                                                         |
| 10   | The app is online at `tabiki.app`                      | The planner restores the alpha backup there. A link from the new address opens on a second phone                                                                                                                     |

Steps 1, 2 and 3 do not depend on each other. Issue #3 must be done before step 6, because an update replaces a whole trip in the database. Step 10 comes before the first link for the group.

**Done when** an iPhone and an Android phone pass this list with the made-up trip:

1. Open the link in a chat app and install Tabiki.
2. See a change from the planner.
3. Open the trip in flight mode.
4. Lose the trip after the planner stops the link.

## Decisions

All decisions are from 27 December 2026.

| Topic                     | Decision                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------- |
| Host                      | Firebase Hosting for the app and Firestore for the shared trips, on the free Spark plan |
| Address                   | `tabiki.tetsuhiro.dev` for the alpha and `tabiki.app` for the beta                      |
| Default switches          | Booking codes, costs and notes are off until the planner turns them on                  |
| Saved copies after a stop | Each viewer app deletes its copy at the next check                                      |
| Planner sign-in           | One email address and password. Google sees the address. Viewers need no account        |
| Attachments               | Not in the beta. The group chat carries the tickets                                     |
| Place of the stored trips | Singapore. Nobody can change it later                                                   |
