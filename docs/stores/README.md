# Material for the stores

**This is a draft.** The owner reads the texts before they go into a store. [#13](https://github.com/Kiriketsuki/tabiki/issues/13) and [#14](https://github.com/Kiriketsuki/tabiki/issues/14) hold the steps for each store.

| File                 | What it holds                               |
| -------------------- | ------------------------------------------- |
| [texts.md](texts.md) | The names and the texts, with their lengths |
| [forms.md](forms.md) | The answers for the forms about data        |
| `/privacy.html`      | The privacy page that both stores ask for   |

## Make the pictures

Run this command. It needs Chrome, a signal for the map, and about two minutes:

```bash
npm run pictures
```

The pictures are then in the folder `pictures/`. Git leaves this folder out. Each picture shows the made-up trip from `tests/fixtures/portugal-sample`, at a fixed day and time.

To make one size only, run `npx playwright test -c tests/pictures/playwright.config.ts -g iphone` after a build. The wide picture for Google needs the size `android` first.

## Sizes

| Folder                     | Pixels       | What the store asks                                                            |
| -------------------------- | ------------ | ------------------------------------------------------------------------------ |
| `pictures/iphone/`         | 1320 by 2868 | Apple: 1 to 10 pictures. It makes the pictures for smaller phones from these   |
| `pictures/ipad/`           | 2064 by 2752 | Apple: needed while the app also runs on an iPad                               |
| `pictures/android/`        | 1080 by 1920 | Google: 2 to 8 pictures. Four or more in this size can appear in larger places |
| `pictures/google-wide.png` | 1024 by 500  | Google: one wide picture. Google can cut its edges                             |
| `pictures/readme/`         | 780 by 1688  | For the README. Its pictures in `docs/pictures/` are WebP files                |

Both stores take PNG files without a transparent part. The rules are from 28 December 2026: [Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) and [Google](https://support.google.com/googleplay/android-developer/answer/9866151).

`npm run icons:app` makes the icons. Google asks for 512 by 512 pixels, and `public/icons/icon-512x512.png` has this size.

## Decisions for the owner

1. **iPad:** the project allows an iPad today. If the app is only for an iPhone, Apple needs no iPad pictures and tests no iPad.
2. **Address for questions:** both stores show it to each visitor. The privacy page needs the same one.
3. **Name of the seller:** Apple and Google show the name of the account.
4. **Account for the test at Apple:** a tester must see how a planner sends a trip, so Apple needs a made-up planner account.
5. **Links in the iPhone app:** its build has no settings for the server of the links yet. The Android test app has them. Without them, the part "Send the trip to your group" must leave the text for Apple.
