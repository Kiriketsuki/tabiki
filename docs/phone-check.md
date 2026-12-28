# Check Tabiki on a virtual phone

The workflow `Phone Check` opens Tabiki on a virtual Android phone at GitHub. It uses the newest release of Firefox for Android on Android 15, and not an engine on a computer. It can also use Chrome, in the version that this Android has. It can also replay seven days in flight mode, on the Android phone or on a virtual iPhone with Safari.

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

## Replay the seven days

This walk imports the made-up trip, adds seven tickets and saves the map. Then it cuts the signal and stops the browser completely. After a new start, it tests each day of the trip: Today, the plan and the ticket.

```bash
gh workflow run phone-check.yml -R Kiriketsuki/tabiki -f walk=android-week
gh workflow run phone-check.yml -R Kiriketsuki/tabiki -f walk=chrome-week
gh workflow run phone-check.yml -R Kiriketsuki/tabiki -f walk=iphone-week
```

Each also takes a branch. For the short walk in Chrome, choose `chrome`. The Android phone needs about 10 minutes, and the iPhone about 40. The iPhone runs on a Mac with an Intel processor, because GitHub has too few of the others. Start one iPhone at a time.

Above the table stands the version of Tabiki that ran. The table has one row for each day. A wrong or missing value stands in bold, and the run then fails. Below the table stand the errors that the page of the iPhone wrote.

## Read the results

The page of the run shows a table with a time for each step. The file `android` or `iphone` holds a picture of the whole screen after each step. GitHub deletes it after 14 days.

A step with a fault does not stop the walk. Only the first page, the import and the reload without signal stop it, because the later steps need them.

## What the times mean

The column **Found** has the times of the app. A time after a tap runs in the page, from the tap to the first frame with the new content. A time after a reload is the age of the page when the walk first sees the content. It can be a little too long. The column **Time with the driver** also holds the waits of the walk.

The virtual phone draws without a graphics chip, and other jobs share its computer. These are not the times of a real phone. To compare a branch, start a second run with the branch `main`. The live site is no fair comparison, because its files come over the internet.

## What a virtual phone does not show

- The files go into the page without the file picker, because no driver can use the picker of a phone.
- Flight mode cuts the signal. In the emulator, Firefox then still says that it is online, so the app shows no notice.
- The app on the home screen, a restart of the phone and the camera need a real phone.
- The back gesture from the edge of the screen needs a real phone. This Android has its gesture navigation on, but its system bar never allows the gesture (`mIsBackGestureAllowed=false`). A swipe from the edge then reaches the page as a normal touch. So a walk uses the back button of Android.
- The Chrome of this Android is version 124. A phone with updates has a newer one, and the image gives no other.
- The virtual iPhone has no flight mode. The test computer refuses each connection to Tabiki and to the map, and the page then hears that it has no signal.
- On the iPhone, a script in the page makes the taps, because the driver of Safari starts with an empty storage. So these taps prove no gesture of a finger.
- To cut the signal of the live site, the test computer stands between the iPhone and the site. It passes on each real file and adds only its script.

## The parts

| File                        | Work                                                       |
| --------------------------- | ---------------------------------------------------------- |
| `tests/phone/walk.ts`       | The steps of the short walk. Add a new step here           |
| `tests/phone/run.ts`        | The order of the steps, the pictures and the table         |
| `tests/phone/week.ts`       | The replay of the seven days                               |
| `tests/phone/seven-days.ts` | The seven days, and what a person taps on each of them     |
| `tests/phone/prepare.ts`    | The import, the tickets and the map before the replay      |
| `tests/phone/phones.ts`     | What Android does outside the page: pictures, signal, menu |
| `tests/phone/chrome.ts`     | Chrome on Android, over its developer tools                |
| `tests/phone/iphone.ts`     | The same for the iPhone                                    |
| `tests/phone/page.ts`       | Taps, waits, times and files in the page                   |
| `tests/phone/webdriver.ts`  | The protocol of `geckodriver`                              |
| `tests/phone/safari-tab.ts` | The script that works in a tab of Safari                   |
| `tests/phone/site.ts`       | The server for a branch, with the rules of Firebase        |
| `tests/phone/relay.ts`      | The way from the iPhone to the live site                   |

Node runs these files without a build and without packages.
