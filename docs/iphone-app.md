# The iPhone app

The iPhone app shows the same pages as the web app, in the same way as the [Android app](android-app.md). Its shell is in the folder `ios`.

**Today it is a test app for a virtual iPhone.** It cannot go on a real iPhone, because that needs an account at Apple. The owner decides about it in #12.

## Start the check

1. Open **Actions**, then **iPhone App**, and tap **Run workflow**. Choose the branch.
2. A Mac at GitHub builds the app and starts a virtual iPhone.
3. The summary of the run shows a table with each store of the browser.
4. Download **iphone** to see the pictures and the logs.

## What the check does

Tabiki keeps the map and the font maps of PDF tickets in stores of the browser. An iPhone app has no web address, so a store can fail there. The page in `tests/app/stores` writes into each store at its first start. It reads them again after a second start, and after a restart of the phone.

After that, the check opens Tabiki itself and takes a picture.

## Where things are

| What            | Where                                                                 |
| --------------- | --------------------------------------------------------------------- |
| Name of the app | `capacitor.config.ts`, and only there. The workflow gives it to Xcode |
| Icon            | `ios/App/App/Assets.xcassets`                                         |
| Check           | `tests/app/iphone.ts`                                                 |
