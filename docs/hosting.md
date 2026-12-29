# Hosting

Firebase Hosting serves Tabiki from the project `tabiki-app`, on the free Spark plan. The project has no billing account.

| Item            | Value                                  |
| --------------- | -------------------------------------- |
| Address         | `https://tabiki.tetsuhiro.dev`         |
| Firebase name   | `https://tabiki-app.web.app`           |
| Settings        | `firebase.json`                        |
| Workflow        | `.github/workflows/publish.yml`        |
| Switch          | The repository variable `PUBLISH_LIVE` |
| Firestore place | `asia-southeast1`, for the share link  |

## How a merge gets online

1. A merge on `main` starts the `Publish` workflow.
2. The first job builds the app.
3. The second job signs in to Google and publishes the built app.

When `PUBLISH_LIVE` is `true`, the second job publishes to the live site. When it has another value or no value, the job publishes to the preview channel `main`. The live site does not change.

A pull request never starts this workflow.

A test on the live site must use `https://tabiki.tetsuhiro.dev`. The place server (Overpass) refuses all pages on `web.app`.

## Turn the live site on

First make sure that one `Publish` run on `main` passed. That run proves the sign-in on the preview channel. Then run:

```bash
gh variable set PUBLISH_LIVE --body true -R Kiriketsuki/tabiki && gh workflow run publish.yml --ref main -R Kiriketsuki/tabiki
```

To stop, set the variable to `false`. The live site then keeps its last version.

To publish again, start a new run. Do not use **Re-run jobs** on an old run, because it publishes the old code.

## Go back to an older version

1. Set `PUBLISH_LIVE` to `false`.
2. Open the release history in the Firebase console.
3. Select the older version and choose **Rollback**.

The service worker keeps the old app on a phone until the person closes all Tabiki tabs.

## An update and a quit of Firefox

A phone saves a new version in the background. The version takes over when all Tabiki tabs are closed, or when the person taps **Update**.

Firefox on a computer can lose the offline copy when a person quits it in the first seconds after such an update. At the next start without a signal, Firefox then shows its own error page. The trips stay on the device, and one start with a signal repairs it without a tap.

- **How often:** 3 of 258 quits failed at GitHub, 0 to 5 seconds after the update. Later than 30 seconds, 15 of 15 were good.
- **Where not:** Firefox on Android passed 16 of 16 rounds. Chrome and Safari do not have this fault in the tests.
- **Cause:** during its shutdown, Firefox does not save which worker is in use. It is a fault of Firefox.

So the new version must do no work while it takes over. `src/shared/offline-files-worker.js` deletes the old files only later, when the page asks for it. With work at that moment, 20 of 20 quits failed.

The test "two updates with a quit after each" in `app-update.spec.ts` can fail for this reason, and only in Firefox. A second try is then normal. If it fails often, look for new work in the `activate` event.

Issue #505 holds all numbers.

## Headers

`firebase.json` and `vite.config.ts` hold the same three security headers. The test `tests/unit/hosting/firebase-config.test.ts` fails when they differ.

The content policy names each service that the app uses. A browser stops data to any other address. When the app gets a new service, add its host to both files and to `tests/e2e/content-policy.spec.ts`. A redirect to another host needs that host too. A build with `VITE_PMTILES_URL` also needs the host of that map file.

| Files                             | Cache                                   |
| --------------------------------- | --------------------------------------- |
| `/assets/**`, with a hash in name | One year                                |
| All other files                   | The browser asks the server at each use |

App paths such as `/trips/portugal-sample` get `index.html`. A missing file in `/assets/` gets a 404, so that a browser never keeps a page in place of a script.

## Sign-in without a key

GitHub signs in through Workload Identity Federation. No key exists. The provider `tabiki-main` accepts a run only when all these points are true:

- The repository id is `1513381476`.
- The branch is `main`.
- The event is `push` or `workflow_dispatch`.
- The workflow is `publish.yml`.

The service account `tabiki-publisher` has one role in the project, `roles/firebasehosting.admin`. If the repository or the workflow gets a new name, change the condition of the provider.

## Settings for the share link

The build reads the server for the share link from two repository variables:

| Variable                   | Value                                          |
| -------------------------- | ---------------------------------------------- |
| `VITE_FIREBASE_PROJECT_ID` | The name of the Firebase project               |
| `VITE_FIREBASE_API_KEY`    | The web key of the project. It is not a secret |

`publish.yml` gives both to the build. If one is empty, the app has no share link.

A [Firebase web key](https://firebase.google.com/docs/projects/api-keys) names the project and gives no access to data. The rules decide who can read and write.

## The place search and the address for questions

The place search asks `overpass-api.de`, a server of FOSSGIS. Its [terms](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) count for the app:

- A phone sends at most 10 searches in a minute. The same search in the same area sends no second request. A phone cannot see the searches of other phones, so the app cannot hold the limit for all of them together.
- The results name OpenStreetMap and link to "Fix the map".
- The terms ask for an address where the server team can reach us.

| Variable            | Value                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `VITE_CONTACT`      | An email address. Settings then shows it below the version. If it is empty, no line shows   |
| `VITE_PLACE_SERVER` | The full address of another Overpass server. If it is empty, the app asks `overpass-api.de` |

The address in `VITE_CONTACT` is public on the web. Another place server also needs its host in the content policy, as "Headers" tells.

## The server for ways on foot

The line "Leave by" on the Today screen needs street routes. The app asks a route server only when the build has the variable `VITE_WALK_SERVER`. Today the variable is empty, so no request leaves the phone.

The server can be [Valhalla of FOSSGIS](https://github.com/valhalla/valhalla), with the address `https://valhalla1.openstreetmap.de/route`. Before you turn it on:

1. Read the [terms of FOSSGIS](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) and tell the Valhalla team about the app. Issue 278 holds the text.
2. Add the variable to the step "Build" in `publish.yml`.
3. Add the host to `vite.config.ts`, `firebase.json` and `tests/e2e/content-policy.spec.ts`.

The terms allow all phones together 10 requests in a minute. Each phone waits 6.5 seconds between two requests, but it cannot see the other phones. If the group of users grows, run an own server.

## Open a shared trip in a phone app

Both addresses need the same files. Keep the old address for links in old chats. The app takes only `/s` and `/s/`.

The owner decides when these files go online. Leave `PUBLISH_APP_LINKS` and `PUBLISH_APPLE_LINKS` empty until then. A normal build puts no file in `.well-known`.

Android needs all three store fingerprints first. After the owner says yes, set the repository variable `PUBLISH_APP_LINKS` to `true` and run `Publish`. The last job makes the files after it gets the site. The build archive leaves out hidden folders.

- **Android test app.** The script already has the public SHA-256 fingerprint of the [signed APK](https://github.com/Kiriketsuki/tabiki/releases/tag/test-app) for `app.tabiki.test`. To check a new one, run `apksigner verify --print-certs tabiki-test.apk` and compare the SHA-256 line with `scripts/app-links.mjs`.
- **Android store app.** In Google Play, open **App signing** for `app.tabiki`. Copy the SHA-256 fingerprint of each **app signing key certificate** into `PLAY_APP_SHA256`. Keep the colons and separate the fingerprints with commas. [Google Play](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en) gives new apps two certificates for Android 17 and later and one for older phones. The upload key signs a different file.
- **iPhone, once the owner has an Apple account.** Turn on **Associated Domains** for both app IDs and sign the apps with the new profiles. Put their ten-character App ID prefix in `APPLE_APP_ID_PREFIX`. This usually matches the team ID. Check the prefix in the signed `application-identifier`. First [check both HTTPS links and the phone log](iphone-app.md#a-link-from-a-chat) on a real iPhone. Only after that check passes and the owner agrees, set `PUBLISH_APPLE_LINKS` to `true` and run `Publish` again.

On **both** `tabiki.app` and `tabiki.tetsuhiro.dev`, check the following paths over HTTPS. Each file must give status 200 and `application/json` directly. A redirect or the HTML page breaks the check.

| Path                                      | What to check                                                      |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `/.well-known/assetlinks.json`            | The Android names and their public fingerprints                    |
| `/.well-known/apple-app-site-association` | The two Apple app IDs and the two paths, only after the Apple step |
| `/s`                                      | The cover still opens without the app                              |

To check Android, install the signed app. Run `adb shell pm verify-app-links --re-verify app.tabiki.test`. After a few minutes, `adb shell pm get-app-links app.tabiki.test` must say `verified` for both names.

See [Android App Links](https://developer.android.com/training/app-links/verify-applinks) and [Apple Universal Links](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links). A chat can keep the page in its own browser. Safari can also keep a link to the same site.

After a first visit on the web, tap the same chat link again. Or tap **Copy link** on the trip, then **Open a shared trip** in the app and paste it. Both ways find the same trip. The web copy stays in the browser.

After you open a shared trip, the phone can include its link secret in a normal backup at Apple or Google.

## Move to a new address

A browser ties all trips to the web address, so each person moves their own trips with a backup. The repository variable `VITE_NEW_ADDRESS` starts the move. While it is empty, nothing changes. `publish.yml` gives it to the build.

The builds of the phone apps get it too. A phone app never shows the move, because it keeps its own trips. A link from it has the new address.

Both addresses show the same build. The app compares its own address with the variable:

| Place                     | What the app does                                                                 |
| ------------------------- | --------------------------------------------------------------------------------- |
| The old address           | Says that Tabiki has a new home, leads to the backup and links to the new address |
| The old address, later    | Names each trip that the last backup does not hold as it is now                   |
| The new address           | Offers the restore while the device has no trip                                   |
| A group link, old address | Opens at the new address. The old address does not load the trip                  |
| A new group link          | Has the new address from the start                                                |

### Start the move

1. Connect the new address to the same Firebase project. Keep the old one.
2. Open the new address on a phone and make sure that it works.
3. Set the variable, with `https://` and with no slash at the end:

   ```bash
   gh variable set VITE_NEW_ADDRESS --body https://tabiki.app -R Kiriketsuki/tabiki
   ```

4. Run the `Publish` workflow. A wrong form of the address stops the build.
5. Move a made-up trip on a phone from the old address to the new one.
6. Check the [phone files](#open-a-shared-trip-in-a-phone-app) at both addresses when the owner turns them on.

### End the move

Keep the old address online for at least three months. A person who opens it later loses the way to their trips, so do not send it to the new address before that. A group link in a chat needs the old address too.

To stop the move, delete the variable and run the `Publish` workflow again. No trip changes.

The preview channel has an address of its own. It shows the notice of the old address while the variable has a value.

## Turn the share link on

Only the host owner does these steps, in this order. The strangers stay out at each point, because the rules come first. Use made-up trips until step 7 is done.

### 1. Send the rules

1. Open the `main` branch with the newest commit.
2. Check the rules first. This sends no rules, but it can turn on a Google API of the project:

   ```bash
   npx --yes firebase-tools@16.0.1 deploy --config firebase.emulators.json --only firestore:rules --project tabiki-app --dry-run
   ```

3. Run the same command without `--dry-run`.
4. Wait some minutes. New rules [do not work everywhere at once](https://firebase.google.com/docs/rules/manage-deploy).

These rules replace the rules in the console. Do not edit rules in the console.

### 2. Check that strangers stay out

```bash
DOCS="https://firestore.googleapis.com/v1/projects/tabiki-app/databases/(default)/documents"
ID=00000000000000000000000000000000
curl -s -o /dev/null -w "%{http_code}\n" "$DOCS/shares/$ID"
curl -s -o /dev/null -w "%{http_code}\n" "$DOCS/shares"
curl -s -o /dev/null -w "%{http_code}\n" "$DOCS/planners/$ID"
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH -H "Content-Type: application/json" -d '{"fields":{}}' "$DOCS/shares/$ID"
```

| Request            | Answer | Meaning                                         |
| ------------------ | ------ | ----------------------------------------------- |
| Read one share     | `404`  | Reading is open, and this share does not exist  |
| List all shares    | `403`  | Nobody can list the shares                      |
| Read a planner     | `403`  | Nobody can read who is a planner                |
| Write with no name | `403`  | Nobody can write without a sign-in as a planner |

If an answer differs, stop here.

### 3. Turn the email sign-in on

1. Open **Authentication** in the Firebase console.
2. Open the tab **Sign-in method**.
3. Turn on **Email/Password**. Leave **Email link** off.
4. Save.

### 4. Switch the public sign-up off

1. Open **Authentication**, then **Settings**, then **User actions**.
2. Turn off **Enable create (sign-up)** and **Enable delete**.
3. Leave the protection against email enumeration on.
4. Save.
5. Get the web key from **Project settings**, **General**, **Your apps**.
6. Try to make an account. Put the web key in place of `WEB_KEY`:

   ```bash
   curl -s -H "Content-Type: application/json" -d '{"email":"stranger@example.com","password":"made-up-password","returnSecureToken":true}' "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=WEB_KEY"
   ```

7. Make sure that the answer is an error.
8. Make sure that the list **Users** is empty. If the account exists, delete it and stop here.

The [Firebase guide](https://firebase.google.com/docs/auth/users) describes this switch. If the console does not show it, stop and decide first. The rules still refuse each account that has no document in `planners`.

### 5. Make two temporary accounts

1. Open **Authentication**, then **Users**, then **Add user**.
2. Add `planner-test@example.com` and `stranger-test@example.com`, each with a long random password.
3. Copy the **User UID** of `planner-test`.
4. Open **Firestore Database** and start the collection `planners`.
5. Use the copied UID as the document ID.
6. Add one field: `note`, type string, value `temporary`.
7. Do not add a document for `stranger-test`.

The rules only ask if the document exists. The field has no other use.

### 6. Test with a made-up trip

This build runs on your PC and uses the real project. The live site does not change.

```bash
VITE_FIREBASE_PROJECT_ID=tabiki-app VITE_FIREBASE_API_KEY=WEB_KEY npm run build
npm run preview -- --host 127.0.0.1
```

1. Import `tests/fixtures/portugal-sample` in the app.
2. Do the same in a private window. There, open `/trips/portugal-sample/share`, sign in as `stranger-test` and publish. The app must say "This account cannot publish trips", and `shares` must stay empty.
3. Close the private window.
4. In the normal window, open the same address, sign in as `planner-test` and publish. The screen must show a link.
5. Look at the document in `shares`. It must have only `owner`, `v`, `state` and `body`. You must not find a word of the trip in it.
6. Open the link in a private window with no sign-in. The trip must open, with no booking code.
7. Stop the link. In the document, `state` must be `stopped`, and `body` must be gone.
8. Open the link again. The page must say that the planner stopped it.

Steps 6 and 8 need the page for the link from step 5 of the [share link design](specs/epic-8-sharing-community/f8-1-locked-share-link/2026-12-27-f8-1-locked-share-link-design.md).

### 7. Delete the test data

1. Stop the preview.
2. Delete the test documents in `shares`.
3. Delete the document in `planners`.
4. Delete both accounts in **Authentication**, **Users**.
5. Delete the folder `dist`.

### 8. Add the real planner

1. Add the account of the planner in **Authentication**, **Users**.
2. Add the document `planners/{uid}` with the UID of this account, as in step 5 above.
3. Give the password to the planner in person. Never write the address, the UID or the password into the repository.

### 9. Turn it on for everybody

```bash
gh variable set VITE_FIREBASE_PROJECT_ID --body tabiki-app -R Kiriketsuki/tabiki
gh variable set VITE_FIREBASE_API_KEY --body WEB_KEY -R Kiriketsuki/tabiki
gh workflow run publish.yml --ref main -R Kiriketsuki/tabiki
```

Then open the live site, publish a made-up trip and stop its link.

### Turn it off again

| Goal                               | Step                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| One planner cannot publish         | Delete the document in `planners`                                                                                 |
| The app shows no share screen      | Delete both variables with `gh variable delete` and run `publish.yml`                                             |
| All links stop at once             | Send rules with `allow get: if false`. The viewers keep their saved copies                                        |
| One link stops without its planner | Delete its document in `shares`. The viewers keep their saved copies, because only a stopped share deletes a copy |

## Rules for shared trips

`firestore.rules` holds the rules for the shared trips. No workflow sends them. After each change of this file, do steps 1 and 2 above again.

`firebase.emulators.json` starts the Firestore and the sign-in emulators for the tests. It is a separate file, so that a deploy with `firebase.json` can never send the rules by accident. Run the tests with Java 21 or later:

```bash
npm run test:share
```

The project name `demo-tabiki` reaches no real project. The tests need no account and no key.

## Free limits

The whole group shares the free limits. A phone that already has the app can still open its saved trips without a signal.

| Service          | Free limit   | What a person sees                        |
| ---------------- | ------------ | ----------------------------------------- |
| Firestore reads  | 50,000 a day | The app cannot get a new copy of the trip |
| Firestore writes | 20,000 a day | The planner cannot update or stop a link  |
| Hosting transfer | 360 MB a day | A new visitor can lose access to the site |
| Hosting storage  | 10 GB        | The owner cannot publish a new version    |

[Firestore](https://firebase.google.com/docs/firestore/quotas) starts the daily count again around midnight Pacific time. If a stop fails, check the link again later.

The [price page](https://firebase.google.com/pricing) lists 360 MB a day. At about 5 MB for a first visit, plan for about 70 first visits a day.
The [Hosting guide](https://firebase.google.com/docs/hosting/usage-quotas-pricing) gives a limit of 10 GB a month. After a short grace period, the site can stop until the next month.

The owner can open the project in the Firebase console. Check **Usage** under **Firestore Database** for reads and writes, and under **Hosting** for transfer and storage.

## DNS

The domain `tetsuhiro.dev` is at Porkbun. Tabiki uses one record:

| Type  | Name                   | Value                |
| ----- | ---------------------- | -------------------- |
| CNAME | `tabiki.tetsuhiro.dev` | `tabiki-app.web.app` |

Do not change the other records. They belong to other live sites.
