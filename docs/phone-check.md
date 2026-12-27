# Check Tabiki on virtual phones

The workflow `Phone Check` opens Tabiki on two virtual phones at GitHub. It uses the browsers of real phones, and not an engine on a computer.

| Phone   | System     | Browser                                   | Computer at GitHub |
| ------- | ---------- | ----------------------------------------- | ------------------ |
| Android | Android 15 | The newest release of Firefox for Android | Ubuntu             |
| iPhone  | iOS 26     | Safari                                    | macOS              |

The workflow only reads the repository. It has no secret, and it uses the made-up trip of `tests/fixtures/portugal-sample/`.

## Start it

Open **Actions**, **Phone Check**, **Run workflow**. Or use a command:

```bash
gh workflow run phone-check.yml -R Kiriketsuki/tabiki
```

Without a branch, the phones open the live site. With a branch, each phone gets a new build of it:

```bash
gh workflow run phone-check.yml -R Kiriketsuki/tabiki -f branch=bug/206-tab-bar -f phone=android
```

Each phone is its own job. A Mac is often scarce at GitHub, so the iPhone can wait for some minutes.

## Read the results

The page of the run shows one table for each phone, with a time for each step. The files `android` and `iphone` hold a picture of the whole screen after each step. GitHub deletes them after 14 days.

A step with a fault does not stop the walk. Only the first page and the import stop it, because the later steps need them.

## What the times mean

A time runs in the page, from the tap to the first frame with the new content. The virtual phones draw without a graphics chip, and other jobs share their computer. Use the times to compare two versions on the same phone. Do not read them as the times of a real phone.

## What a virtual phone does not show

- The files go into the page without the file picker, because no driver can use the picker of a phone.
- On Android, flight mode cuts the signal. A simulator has no flight mode, so the Mac refuses each connection to Tabiki and to the map server. Safari then still says that it is online.
- Safari starts with empty storage under a driver, like a private tab.
- The app on the home screen, a restart of the phone and the camera need a real phone.

## The parts

| File                       | Work                                                |
| -------------------------- | --------------------------------------------------- |
| `tests/phone/walk.ts`      | The steps. Add a new step here                      |
| `tests/phone/phones.ts`    | What only one phone can do: pictures, signal, menu  |
| `tests/phone/page.ts`      | Taps, waits, times and files in the page            |
| `tests/phone/webdriver.ts` | The protocol of `geckodriver` and `safaridriver`    |
| `tests/phone/site.ts`      | The server for a branch, with the rules of Firebase |
| `tests/phone/run.ts`       | The order of the steps, the pictures and the table  |

Node runs these files without a build and without packages.
