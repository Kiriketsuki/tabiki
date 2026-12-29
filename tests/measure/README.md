# Numbers from a run

The workflow **Measure Tabiki** runs after the nightly Firefox tests.
A manual run on `main` also adds a page to the `measures` branch.
A pull request only gives a preview. Download `index.html` and open the file in a browser.
The page needs no server or script. Only the links to GitHub need a connection.

The file `runs/<run>-<attempt>.json` holds one summary.
The page shows the last 30 runs. It keeps the latest attempt of each run.
When the latest run has a judgment, the page gives the number of alarms and measures to watch first.
It also counts the measures that need more runs.
Each browser gets its own table.
On a phone, slide a table to the side to see earlier runs.

- We use only traces from the successful attempts of the sample trip.
  Each sample saves the import once and the 31 routes in one batch.
  It opens the map before and after the save.
  We wait for both saves before we close the page.
  The test checks each step and span ID against the local file. The wait adds no time to the steps.
- The map test asks the local server for each tile size and then its bytes.
  The time includes the save and the check of the real offline copy.
  It says nothing about the speed of a map provider.
- The middle time is the median. With two middle times, we take their mean.
- The slow time is the 95th percentile. We round the rank up.
- The retry rate counts the tests that needed a second try, once per test.
  It covers all tests in this run of **Measure Tabiki**.
- The offline size counts bytes in the normal app cache after installation.
  Each browser shows its own size. The judge checks the largest copy as `offline.bytes`.
  The page shows a separate table only if the runs have other measures.

## Add one measure

Put one TypeScript file in `tests/measure/extra/`. Node runs each file from the root of the repository.
The file must print just one line. For example, a clean package report gives this result.

```json
{ "name": "packages.known", "value": 0, "unit": "faults", "limit": 0 }
```

Use a unique name that starts with a small letter. Use small letters, digits, dots and hyphens.
The value must be a finite number of zero or more. Use letters or a percent sign for the unit.
Set a number for an absolute limit. Set `null` to compare with earlier runs after the test learns the normal variation.
The page adds a column for each measure. A blank in an older run means that it has no value for that measure.

## Packages in the app

`packages.known` counts each package once if npm reports a moderate, high or critical fault in a copy that reaches the app.
Some packages in the development list ship with Tabiki, including the fonts and SQLite.
The check compares the full paths in the npm report with the modules in `build/licences/modules.json`.
For the packages inside MapLibre, it uses the same list as the web notices and checks each version against the lock file.
It also reads the Workbox parts in `dist/sw.js` and the packages that Gradle and Swift use for the phone apps.
If only a tool uses the affected copy, it does not count.

Only `packages.ts` may finish without a line. If npm cannot give a report, the log shows a warning and the page gives no count for that run.
The column appears when at least one of the last 30 runs has a count.
The other measures still run. A zero means that npm gave a report and no package in the app met the rule.
