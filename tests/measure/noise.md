# How much the numbers move

Use separate GitHub runs of one commit. A second attempt in one run cannot add a sample.
The file `noise.json` gives the commit, the run numbers and the minimum, median and maximum for each measure.
Each list of values follows the same order as the list of runs.
For each timing, `n` gives the sample count per run.
The judge checks all three figures against the values before it compares a new run.
For proof, open each run at `https://github.com/Kiriketsuki/tabiki/actions/runs/<run>` and download `numbers`.

## The first ten trials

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

1. Use a task branch at one commit. Run **Measure Tabiki** by hand at least ten times.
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
