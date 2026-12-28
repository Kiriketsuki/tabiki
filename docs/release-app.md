# Give Tabiki to the first group

Only the owner can agree to a fee, make a key, sign a build or send it to a store.
Stop before each of these steps until the owner agrees. Keep all private keys and passwords off GitHub.

Use **Tabiki** on both stores. Check the identifier **`app.tabiki`** before the first upload. It stays with the app for life.
**Tabiki Test** has its own name, key, trips and download. Never use its key or replace its download.

## Start with the files at GitHub

For a check without a release, run **Release app** by hand. Use these files only for the check.
A version tag also starts the [public GitHub release](../.github/workflows/release.yml). Get the owner's approval before you push one.

1. Choose a release tag on the commit that passed review. A tag such as `v1.0.0` gives both apps version `1.0.0`.
2. Open the run of **Release app** for that tag. Check the commit, version, build number and all phone tests.
3. Download **tabiki-unsigned-android** and **tabiki-unsigned-iphone** within 14 days. Open the outer ZIP of each download.
4. Compare each file with the SHA-256 value in the run summary. Stop if a value differs.
   In PowerShell use `Get-FileHash tabiki.aab, Tabiki.xcarchive.zip`. On a Mac use `shasum -a 256 tabiki.aab Tabiki.xcarchive.zip`.
5. Keep the original files, their checksums and the run address with the release notes. Use a clean private folder on a computer you trust.

A new run gives both apps a new build number. A second try in the same run keeps the number.
Check the last number in each store before you sign. Never send the same number twice.

## Android on Google Play

1. Sign in to the [Play Console](https://play.google.com/console/). Set up two-step sign-in, finish the checks on the developer account and keep a way back in.
2. Create the app **Tabiki**. Choose **Internal testing**. Keep the default [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en). Google makes and keeps the app signing keys.
   The default gives Google three keys. Android 17 and later use two together. Earlier phones use the third.
3. Make a separate upload key on your computer once. In [Android Studio](https://developer.android.com/studio/publish/app-signing), open **Build**, then **Generate Signed Bundle or APK**.
   Choose **Android App Bundle**, **Next** and **Create new**. Save the keystore outside the project. Name the key `upload` and choose at least 25 years.
   Use RSA with at least 2048 bits. Finish the key, then cancel the build. The run already made the bundle.
4. Keep two encrypted copies of the keystore in separate places. Keep the alias and passwords in a password manager. Check that you can open a copy.
5. In a terminal, go to the folder with `tabiki.aab`. Use the [Java tools](https://developer.android.com/build/building-cmdline) below. Give the actual path of the keystore.
   Type the passwords only at the prompts. Check that the signature belongs to your upload certificate.

   ```sh
   jarsigner -keystore "/private/path/upload.jks" -signedjar tabiki-upload.aab tabiki.aab upload
   jarsigner -verify -verbose -certs tabiki-upload.aab
   ```

6. In **Internal testing**, make a release. Upload only `tabiki-upload.aab`. Check the name, version, build number, rights and warnings. Fill in the store forms.
7. Check the certificates on the **Play app signing** page. Google checks your upload signature, then signs the packages it sends to phones.
   Use the SHA-256 fingerprints of all three app signing certificates for the links that open Tabiki. Keep the upload certificate separate.
8. [Choose the testers](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en), review the release and start only the internal test. Give the group its invitation link.
9. On an Android phone, open that link with the invited Google account. Join the test and install **Tabiki** from Google Play. Do the checks below.

### If an Android key goes missing

- **Upload key.** If you lose the key or someone else may have it, stop uploads. Secure the account and check its recent releases.
  Make a new upload key on a trusted computer. Export its public certificate with `keytool -exportcert -rfc -keystore upload.jks -alias upload -file upload.pem`.
  The account owner opens **Play app signing**, then **Upload key certificate** and **Request upload key reset**.
  Give Google only the new public certificate. Wait for confirmation. The app signing keys stay the same, so people can still get updates.
- **App signing keys.** Google keeps these private keys. You need only the public certificates. Download them again from Play Console if you lose them.
  If a private key may have leaked, contact Google Play support at once. Check the [key upgrade options](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en).
  Older Android versions can still need an old key. Update the fingerprints for links and test upgrades on old and new phones.

## iPhone on the App Store

1. The privacy page changes first, see [issue 13](https://github.com/Kiriketsuki/tabiki/issues/13). The iPhone can include the trips in its backup.
2. Review the [data and encryption answers](iphone-app.md#before-the-first-iphone-release). Check how long the servers keep search words, map areas and network addresses.
   Check the actual place server before you fill in the privacy form.
   For [the export answer at Apple](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/), **the user decides**.
   Tabiki locks a shared trip with AES-GCM from the system through Web Crypto. It uses HTTPS and has no encryption algorithm of its own.
   The checksums on backup files do not lock a backup ZIP. Keep the ZIP private.
   In App Store Connect, open **App Information** for Tabiki. Under **App Encryption Documentation**, click **+** and answer the questions for this build.
   Give Apple any documents it asks for before review.
3. On a trusted Mac, use an Apple Account with two-factor sign-in. Join the Apple Developer Program. Check the recovery details and agreements.
4. [Register an explicit App ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/) for `app.tabiki`. Include **Associated Domains** for the links that open the app.
   Create **Tabiki** in App Store Connect with this ID. Check the team and the ID again before you upload.
5. In Xcode, open **Settings**, **Accounts** and the team. Use **Manage Certificates** to create an **Apple Distribution** certificate on that Mac.
   The private key stays in the keychain. Export the certificate with its private key as an encrypted `.p12` file. Keep two private copies and the password apart.
6. Open `Tabiki.xcarchive.zip` for inspection. It has no signature. To sign, use a clean copy of the same commit on the Mac.
   Use the same public build settings as the run. Use the same version and number. Follow the steps below from the root of the project.
7. Open the new archive in Xcode Organizer. Check the name, team, version and build number. Read the privacy report. Validate the app.
   Choose **Distribute App**, **Custom**, then **App Store Connect**. Turn off **Manage version and build number**.
   Otherwise [Xcode can change the number](https://developer.apple.com/documentation/xcode/preparing-your-app-for-distribution).
   Check the signing certificate and profile. Upload only after the owner agrees. Check that App Store Connect shows the same numbers as GitHub.
8. In [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), make a group and add the build.
   Apple reviews the first build for [people outside the team](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/). Invite the group after approval.
   On an iPhone, install TestFlight, accept the invitation and install Tabiki. Do the checks below. A test build lasts up to 90 days.
9. Prepare the final version with its pictures, privacy page, support address, age rating and review notes. Choose [manual release](https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/select-an-app-store-version-release-option/).
   Say in the review notes that Tabiki needs unlisted distribution. Submit the final app to App Review. Then [request unlisted distribution](https://developer.apple.com/support/unlisted-app-distribution/).
10. Wait for both approvals. If Apple refuses the request, stop and ask the owner. After approval, check **Unlisted** before you release the app.
    Anyone with the link can get the app. Try the link on an iPhone before you give it to the group.

### Make the signed archive on the Mac

Install Xcode 27 and the Node.js version from the run. Find the team ID in the membership details of the Apple developer account.
Set `TEAM` to that ID, `NUMBER` to the build number and `TAG` to the release tag, including its first `v`.
Set the five public `VITE_` settings from [the archive workflow](../.github/workflows/iphone-archive.yml) in the same terminal.
The commands below use the team in Xcode to manage the profiles. They need the owner's approval first.

```sh
set -eu
test "$(git rev-parse HEAD)" = "$(git rev-parse "${TAG:?}^{commit}")"
export GITHUB_REF="refs/tags/$TAG"
export TABIKI_APP=store
names=$(bash scripts/app-version.sh)
VITE_APP_VERSION=$(printf '%s\n' "$names" | sed -n 's/^VITE_APP_VERSION=//p')
APP_VERSION=$(printf '%s\n' "$names" | sed -n 's/^APP_VERSION=//p')
test -n "$VITE_APP_VERSION"
test "$APP_VERSION" = "${TAG#v}"
export VITE_APP_VERSION APP_VERSION
npm ci
npx vite build
npx cap sync ios
xcodebuild archive -project ios/App/App.xcodeproj -scheme App \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$PWD/Tabiki.xcarchive" -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="${TEAM:?}" APP_ID=app.tabiki APP_NAME=Tabiki \
  MARKETING_VERSION="${APP_VERSION:?}" CURRENT_PROJECT_VERSION="${NUMBER:?}"
open Tabiki.xcarchive
```

### If an Apple key goes missing

Restore a lost key and its certificate from your private copy on a trusted Mac.
If no copy remains, or someone else may have the key, secure the account and check all uploads.
[Revoke the certificate](https://developer.apple.com/help/account/certificates/revoke-a-certificate/), make a new one and renew the profiles that used it.
[Existing apps stay on the App Store](https://developer.apple.com/help/account/certificates/certificates-overview/) while the membership lasts.
Check builds that still wait for review. Apple can reject one that used the old certificate.

## On both phones

### Check the signed iPhone links in private first

On the virtual iPhone, the log can miss messages. The Mac can also miss the crash report of the app. Check both on a signed iPhone before the Apple file goes online.

[Use a private test site](https://developer.apple.com/documentation/xcode/configuring-an-associated-domain).
Use a development profile with Associated Domains. Keep this test separate from the archive for the store.

1. In Xcode, add `?mode=developer` to the domain entries for this test only. Keep it out of the links in Messages.
2. On a real iPhone, turn on Developer Mode. In **Settings**, open **Developer** and turn on **Associated Domains Development**. Install the signed development build.
3. Use a made-up trip and a test secret. Tap each HTTPS address from Messages. Check the cover, the whole link, the app switcher and the requests.
4. Check the full live and saved phone logs, including debug messages, and any crash report. Look for the start, middle and end of the test secret.
5. Keep the logs private. Stop if any part of the secret appears or if either link fails.
6. Remove `?mode=developer` from the domain entries. Only then ask the owner to turn on [the Apple file](hosting.md#open-a-shared-trip-in-a-phone-app).

### Check each store copy

- Check the app name, the store link, a shared trip, the map and a ticket. Try flight mode. Close the app and open it again.
- If you use Tabiki Test, first save a backup ZIP there. Keep that app and the ZIP. Open the ZIP in the new app and check the trips and tickets.
- Use a sample trip for an update from the same store. Check that the update keeps it. Check the licences in Settings.
- If a check fails, stop the release. Keep the run number and the phone model. Leave real trips and private details out of reports.
