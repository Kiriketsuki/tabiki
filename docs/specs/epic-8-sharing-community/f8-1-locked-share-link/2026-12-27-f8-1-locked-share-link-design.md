# F8.1 Locked Share Link

**Issue**: [#8](https://github.com/Kiriketsuki/tabiki/issues/8), with the host for [#7](https://github.com/Kiriketsuki/tabiki/issues/7)
**Epic**: 8 - Sharing & Community
**Date**: 2026-12-27
**Status**: Proposed. The owner still has to make the decisions in the last section.

## Goal

The planner publishes a trip and sends one link. The travel group opens the link and gets the latest version, with no account. The server stores a locked copy that it cannot read.

This design leaves out accounts, editing by the group and push messages.

## Summary

| Question | Answer                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------- |
| Host     | Cloudflare Workers for the app and for the shared trips, on the free plan                         |
| Lock     | AES-256-GCM on the phone. The key is in the part of the link after `#`                            |
| Updates  | The viewer app asks for a newer version when it opens, when it returns and every five minutes     |
| Control  | A secret planner key on the planner's phone. It moves to a new phone in the backup file           |
| Content  | Plan, places and times are always shared. Booking codes, costs and attachments are off by default |
| Limits   | 25 MB for one file and 100 MB for one share. Only a person with the publish code can make a share |

## Words

| Word         | Meaning                                                                       |
| ------------ | ----------------------------------------------------------------------------- |
| Planner      | The person who plans the trip and publishes it                                |
| Viewer       | A person in the travel group who opens the link                               |
| Share        | One published trip on the server                                              |
| Link secret  | 32 random bytes in the link. The app makes the share id and the key from it   |
| Planner key  | 32 random bytes that prove who owns the share. It is never in the link        |
| Publish code | A secret that the host owner sets. The server asks for it to make a new share |
| Shared copy  | The trip after the app removes everything that the planner left out           |
| File part    | One locked piece of an attachment, up to 4 MiB                                |

## 1. Host

The app needs a host that sends its own response headers. The shared trips need a small server and storage. One host for both keeps the app and the shared trips at one address. The browser then needs no cross-site rules.

All limits below come from the vendor pages on 27 December 2026.

| Need               | Cloudflare free plan                                                                                                              | Vercel Hobby plan                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| App files          | [Free, with no request limit](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)                   | [100 GB of transfer and 1,000,000 requests a month](https://vercel.com/docs/plans/hobby)                     |
| Own headers        | [Yes, in a `_headers` file](https://developers.cloudflare.com/workers/static-assets/headers/)                                     | [Yes, in `vercel.json`](https://vercel.com/docs/project-configuration/vercel-json)                           |
| Server requests    | [100,000 a day](https://developers.cloudflare.com/workers/platform/limits/)                                                       | [1,000,000 a month](https://vercel.com/docs/plans/hobby)                                                     |
| Storage for shares | [5 GB in Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)                                    | [1 GB in Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing)                                 |
| Storage operations | [5,000,000 rows read and 100,000 rows written a day](https://developers.cloudflare.com/durable-objects/platform/pricing/)         | [10,000 simple and 2,000 advanced operations a month](https://vercel.com/docs/vercel-blob/usage-and-pricing) |
| Largest request    | [100 MB](https://developers.cloudflare.com/workers/platform/limits/)                                                              | [4.5 MB through a function](https://vercel.com/docs/functions/limitations). Larger files go straight to Blob |
| Over the limit     | Sharing fails [until 00:00 UTC](https://developers.cloudflare.com/durable-objects/platform/pricing/). The app itself stays online | Blob access stops for [30 days](https://vercel.com/docs/vercel-blob/usage-and-pricing)                       |
| Terms              | No limit on the kind of use found on the pages above                                                                              | [Personal or non-commercial use only](https://vercel.com/legal/terms)                                        |

### What a group of ten people uses

The estimate assumes that each person opens the app 20 times a day and keeps it open for one hour.

- Each person sends 20 checks when the app opens and 12 checks while it is open. Ten people send 320 checks a day.
- On Cloudflare this is 0.3 percent of the daily limit.
- On Vercel this is 9,600 checks a month. If each check reads the store, the checks alone use 96 percent of the 10,000 simple operations. A cache lowers this number, but it also delays a new version.
- A full share of 100 MB fits 50 times into the Cloudflare storage and 10 times into the Vercel storage.

### Recommendation

**Use Cloudflare.** Vercel can host the app well, but its free storage is too tight for the shared trips. Over the limit, sharing stops for 30 days. Cloudflare holds the app and the shares on one free plan, and a daily limit resets the next day.

The design uses these Cloudflare parts:

- **Workers static assets** serve the app. A `/*` rule in `_headers` sends the three headers from `vite.config.ts`.
- **One Worker** answers only the paths under `/api/`. All other paths go to the app files and cost no server request.
- **One Durable Object for each share** stores the locked bytes in its own small SQLite database. A write is visible to the next read at once, so a stopped link stops immediately.

The design does not use two other Cloudflare stores:

- **R2** has 10 GB free, but it needs [a subscription through a checkout](https://developers.cloudflare.com/r2/get-started/). It becomes the next step if 5 GB is too small.
- **KV** can show an old value for [60 seconds or more](https://developers.cloudflare.com/kv/concepts/how-kv-works/). A stopped link can then still work for a while.

### Address

The browser ties all trips on a phone to the web address. A new address means an empty app. Use a custom domain from the first alpha, so that a later change of host keeps the address and the data.

A [`workers.dev` address](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) is free, but it belongs to Cloudflare. Cloudflare itself advises against it for production. A custom domain needs [an active zone on Cloudflare](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

## 2. Lock

### The link

```
https://<address>/s#<link secret>
```

The link secret is 32 random bytes, which make 43 characters. The app uses HKDF-SHA-256 to make two values from it:

- the **share id**, 16 bytes, which the server uses to find the share
- the **content key**, 32 bytes, which never leaves the phone

The browser does not send the part after `#` to a server. It is not in the [request address](https://www.rfc-editor.org/rfc/rfc9110.html#section-7.1) and not in the [`Referer` header](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.1.3).

### The cipher

The app uses AES-256-GCM from the browser's own Web Crypto. It adds no crypto library.

- The app zips the trip text and then locks it. Each attachment becomes one or more file parts, and the app locks each part.
- Each locked piece gets a new random 12-byte nonce. The nonce goes in front of the locked bytes.
- The lock also covers a label with the format version, the share id and the kind of piece. The label of the trip text holds the version number. The label of a file part holds its part id.
- If the server changes, swaps or mixes any piece, the unlock fails. The app then keeps the last good copy.

### Who sees what

| Who                                 | Sees                                                                                                               | Does not see                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Server                              | Share id, sizes, number of file parts, times of publishing and reading, network addresses, hash of the planner key | Trip name, dates, places, file names, the key |
| Chat app with end-to-end encryption | That a message exists                                                                                              | The link                                      |
| Chat app without it                 | The full link. Its operator can open the trip                                                                      | Nothing. It can see everything                |
| Link preview                        | A general Tabiki page with no trip name, because it asks the server for `/s`                                       | The trip                                      |
| Map and place services              | The map area that a viewer looks at, as in the app today                                                           | The link and the rest of the trip             |

A preview service that runs the page code has the full link. So the page `/s` loads nothing by itself. It shows an **Open trip** button, and the app loads the trip after a tap.

### Limits of the lock

- Anyone who has the link can read the trip. The planner must send it only to the group.
- The host serves the app code. A person who takes over the host account can publish code that steals keys. The lock protects the stored copy, not against a changed app. The store apps in version 1 lower this risk, because their code ships inside the app.
- The server can withhold a new version. It cannot give an older version to a viewer who already has a newer one, because the app refuses a lower number.

## 3. Updates

### Publish

The planner taps **Publish changes**. The app does not publish while the planner edits, so the group never sees a half-finished plan. If the trip differs from the last published copy, the trip screen shows "Not published yet".

1. The app makes the shared copy and locks it.
2. The app uploads the new file parts. It skips parts that the server already has.
3. The app uploads the locked trip text and the list of file parts that it needs.
4. The server replaces the text, raises the version by one and deletes the file parts that are not in the list. This is one step, so a viewer never gets half a version.

If the signal drops before step 3, the group keeps the old version. The next try continues with the missing parts. The server deletes file parts that no version uses after 24 hours.

### Get a new version

The viewer app sends its version number when:

- the app opens or returns to the front
- the phone gets a signal again
- five minutes pass while the app is on the screen
- the viewer taps **Check now**

The server answers "no change" or sends the new locked text. The app unlocks it, checks it and replaces the old copy in one database transaction. It then downloads the new files in the background and deletes files that the new version does not use.

A closed app does not check, because the design has no push messages.

### No signal

The viewer reads the saved copy. The screen shows two times: "Published 14:05" and "Checked 14:10". A failed check changes nothing in the saved copy.

### Old copies

| Case                                 | Server answer   | Viewer app                                                                   |
| ------------------------------------ | --------------- | ---------------------------------------------------------------------------- |
| New version                          | New locked text | Replaces the saved copy                                                      |
| The planner stopped the link         | `410 stopped`   | Deletes the saved copy and files, then shows "The planner stopped this link" |
| The share ended after 365 quiet days | `410 ended`     | Keeps the saved copy and stops the checks                                    |
| The server does not know the share   | `404`           | Keeps the saved copy and shows "This trip is not online"                     |
| Newer format than the app knows      | New locked text | Keeps the saved copy and shows "Update Tabiki to see the new version"        |

A phone with no signal keeps its copy until the next check. The app cannot delete a screenshot or a copy that someone made.

### The iPhone case

Safari and an app on the iPhone home screen [do not share their data](https://webkit.org/tracking-prevention/). A link from a chat opens in the browser, not in the installed app. Safari also deletes the data of a site after [seven days without a visit](https://webkit.org/tracking-prevention/). The home screen app does not have this rule.

So the page `/s` shows a short hint on an iPhone:

1. Copy the link.
2. Add Tabiki to the home screen and open it.
3. Tap **Open a shared trip** and paste the link.

The viewer can also read the trip in Safari at once. The hint says that only the home screen app is safe for flight mode. The store apps in version 1 can open the link directly, which is work for issue #12.

## 4. Control

### Prove ownership

The app makes the planner key when it makes the share. The key stays in the database on the planner's phone. The server stores only its SHA-256 hash.

Each publish and each stop sends the planner key over HTTPS. The link does not hold the planner key, and nobody can calculate it from the link. So a viewer can read the trip but cannot change it.

The planner key, the link secret and the publish code are secrets. They never go into a `.trkip` export, the skill package, the shared copy or a log line.

### Stop a link

**Stop sharing** deletes the locked text and all file parts at once. The server keeps a small note with the share id, the state `stopped` and the hash, so that nobody can use the id again.

**New link** stops the old link and makes a new share with new secrets. Use it when the link reached the wrong person. The group needs the new link.

If the planner deletes a shared trip, the app asks to stop the link first. With no signal, the app remembers the stop and sends it later.

### Move to a new phone

The backup from issue #5 includes the share secrets and the publish code. The planner restores the backup on the new phone and publishes from there.

- The backup file can open and stop every shared trip. The backup screen must say so.
- After the first publish, the app asks the planner to make a backup.
- Both phones can publish after the move. Each publish says which version it replaces. If the server has a newer one, the app shows "Another phone published a newer version" and asks before it replaces that version.

If the planner loses the phone and has no backup, nobody can stop that one link. It ends 365 days after the last publish. The host owner can also delete the storage of all shares.

## 5. Content

The app builds the shared copy from a fixed list of fields. It drops every field that is not on the list, because trip files can hold unknown extra fields.

| Content                                                                                | Default | Switch            |
| -------------------------------------------------------------------------------------- | ------- | ----------------- |
| Trip name, dates, destinations, day titles, trip and day notes                         | Shared  | None              |
| Stops: name, time, place, address, category and booking mark                           | Shared  | None              |
| Map pins                                                                               | Shared  | None              |
| Bookings: name, type, provider, status, dates, times, address, terminal, flight number | Shared  | None              |
| Booking codes, seats, booking notes, special instructions and custom booking fields    | Off     | **Booking codes** |
| Costs of stops and bookings, and the budget                                            | Off     | **Costs**         |
| Tickets, documents and photos                                                          | Off     | **Attachments**   |
| Offline map areas, place cache, share secrets and unknown fields                       | Never   | None              |

The defaults are safe because a booking code and a last name are often enough to change a flight.

- The share screen says that trip and day notes are always shared.
- **Attachments** opens a list of files with their sizes. The planner can clear any file. The screen says that a ticket often shows a booking code, also when **Booking codes** is off.
- A viewer sees "Not shared" where the planner left out a code. The viewer then knows whom to ask.
- The app remembers the switches for each trip. A changed switch works from the next publish. It cannot take back what a viewer already saw.

## 6. Limits

| Limit            | Value                           | Reason                                                                                                                                           |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| One attachment   | 25 MB                           | The app has this limit today in `AttachmentService.ts`                                                                                           |
| One file part    | 4 MiB before the lock           | One database value can hold [8 MB](https://developers.cloudflare.com/durable-objects/platform/limits/). A small part also survives a weak signal |
| Locked trip text | 4 MiB                           | The seven-day sample trip is 14 KB before the zip                                                                                                |
| One share        | 100 MB in total                 | 50 full shares fit into 5 GB                                                                                                                     |
| Life of a share  | 365 days after the last publish | Old shares free their storage. The server learns no trip date                                                                                    |

The server counts the bytes itself and refuses a share that is too large. The share screen shows the size before the upload starts.

### Keep strangers out

- **To make a share, the server asks for the publish code.** The host owner makes a random code and saves it as a Cloudflare secret. The planner types it once. Viewers never need it. The code is not in the public repository and not in the app files.
- To publish or stop, the server asks for the planner key.
- To read, a person needs the share id. An id has 16 random bytes, so nobody can guess it.
- The Worker checks the form of the id, the size and the secret before it stores a byte. A request for an unknown id stores nothing.
- If the publish code leaks, the host owner sets a new one. Existing shares keep working, because they use the planner key.

A stranger can still flood the server until the day has no requests left. The limit is 100,000. New versions then wait until 00:00 UTC. The app and all saved trips still work. This design accepts that risk for a group of ten.

## Server interface

All paths start with `/api/shares/{shareId}`.

| Request               | Needs                        | Result                                                                                  |
| --------------------- | ---------------------------- | --------------------------------------------------------------------------------------- |
| `POST /`              | Publish code and planner key | Makes an empty share. A repeat with the same planner key is safe                        |
| `PUT /parts/{partId}` | Planner key                  | Stores one file part                                                                    |
| `PUT /trip`           | Planner key and `If-Match`   | Replaces the text and the part list. Gives `412` if another version is already there    |
| `GET /trip`           | Share id                     | Sends the locked text with its version as `ETag`. Gives `304` for the same version      |
| `GET /parts/{partId}` | Share id                     | Sends one file part. Gives `404` for a replaced part, and the app then asks for `/trip` |
| `DELETE /`            | Planner key                  | Stops the share                                                                         |

Every answer has `Cache-Control: no-store`. The server never logs a header or a body.

The free plan gives a Worker [10 ms of processor time](https://developers.cloudflare.com/workers/platform/limits/) for each request. The Worker only checks the secret and passes the locked bytes on. Step 3 measures this on the real host with a 4 MiB part.

## Fit with the code

| Part                                   | Change                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/domains/sharing/`                 | New domain for the lock, the shared copy, publish, open and update                                                                                                 |
| `server/`                              | New Worker and Durable Object                                                                                                                                      |
| `trip-data/services/export-service.ts` | `exportTrip` builds a `TripFolder` and then writes text. Split out the first half, so that sharing can remove fields before the text exists                        |
| `trip-data/services/import-service.ts` | The viewer uses the same parser, checks and replace statements                                                                                                     |
| Database                               | Two new tables: `shares` for the planner and `followed_trips` for the viewer. They have no `CASCADE` link to `trips`, because a replace deletes the trip row first |
| Router                                 | New path `/s`. The app removes the secret from the address bar after it saves the link. A **Copy link** button gives it back                                       |

Two facts in the code shape the viewer side:

- **Ids are global.** Items, bookings and attachments use the id from the file as the primary key, and the trip id is its slug. The planner's own trip and its shared copy then collide on one phone. The viewer app gives the slug and all these ids a prefix from the share id. It also updates the links between them.
- **Attachments are not in the export.** The export holds only the file path. Sharing reads the bytes through `AttachmentService` and writes them on the other phone. That service uses `createWritable`, which Safari has [since version 26](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable#browser_compatibility). Step 8 tests this on an iPhone.

A viewer cannot edit a followed trip. The check sits in the code that writes trips, not only in the buttons.

## 7. Order of work

Each step is one pull request. Each test comes first and fails first.

| Step | Work                                                      | Test that proves it                                                                                                                                   |
| ---- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | Issue #7: the app is online at its final address          | A request to `/` and to `/s` returns the three headers from `vite.config.ts`                                                                          |
| 1    | Lock and unlock                                           | A round trip works. A wrong key, a changed byte, a swapped part and a wrong version number all fail                                                   |
| 2    | Shared copy with the three switches                       | The Portugal sample trip gives the right fields for each switch. An unknown field is gone. The locked bytes hold no readable trip text                |
| 3    | Server with make, publish, read and stop                  | The server refuses a wrong publish code, a wrong planner key, a share that is too large and an old version. An unknown id stores nothing              |
| 4    | Share screen and **Publish changes**                      | The planner publishes the sample trip and gets a link. A lost signal leaves the old version in place                                                  |
| 5    | Open a link, read-only                                    | A second browser opens the link and shows the trip. The planner's own browser can open it too. No edit is possible                                    |
| 6    | Updates and no signal                                     | A change reaches the second browser. The trip still opens with the network off. The app refuses a lower version                                       |
| 7    | **Stop sharing**, **New link** and the end after 365 days | The stopped copy disappears from the second browser. An ended copy stays. A test clock runs the 365 days                                              |
| 8    | Attachments                                               | A 25 MB file arrives with the same bytes. A broken upload continues. A cleared file is not on the server                                              |
| 9    | New phone, after issue #5                                 | A restored backup publishes the next version. An older backup gets the question before it replaces a newer version. A `.trkip` export holds no secret |

Steps 1, 2 and 3 do not depend on each other. Issue #3 must be done before step 6, because an update replaces a whole trip in the database.

The server tests run in the real Workers runtime on the computer, with no Cloudflare account. The repository uses Vitest 3.2. `@cloudflare/vitest-pool-workers` 0.12 fits that version, and the newer plugin needs Vitest 4.1.

**Done when** an iPhone and an Android phone pass this list with the made-up trip:

1. Open the link in a chat app and install Tabiki.
2. See a change from the planner.
3. Open the trip in flight mode.
4. Lose the trip after the planner stops the link.

## Decisions for the owner

| Decision                                | Recommended                                                                                        | Other option                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1. Host                                 | Cloudflare for the app and the shares                                                              | Vercel, with 1 GB of storage and a 30-day stop over the limit                                   |
| 2. Address                              | A custom domain, or a subdomain of a domain that the owner has. A new domain costs money each year | The free `workers.dev` address. A later move then empties the app on each phone                 |
| 3. Booking codes, costs and attachments | All three off until the planner turns them on                                                      | Booking codes on by default. This helps at a hotel desk, but a leaked link exposes the bookings |
| 4. Saved copies after **Stop sharing**  | The app deletes them at the next check                                                             | The viewers keep the last version. A stop then only blocks new readers                          |
