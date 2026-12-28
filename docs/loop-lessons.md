# Lessons for the next Tabiki repair

Read this page before each repair.
Add one short entry with the issue, the cause, the test that caught it and the rule for the next repair.

## Keep the normal build identical

In [#568](https://github.com/Kiriketsuki/tabiki/pull/568), a constant left three calls in the normal files.
Vue also used the source of the component to name its styles.
The comparison of both builds caught the change.
Remove test lines before Vue reads the source, then compare every byte, including the offline worker.
