# Check Tabiki on a virtual phone

The workflow `Phone Check` opens Tabiki on a virtual Android phone at GitHub. It uses the newest release of Firefox for Android on Android 15, and not an engine on a computer. A virtual iPhone follows with issue 219.

The workflow only reads the repository. It has no secret, and it uses the made-up trip of `tests/fixtures/portugal-sample/`.

## Start it

Open **Actions**, **Phone Check**, **Run workflow**. Or use a command:

```bash
gh workflow run phone-check.yml -R Kiriketsuki/tabiki
```

Without a branch, the phone opens the live site. With a branch, it gets a new build of that branch:

```bash
gh workflow run phone-check.yml -R Kiriketsuki/tabiki -f branch=feature/12-example
```

The run takes about 5 minutes.

## Read the results

The page of the run shows a table with a time for each step. The file `android` holds a picture of the whole screen after each step. GitHub deletes it after 14 days.

A step with a fault does not stop the walk. Only the first page, the import and the reload without signal stop it, because the later steps need them.

## What the times mean

The column **Found** has the times of the app. A time after a tap runs in the page, from the tap to the first frame with the new content. A time after a reload is the age of the page when the walk first sees the content, so it can be a little too long. The column **Time with the driver** also holds the waits of the walk.

The virtual phone draws without a graphics chip, and other jobs share its computer. These are not the times of a real phone. To compare a branch, start a second run with the branch `main`. The live site is no fair comparison, because its files come over the internet.

## What a virtual phone does not show

- The files go into the page without the file picker, because no driver can use the picker of a phone.
- Flight mode cuts the signal. In the emulator, Firefox then still says that it is online, so the app shows no notice.
- The app on the home screen, a restart of the phone and the camera need a real phone.

## The parts

| File                       | Work                                                         |
| -------------------------- | ------------------------------------------------------------ |
| `tests/phone/walk.ts`      | The steps. Add a new step here                               |
| `tests/phone/phones.ts`    | What the phone does outside the page: pictures, signal, menu |
| `tests/phone/page.ts`      | Taps, waits, times and files in the page                     |
| `tests/phone/webdriver.ts` | The protocol of `geckodriver`                                |
| `tests/phone/site.ts`      | The server for a branch, with the rules of Firebase          |
| `tests/phone/run.ts`       | The order of the steps, the pictures and the table           |

Node runs these files without a build and without packages.
