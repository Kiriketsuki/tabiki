# The Android app

The Android app shows the same pages as the web app. [Capacitor](https://capacitorjs.com) puts them into a small shell in the folder `android`. The [plan](https://github.com/Kiriketsuki/tabiki/issues/12#issuecomment-8125547591) holds the reasons and the next steps.

**Today it is a test app. Do not put a real trip into it.** A new version can lose its data.

## Get the test app

1. Open **Actions**, then **Android App**, and tap **Run workflow**. Choose the branch.
2. The run takes some minutes. It builds the app and opens it on a virtual phone.
3. Download **tabiki-test-app** at the end of the run. It holds the file `app-debug.apk`.
4. Download **pictures** to see each step of the walk.

GitHub makes a new signing key for each run. So Android refuses a newer test app until you remove the old one. A fixed test key comes later.

## The database

The app keeps the trips in an SQLite file of the phone. Android never clears that file by itself. The app brings its own SQLite, so each phone has the same version. `TripDatabasePlugin.java` knows only three commands: open, run one statement, delete. All rules of a save are in `src/shared/db`, and the web app uses the same ones.

Each run tests the database in three ways:

1. The rules in `tests/app/database/rules.ts` run on the virtual phone. The unit tests run them on the database of the web app too.
2. The test saves again and again. It kills the app 20 times at random moments, and it cuts the power of the phone 6 times. After each start, the trip must be whole, and no ready save may be gone.
3. The test kills the app 8 times during its very first start, while it makes its tables. The next start must work.

The run prints how many kills came inside a save. It fails when there were none, because it then proves nothing.

## The tickets

Each attached file is a normal file in the folder of the app. The part `TripFilesPlugin.java` gives a file its name only when all of it is on the disk. The kill test saves a ticket with each trip, and it looks for the whole file after each start.

## Where things are

| What                      | Where                                                                      |
| ------------------------- | -------------------------------------------------------------------------- |
| Name of the app           | `capacitor.config.ts`, and only there                                      |
| Version                   | `package.json`. The number of the run makes each build newer               |
| Android versions          | `android/variables.gradle`                                                 |
| Source of the packages    | `android/settings.gradle`. The mirror of Google comes before Maven Central |
| Icon and start picture    | `android/app/src/main/res`                                                 |
| Walk on the virtual phone | `tests/app/android.ts`                                                     |
| Test of the database      | `tests/app/android-database.ts`                                            |

`npx cap sync android` copies the built pages and the name into the shell. Git does not keep these copies.

## Rules

- The app asks only for the right to use the internet.
- Google saves no copy of the app data, because `allowBackup` is off. The owner decides about it in #12.
- A key never goes into this repository.
