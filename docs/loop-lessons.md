# Lessons for the next Tabiki repair

Read this page before each repair.
Add one short entry with the issue, the cause, the test that caught it and the rule for the next repair.

## Keep the normal build identical

In [#568](https://github.com/Kiriketsuki/tabiki/pull/568), a constant left three calls in the normal files.
Vue also used the source of the component to name its styles.
The comparison of both builds caught the change.
Remove test lines before Vue reads the source, then compare every byte, including the offline worker.

## Check every span before the page closes

In [#592](https://github.com/Kiriketsuki/tabiki/pull/592), WebKit reached flight mode while the app still saved routes.
[One run](https://github.com/Kiriketsuki/tabiki/actions/runs/52375479806) had all six step names but only 73 of 96 saves.
Wait for the expected number of saves and both map loads in each sample.
Match the name and ID of each span with the local file.
[The next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52379214982) found 96 saves in each browser.

## Check that a drill took the step

In [the slow step drill for #580](https://github.com/Kiriketsuki/tabiki/actions/runs/52412642066), the test put Continue outside the form panel.
A tap there can dismiss the form. Playwright finished in four seconds, too soon for the limit of five seconds.
Keep the button inside the form. Check the tap and the busy state before accepting the result.
[The next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52413958009) repeated all seven faults and passed after each repair.

## Compare the same work

In [#643](https://github.com/Kiriketsuki/tabiki/pull/643), one batch took the place of 31 writes.
Each browser then gave six saves per run instead of 96.
The old judge gave four save alarms when we replayed [one run](https://github.com/Kiriketsuki/tabiki/actions/runs/52425331928) and [the next](https://github.com/Kiriketsuki/tabiki/actions/runs/52426730838) against the first ten trials.
The [new check](https://github.com/Kiriketsuki/tabiki/pull/653) skipped the six save times and compared the other 34 measures.
Check the stored rows, match sample counts and measure the noise again when the count changes.
