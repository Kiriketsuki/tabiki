# How much the numbers move

Use separate GitHub runs of one commit. A second attempt in one run cannot add a sample.
The file `noise.json` gives the commit, the run numbers and the minimum, median and maximum for each measure.
Each list of values follows the same order as the list of runs.
For each timing, `n` gives the sample count per run.
The judge checks all three figures against the values before it compares a new run.
For proof, open each run at `https://github.com/Kiriketsuki/tabiki/actions/runs/<run>` and download `numbers`.

## Ten trials after the route change

On 29 December 2026, we ran [the commit from #666](https://github.com/Kiriketsuki/tabiki/commit/74c1a273dfcfae49782786f5aac0b12a56e3145c) ten times.
We ran one job at a time, from [the first run](https://github.com/Kiriketsuki/tabiki/actions/runs/52471757876) to [the last](https://github.com/Kiriketsuki/tabiki/actions/runs/52480483585).
GitHub stopped the first attempt of [run 52472510614](https://github.com/Kiriketsuki/tabiki/actions/runs/52472510614/attempts/1) during browser setup.
It gave no sample. Only [attempt two](https://github.com/Kiriketsuki/tabiki/actions/runs/52472510614/attempts/2) counts for that run.

All 270 browser tests passed on the first try.
Each browser gave three visits to flight mode, six map loads and six saves per run.
Each visit saved the import and one batch of 31 routes. The test checked all 31 rows.
We checked all 410 values against the ten downloads. A replay in order gave no watch or alarm.

These times use milliseconds. Each row shows how one measure varied across the ten runs.
The last column gives the limit for two later runs if these ten trials supply the baseline.
The nightly judge uses the most recent runs on `main` for its baseline. The limit can change as new runs arrive.

| Browser  | Measure                      | Minimum | Median | Maximum | Example limit |
| -------- | ---------------------------- | ------: | -----: | ------: | ------------: |
| Chromium | Flight mode, median          |   609.8 |  761.2 |   918.6 |          1306 |
| Chromium | Flight mode, 95th percentile |   671.8 |  880.5 |     975 |        1335.3 |
| Chromium | Save, 95th percentile        |    93.4 |    265 |   374.3 |        686.35 |
| Firefox  | Flight mode, median          |     815 | 1297.5 |    1544 |          2391 |
| Firefox  | Flight mode, 95th percentile |     887 |   1454 |    4122 |        6306.5 |
| Firefox  | Save, 95th percentile        |      34 |     63 |     179 |         280.5 |
| WebKit   | Flight mode, median          |    1299 |   1694 |    2216 |        3069.5 |
| WebKit   | Flight mode, 95th percentile |    1458 | 1840.5 |    2345 |        3406.5 |
| WebKit   | Save, 95th percentile        |     322 |    681 |     951 |        1624.5 |

Every offline copy took 4,716,306 bytes. With this baseline, 4,763,470 bytes would put the size on watch.
The retry rate stayed at zero. The example limit for retries is two percent.
All ten package reports gave zero known faults. The absolute limit stays at zero.

We changed the 95th percentile for saves from 600 to 10510 milliseconds in two copies of the last WebKit result.
The first copy put that time on watch. The second gave one alarm.
When the second copy took 600 milliseconds again, the judge gave no alarm.

## The first ten trials

The [earlier ranges](https://github.com/Kiriketsuki/tabiki/blob/74c1a273dfcfae49782786f5aac0b12a56e3145c/tests/measure/noise.json) describe the work before the app saved routes in a batch.
We ran [one commit](https://github.com/Kiriketsuki/tabiki/commit/33cccb5faeda21d7c4ef82a35e61a26a87037c7d) ten times on GitHub.
The [first run](https://github.com/Kiriketsuki/tabiki/actions/runs/52380015555) and [last run](https://github.com/Kiriketsuki/tabiki/actions/runs/52388503174) used the same trip and build.
Each browser gave three visits to flight mode, six map loads and 96 saves per run.
All 270 checks passed on the first try. Every offline copy took 4,752,174 bytes.

The table shows how the median time to flight mode varied across runs, in milliseconds.

| Browser  | Minimum | Median | Maximum |
| -------- | ------: | -----: | ------: |
| Chromium |   833.9 | 1012.7 |  1212.5 |
| Firefox  |     965 | 1424.5 |    2139 |
| WebKit   |    1469 |   1817 |    1941 |

The judge gave no alarm when we put the ten results through it in order.
We then added one second to the 95th percentile for saves in copies of the last WebKit result.
The time went from 153 to 1153 milliseconds. The limit was 588 milliseconds.
The first copy put the save on watch. The second copy gave one alarm.

## Take the samples again

1. Use a task branch at one commit. Run **Measure Tabiki** by hand at least ten times, one run at a time.
   Keep the commit and the set of measures the same. A task branch leaves the normal history alone.
2. Put each `run.json` in `out/trials/` with the name `<run>-<attempt>.json`.
   Run `node tests/measure/judge.ts calibrate`, then `npx prettier --write tests/measure/noise.json`.
   The script checks the commit, the run numbers, the measures and their units.
   Each browser must have the same number of samples for a step in each run.
3. Review the new ranges. Run the checks for the judge before you change `noise.json`.
   Never change the noise file to silence one alarm.

## How the judge makes a decision

For each measure, keep the latest attempt of each earlier run.
Set the most recent run aside as the first check. Use five to ten older runs to find the median.
A measure without enough history or a noise range gets no alarm.
For a timing, the count must match the calibration and the previous run.
Only older results with the same count can set the median.
For example, 96 separate writes and six saves with batches need different limits.
Take ten new trials of one commit when the count changes.

Take the largest of these three allowances.

- One and a half times the full range from the trials of the same commit.
- Six times the median distance of each older value from the median of the older runs.
- A minimum change for the unit.
  For time, take the larger of five milliseconds and ten percent.
  For bytes, take the larger of 4096 bytes and one percent.
  For retries, take two percentage points.

Add the allowance to the median. One result above that limit goes on a watch list.
Both the previous and the new result must exceed the same limit for an alarm.
The file `judge.json` in the `judgment` download gives the values, the limit and the earlier run numbers.

An extra measure can set its own absolute limit.
For example, a count of known faults can have a limit of zero.
This rule needs no estimate of the time a runner takes.
