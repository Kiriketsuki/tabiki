# Hosting

Firebase Hosting serves Tabiki from the project `tabiki-app`, on the free Spark plan. The project has no billing account.

| Item            | Value                                                                   |
| --------------- | ----------------------------------------------------------------------- |
| Address         | `https://tabiki.tetsuhiro.dev`                                          |
| Firebase name   | `https://tabiki-app.web.app`                                            |
| Settings        | `firebase.json`                                                         |
| Workflow        | `.github/workflows/publish.yml`                                         |
| Switch          | The repository variable `PUBLISH_LIVE`                                  |
| Firestore place | `asia-southeast1`, for the share link later. No database exists so far. |

## How a merge gets online

1. A merge on `main` starts the `Publish` workflow.
2. The first job builds the app.
3. The second job signs in to Google and publishes the built app.

When `PUBLISH_LIVE` is `true`, the second job publishes to the live site. When it has another value or no value, the job publishes to the preview channel `main`. The live site does not change.

A pull request never starts this workflow.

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

The build reads the server for the share link from two settings:

| Setting                    | Value                                          |
| -------------------------- | ---------------------------------------------- |
| `VITE_FIREBASE_PROJECT_ID` | The name of the Firebase project               |
| `VITE_FIREBASE_API_KEY`    | The web key of the project. It is not a secret |

`publish.yml` does not set them yet. Until then, the share screen says that this version cannot share trips.

## Rules for shared trips

`firestore.rules` holds the rules for the shared trips. No workflow deploys them yet, and no database exists.

`firebase.emulators.json` starts the Firestore and the sign-in emulators for the tests. It is a separate file, so that a deploy with `firebase.json` can never send the rules by accident. Run the tests with Java 21 or later:

```bash
npm run test:share
```

The project name `demo-tabiki` reaches no real project. The tests need no account and no key.

## Free limits

| Limit            | Spark plan    | At the limit                        |
| ---------------- | ------------- | ----------------------------------- |
| Hosting storage  | 10 GB         | A new publish fails                 |
| Hosting transfer | 10 GB a month | The site stops until the next month |

Firestore allows 50,000 reads and 20,000 writes a day. Those limits matter when the share link arrives.

The [pricing page](https://firebase.google.com/pricing) gives the transfer limit as 360 MB a day. The [Hosting page](https://firebase.google.com/docs/hosting/usage-quotas-pricing) gives it as 10 GB a month. Plan with the lower number. One first visit loads less than 5 MB, so 360 MB covers about 70 first visits a day.

## DNS

The domain `tetsuhiro.dev` is at Porkbun. Tabiki uses one record:

| Type  | Name                   | Value                |
| ----- | ---------------------- | -------------------- |
| CNAME | `tabiki.tetsuhiro.dev` | `tabiki-app.web.app` |

Do not change the other records. They belong to other live sites.
