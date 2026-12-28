# Screen inventory before the paper map

At 390 × 664 the current plan shows part of one day row. The Atlas v3 study shows two full rows.
At 412 × 915 the count rises from one to seven.

## What the browser showed

Chromium 161.0.8219.4 drew 79 states at both phone sizes on 27 December 2026.
The run used the night edition from commit 00a216d and the [Portugal Sample files](../../tests/fixtures/portugal-sample).
The browser used reduced motion and one device pixel per CSS pixel. Test tiles replaced the live basemap.

Each state contributes two captures. The first table counts an enabled control if its centre hits that control or a child.
A repeated toolbar counts each time. The map canvas uses gestures and does not count as a button.

| Area                  | States |  Controls | Below 44 px | Below 48 px | Gap below 8 px |
| --------------------- | -----: | --------: | ----------: | ----------: | -------------: |
| Trips and trip forms  |     10 |       215 |          31 |         161 |            114 |
| Plan and stop forms   |     13 |       371 |          30 |         276 |            189 |
| Map and saved map     |      7 |       218 |           0 |         172 |             56 |
| Bookings and files    |     14 |       238 |           0 |         154 |             44 |
| Budget                |      4 |       119 |           0 |          90 |             48 |
| Today and test day    |     15 |       271 |           0 |          56 |            101 |
| Import and comparison |     13 |       279 |           6 |         108 |            125 |
| Settings and restore  |      3 |        47 |           0 |          35 |             20 |
| **All**               | **79** | **1,758** |      **67** |   **1,052** |        **697** |

The shorter side determines the size result. The gap column counts both ends when two controls share a short gap.
The browser measured the shortest distance to a separate target after clipping. It skipped ancestors and descendants.
Use 44 px only to diagnose old screens. Every proposed target needs at least 48 × 48 px and an 8 px gap.

| Phone     |  Boxes | Neighbour gaps | All controls | Text boxes | Text below 13 px |
| --------- | -----: | -------------: | -----------: | ---------: | ---------------: |
| 390 × 664 | 13,707 |          7,294 |        2,359 |      5,691 |            1,855 |
| 412 × 915 | 13,701 |          7,268 |        2,357 |      5,689 |            1,853 |

These totals include scrolled content, disabled controls and boxes behind windows. Two siblings count as neighbours when they share a clear horizontal or vertical span.
Text boxes include direct text and form fields. The count excludes native pickers and text inside a canvas.

## Values to replace

| Current measurement                                      | Proposed rule                                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 457 distinct neighbour gaps, including fractional widths | Keep 4 px inside a group, 8 between actions, 16 at the sides and 24 between sections.                            |
| 11 corner values, including zero                         | Use a square corner. Reserve 4 px for stamps and road signs.                                                     |
| 33 edge styles, including absent borders                 | Use a 1 px rule, a dotted fold or a double map frame. Put the stroke inside the box.                             |
| 18 text sizes and 40 line heights in 49 pairs            | Use 13 on 20 for detail, 17 on 24 for text and 32 on 40 for the title.                                           |
| 182 literal styles and 100 bindings                      | Move fixed values into shared parts. Keep geographic positions and drawing coordinates inside their own graphic. |

Across both widths, the run found 3,074 button boxes, 386 fields, 252 tags, 696 cards and 60 windows.
Roles and classes identify these groups. Check the control and its label together, especially for checkboxes.

The 200 button elements include 187 in 73 files that the app imports. The template scan found 36 class names containing **btn** or **button**.
A plain text search also counts the JavaScript property **.button**.

| Button purpose              | Reachable | Unused | Proposed part |
| --------------------------- | --------: | -----: | ------------- |
| Run a command               |       150 |     12 | Button        |
| Set a value or select a tab |        29 |      1 | Choice        |
| Open an entry               |         8 |      0 | Index row     |

The unused buttons belong to TimelinePlaybackBar, ItemExpandedPopover, ItemInlineEditor, PlanDayStack and TimelineStrip.
The [import scan](../../scripts/list-texts.mjs) also flags TimelineTooltip, TimelineWaveform, BudgetView and MapView.

## Where the grid changes the layout

- The trip banner and day rows start at 12 px. The name starts at 27 px. The day filter starts at 16 px.
  Align the title block, sheet and index at 16 px inside the safe edge.
- Use four columns below 960 px and twelve at larger widths. Keep 8 px gutters and fractional columns, including 83.5 px at 390.
- Align boxes every 4 px. Set alphabetic baselines at 14, 18 and 30 px inside the three line heights.
  Add the last 0 to 3 px to the bottom padding. At 915 px this adds 3 px. Keep the safe inset separate.
- Keep the map frame inside the sheet. Use a 2 px outer line, a 1 px gap and a 1 px inner line.
- Replace repeated cards with index rows. Put a static status in a tag and an interactive filter in a choice.
  Use a stub for a booking and a note for the traveller’s own words.
- Keep page navigation outside the map. Give each field a persistent label. Keep messages and empty states on the sheet.
- Open one window from the bottom. Keep 16 px at each side and above the leaf.
  Scroll the form above the keyboard, keep the actions visible and return focus to the opener.

### Exceptions that need space

The [city removal button](../../src/domains/trip-data/components/FormWizardDays.vue) measures 10 × 44 px. The [comparison switch](../../src/domains/trip-data/components/MergeItem.vue) measures 36 × 44 px.
In the [hourly plan](../../src/domains/itinerary/components/PlanHourColumn.vue), a short stop measures 324 × 24 px. Give its action a full row even when the time interval is short.

At 320 px, the widest day name in Atlas takes 149.6 of 168 px. Let longer names wrap and move the count to another line.
Keep the price and time separate from bidirectional names. Leave 4 px clear above stacked marks.

### Calendar proposal

The [current calendar](../../src/shared/ui/dateField/MonthGrid.vue) gives dates 42 × 44 px at 390 and about 45 × 44 px at 412.
The 390 px calendar accounts for 31 of the 67 controls below 44 px.
The horizontal gap measures 2 px. Seven 48 px dates and six 8 px gaps need 384 px. Two margins bring the page to 416 px.

Below 416 px, try Sunday to Wednesday above Thursday to Saturday. Print the weekday on each date and keep the month in view.
At 320 × 664 the split showed all 31 dates in May 2027. Week columns showed 22 and needed 128 px of sideways scrolling.
Tab visited every date in order. The arrows crossed the split, the week and the May to June boundary.

## Facts above the fold

| Phone     | Current rows | Atlas rows | Current facts | Atlas facts |
| --------- | -----------: | ---------: | ------------: | ----------: |
| 390 × 664 |            0 |          2 |             3 |          10 |
| 412 × 915 |            1 |          7 |             5 |          25 |

Both plans use 13 May at 13:30 in Lisbon. Atlas v3 uses a static map crop. The current plan opens at its default sheet height.
Count the trip name and date range, then each day name, date and stop count. Add the next time and place.
Count a complete label once, even if a filter repeats it. A full row must also pass the centre check.
At 412 px the second day loses one pixel from three labels. Allowing 95% visibility raises the current count to eight.

The team keeps the sortable measurements, source locations and screen captures outside the repository.
The layout study does not establish how a physical phone reports its safe area.

## Try the shared parts

Run `npm run dev -- --host 127.0.0.1`. Open `/tests/fixtures/paper/` on the address that Vite prints.
Append `?edition=night` for the night map. Open the first day and press Escape to return to its row.
The sample reads the Portugal files in memory. It has no route in the live app.

Import the [shared parts](../../src/shared/ui/paper/index.ts) together with their styles through `@/shared/ui/paper`.
Keep the navigation links and action in the page navigation slot. Set `aria-current="page"` on the current link.
Only the bar adds the bottom inset to the page. A window reserves its own inset while it covers the page.

Headings and rows use print by default. Pass `hand` for a trip or day name.
Pass a code to the ticket only when the traveller may see it. The caller owns the `copy` and `feedback` slots.
Use the message part with `kind="empty"` for an empty index.

## Check new styles

Run `node scripts/check-look.mjs --list` for the current findings with file names and line numbers.
Run `node scripts/check-look.mjs` to compare the working tree with HEAD. Give a base commit as the last argument to compare branches.

GitHub compares each file with its version on the target branch. Each old value can occur at most as often as before.
Removing a value cannot pay for a different one. The next merge starts with the shorter list.
The check reads CSS, utility classes, inline styles and literal values in scripts. It cannot resolve values that a program computes at run time.
