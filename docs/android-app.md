# The Android app

The Android app shows the same pages as the web app. [Capacitor](https://capacitorjs.com) puts them into a small shell in the folder `android`. The [plan](https://github.com/Kiriketsuki/tabiki/issues/12#issuecomment-8125547591) holds the reasons and the next steps.

**Today it is a test app. Do not put a real trip into it.** A new version can lose its data.

## Get the test app

1. Open **Actions**, then **Android App**, and tap **Run workflow**. Choose the branch.
2. The run takes some minutes. It builds the app and opens it on a virtual phone.
3. Download **tabiki-test-app** at the end of the run. It holds the file `app-debug.apk`.
4. Download **pictures** to see each step of the walk.

GitHub makes a new signing key for each run. So Android refuses a newer test app until you remove the old one. A fixed test key comes later.

## Where things are

| What                      | Where                                                                      |
| ------------------------- | -------------------------------------------------------------------------- |
| Name of the app           | `capacitor.config.ts`, and only there                                      |
| Version                   | `package.json`. The number of the run makes each build newer               |
| Android versions          | `android/variables.gradle`                                                 |
| Source of the packages    | `android/settings.gradle`. The mirror of Google comes before Maven Central |
| Icon and start picture    | `android/app/src/main/res`                                                 |
| Walk on the virtual phone | `tests/app/android.ts`                                                     |

`npx cap sync android` copies the built pages and the name into the shell. Git does not keep these copies.

## Rules

- The app asks only for the right to use the internet.
- Google saves no copy of the app data, because `allowBackup` is off. The owner decides about it in #12.
- A key never goes into this repository.
