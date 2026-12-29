# Explore a sample trip

Only the optional GitHub job may run this walk. Never run it on a personal computer.
It uses the local test build and the sample in `tests/fixtures/portugal-sample/`.
It has no access to a real trip or to the live site.

## Choice and inspection before the first run

I read both projects and their package details on 28 December 2026.

- [Bloodwright Core](https://github.com/raihankhan-rk/bloodwright) keeps the Playwright API.
  It can start Chromium and Blood Browser. Its package takes 94,609 bytes before its dependencies.
- [Bloodwright](https://github.com/Thimorrow/bloodwright) has its own driver and supports part of the API.
  Its package at 0.1.2 takes 38,339,942 bytes.

I chose the first one so that Playwright could repeat the same steps without a second driver.

I checked all 20 files in the npm archive of `bloodwright-core` at `0.1.0-alpha.3`.
The SHA-512 sum of the archive matches the lock file.
The source commit is `c299d64f484d0155b18d5afab24abff5c152eae0`.

- The package has no install script. The job uses `npm ci --ignore-scripts`.
- The entry loads Playwright and the launch code. It also exports a direct client for the Chrome DevTools Protocol.
  The walk does not use that client, the command line tool or a daemon.
- The launcher reads the environment and can search for a browser.
  We give it the engine and the path of the program.
  We give it no address for a remote browser.
- The launcher starts a child process with a temporary profile and a port on 127.0.0.1.
  It also gives Chromium a pipe. Playwright connects to the local port.
  The launcher closes the child and removes the profile on exit.

[Blood Browser 0.1.12](https://github.com/context-dot-dev/blood-browser/releases/tag/v0.1.12) is a separate program.
The job checks the Linux x64 archive against this SHA-256 sum before it opens the archive.

```text
8671c280575f8b568869f02c2dc51c84338bcbe4a8cd6ff359641ea9d3a6fd2c
```

The project warns that nobody has checked the TLS code and the browser has no safe sandbox.
Treat both programs as untrusted.
Use an empty set of GitHub permissions and give the container no secrets.
The container has a read-only copy of the test, a temporary folder and its own output folder.
[Docker cuts the network](https://docs.docker.com/engine/network/drivers/none/) except for the loopback interface.
The test server listens on 127.0.0.1 and stops after the walk.

## Repeat a walk

Run **Explore Tabiki** in GitHub Actions. Choose a commit and enter the seed from the issue.
For a new path, leave the seed empty.
The walk chooses among visible controls at each step. It prefers a control that it has not tried on that screen.
The report keeps the numbers of the controls in order. A different path cannot confirm a fault.
A step must take more than five seconds in both visits for a report of a slow step.

Read the job summary or open `walk.md` in the `walk` download.
Each line shows the count of steps or describes the steps that led to a fault.
The report uses a short list of action names. It never copies a label from the page.
The file `summary.json` also keeps the seed and the control numbers.
Each engine gets a new container with the same local site, sample and seed.
The visit time includes browser start, import, up to 16 steps, the picture and exit.
Before exit the test checks the name and ID of every span that the last page finished before the picture.
The memory peak includes Node and the browser in that container.
Compare only complete visits that took the same path.
A stage such as `launch` or `file` tells where an engine stopped. A missing result gives no time or memory claim.

Download `walk-pictures` and `walk-traces`.
The `replay` folder in each download has the result from ordinary Playwright.
That container has neither Bloodwright nor Blood Browser.
The normal walk chooses its own way.
Task pushes use seed `867362119` from [the first failed replay](https://github.com/Kiriketsuki/tabiki/actions/runs/52406969671).
The first drill chose among controls while the page could still change. The check refused to confirm the fault.
Now the walk waits for the map and checks all 31 stored routes before it chooses a control.
It accepts a single batch or separate writes.

## One comparison at phone width

In [the first comparison](https://github.com/Kiriketsuki/tabiki/actions/runs/52409937648), Bloodwright with Chromium stopped during import.
One wait covered both route saves and map readiness. That record cannot tell which one stopped it.
The stages now show each wait separately.
Only the isolated Chromium trial adds `--enable-unsafe-swiftshader`, the software rendering option that Playwright also uses.

In [run 52413958009](https://github.com/Kiriketsuki/tabiki/actions/runs/52413958009/job/162132653407), all four visits took the same 16 steps to the same screen.
Seed `867362119` gave no fault. These numbers describe one run.

| Driver                         | Time in ms | Peak in MiB |
| ------------------------------ | ---------: | ----------: |
| Bloodwright with Chromium      |      8,844 |       363.1 |
| Bloodwright with Blood Browser |     13,315 |       366.0 |
| Playwright                     |      8,598 |       402.2 |
| Playwright repeat              |      8,563 |       400.8 |

If an engine stops, the normal Playwright visits still run. Only a repeat in Playwright counts as proof.

## Check the seven faults

Choose **drill** for a manual run. Only the drill opens the same trip form each time.
It makes one change in a fresh copy of the page or its local database.
Playwright must find the same fault on the same path. A third visit takes that path without the change.
Look in `check-<fault>` and `repaired-<fault>` for the pictures and traces from Playwright.

| Fault          | Change for the drill                                                   |
| -------------- | ---------------------------------------------------------------------- |
| `missing-name` | Leave the Close button blank.                                          |
| `page-error`   | Throw an error from the page.                                          |
| `dead-end`     | Omit the only button in a dialog.                                      |
| `lost-words`   | Clear the name after the walk types it.                                |
| `slow-step`    | Keep the page busy after a tap on Continue.                            |
| `overflow`     | Make a line wider than the phone in a dialog that can scroll sideways. |
| `early-save`   | Write to the trip before a tap on Save.                                |

The page checks the stored trip name, dates and currency after each step.
Only a tap on the submit button of the trip form allows those values to change.
It sends only a yes or no to the test. The sample database goes away with its container.

In the same run, Blood Browser found all seven faults. Playwright repeated each fault and passed after each repair.
The two pictures for the early save look the same. The traces show 33 saves before the repair and 32 after it.
