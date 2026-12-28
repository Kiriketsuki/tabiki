# How much the numbers move

Use separate GitHub runs of one commit. A second attempt in one run cannot add a sample.
The file `noise.json` gives the commit, the run numbers and the minimum, median and maximum for each measure.
Each list of values follows the same order as the list of runs.
The judge checks all three figures against the values before it compares a new run.
For proof, open each run at `https://github.com/Kiriketsuki/tabiki/actions/runs/<run>` and download `numbers`.

## Take the samples again

1. Use a task branch at one commit. Run **Measure Tabiki** by hand at least ten times.
   Keep the commit and the set of measures the same. A task branch leaves the normal history alone.
2. Put each `run.json` in `out/trials/` with the name `<run>-<attempt>.json`.
   Run `node tests/measure/judge.ts calibrate`.
   The script checks the commit, the run numbers, the measures and their units.
   Each browser must have the same number of samples for a step in each run.
3. Review the new ranges. Run the checks for the judge before you change `noise.json`.
   Never change the noise file to silence one alarm.

## How the judge makes a decision

For each measure, keep the latest attempt of each earlier run.
Set the most recent run aside as the first check. Use five to ten older runs to find the median.
A measure without enough history or a noise range gets no alarm.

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
