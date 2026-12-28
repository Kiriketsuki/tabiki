# Tabiki on a folded road map

## Overview

One planner and a group share a trip. A traveller can read the plan with one hand on a train, even without a signal.

Treat the whole app as one sheet. Print what the app knows. Let the traveller write on the sheet and paste a ticket beside a place.

Open the [sample screens](index.html) after `npm ci`. Choose a screen, width, edition and situation. All samples work without a server.

The [USGS map margins](https://d9-wret.s3.us-west-2.amazonaws.com/assets/palladium/production/s3fs-public/atoms/files/mapmargin.pdf) show how a map uses the space around its frame.
Use that space for the title, index, controls, scale and credits.
Give each part a purpose and an author. Remove anything that answers no question.

## Trip and day

Use the atlas for the whole trip. Open a day as a strip and keep the way back beside the trip name.
During travel, open the plan on the current day. The map must show the same day as the list.
An explicit day or stop takes priority. Keep the selected day when the traveller returns from a stop.

Use one number and one kind of symbol per stop in both places. Give two stops at the same place separate numbers.
Use short pointers when marks would overlap. A group label includes the word “stops”.
Connect places in order with a fine pencil stroke. Only a calculated route follows the roads.
Move a map label clear of the line. Draw a pen loop around the next stop.
Print an earlier stop in grey. Keep the name legible. A past time does not prove a visit.
Put a line through a stop only when a person skipped it.

Paste the next booked stop into the index. Print its actual time and price when available. Never invent a code.
Stamp the booking state directly on the paper. Show a copy symbol beside a code and confirm the copy.
Distinguish a flight arrival from the time set aside at the airport.
Beside Later and Skip, say that the plan can change and the booking stays.

Mark the open page with a line and the current page attribute. Give Add stop the same weight as the other actions.
Leave room for whole rows above the bar. Let the map take up the remaining height.

## What the traveller needs

Read each list in order. Keep the first answers in sight while the map loads.

### Trip

1. Which trip is this? The name and the dates identify it.
2. Which day is today? The day number, date and title identify it even in grey.
3. What comes next, and where? Pair the time and name with one ring on the map.
4. How does the rest fit? Show the other days, their dates and stop counts. Open a day for the times and places.
5. Where can I change the plan or check a cost? Keep Add stop, Bookings, Budget and Today within reach.

### Today

1. Where do I go next, and when? Give the next name, local time and time left the most space.
2. Which day and trip does this belong to? Keep the date and trip name in the margin.
3. What do I need there? Show the place and the booking code if the traveller has one.
4. How do I get there or change the time? Put Open in Maps and quick changes before the small map.
5. What follows? List the remaining stops in time order. Keep the way back to Plan in view.

### Stop

1. Is this the right stop? Start with the name, day, time and place.
2. What do I show at the desk? Put the code on the ticket with the provider and the booking state.
3. Where is it, and what did I write? Ring the place on a map clipping. Keep the note near it.
4. How do I change it? Keep Edit and Close within reach. Ask before a deletion.

Move details that answer a later question behind one tap. Omit missing facts. Keep the words in [Plain words](../plain-words.md).

## Colours

Use colour to reinforce a word or shape. Keep the time, ring and label when the screen loses colour.

| Role          | Day       | Night     | Use                                                                       |
| ------------- | --------- | --------- | ------------------------------------------------------------------------- |
| Paper         | `#F8F3E4` | `#142329` | One continuous sheet                                                      |
| Ink           | `#172F36` | `#F6EEDB` | Facts, titles, symbols, selected tab and main action                      |
| Secondary ink | `#476167` | `#B3C5C6` | Dates, counts, credits and control outlines                               |
| Rule          | `#B6BEB1` | `#455B60` | Dividers only                                                             |
| Red           | `#A3321B` | `#FF986F` | The way, the next stop, the open page in the bar, an error and a deletion |
| Stamp         | `#17634E` | `#9BD8B8` | A booking that the traveller marked as booked                             |
| Margin        | `#EAE7D6` | `#20353B` | The navigation strip                                                      |

Ink on paper measures 12.65 to 1 by day and 13.95 to 1 at night.
Secondary ink measures 5.97 and 9.00. Route text measures 6.25 and 7.66.

Require 4.5 to 1 for all text and 3 to 1 for meaningful edges.
A line that only separates rows never carries a state.

### Editions

Start the night map with dark blue water. Print lighter land, then the roads and place names.
Leave a clear gap between a name and a stop. Give labels an opaque halo in the local ground colour.
Use a contrasting edge around a route where it crosses a road.
Show the kind of stop with its symbol. Stack a count over a second disc for several stops in one place.

Choose the edition with the existing colour preference. Both editions keep the same geometry and reading order.
A pasted ticket keeps dark print on its own paper in both editions. Limit the light area at night to the ticket and note.
Use `#192E32` on `#EBE0C8` for the ticket and `#145244` for its stamp.
Use `#213529` for the note on tape with the tint `#E8D79F`.

## Type

| Role       | Size and line height | Where                                                      |
| ---------- | -------------------- | ---------------------------------------------------------- |
| Title      | 32 on 40             | Trip or day name, main time, stop heading and booking code |
| Text       | 17 on 24             | Stops, actions, printed values and notes                   |
| Small text | 13 on 20             | Dates, counts, captions, map names and sources             |

Use Source Sans 3 for print. Use regular for detail and bold for priority.
Align digits in a column with tabular numbers. Let people copy the booking code.

Use Tabiki Hand for trip names, day names and notes, both while typing and after entry.
Set a handwritten name at 32 on 40 in a title or a field. In a list of days, set it at 17 on 24, so that more days fit.
Print labels, placeholders and dates.
Use the same letter size and baseline when a script needs a local fallback.
Keep at least 4 pixels clear above the title for marks in Thai and Arabic. Never clip the title.
Keep a number in a name with the name. Print times, prices, dates, codes, warnings and button text.

Wrap long names at words, then within a word if necessary. A two-line trip title can open to show the full name.
Isolate bidirectional names from the clock and the price.
Use relative sizes in the app so that phone settings can enlarge type.

## Grid

A unit is 4 CSS pixels. Use 4 between related lines, 8 between controls, 16 at the sides and 24 between sections.
Start the baseline grid at the top safe edge. Align the bottom row from the bottom safe edge.
Land box edges on a multiple of four. Centre each baseline two pixels into a four pixel band.
Keep the gap after the last line when a name wraps.
The bottom strip takes the remaining zero to three pixels below the last control.
Let the system reserve its inset once. Never use a fixed allowance for a particular phone.

Use four equal columns with 8 pixel gutters below 960 pixels. At 960 and above, use twelve.
Use equal local tracks for a group of three tabs. Keep the outside edges on the page grid.
The sides stay 16 pixels inside the safe area.
The width of a phone column equals the available width minus 32 pixels for margins and 24 for gutters, divided by four.
At 390 pixels each column spans 83.5 pixels. Keep fractions in the tracks. Align text to the start of its column.

Keep map marks at their geographical positions. The map frame follows the page grid.
Measure the action box. Let an icon sit within its box and a stroke cross a baseline.
On wide screens, place the map in six columns and the plan in the other six.
In the strip version, centre the route and stops across eight columns.

## Parts

| Part            | Source                   | Size and states                                                                                                                                      | Keep out                                                 |
| --------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Page            | Atlas page               | Keep one safe edge per side. Hold the title in place while loading, offline or after a failure.                                                      | A second layout inside the shell                         |
| Bar             | Margin of the sheet      | Show all entries with the first paint. Mark the open page with a red line.                                                                           | An entry that comes later and moves the others           |
| Title           | Map title block          | One 40 pixel line or more, then a 20 pixel date line. Keep the edit target at least 48.                                                              | Map interior                                             |
| Map frame       | Neatline                 | A 2 pixel outer line, 1 pixel gap and 1 pixel inner line. Keep the frame while the map loads.                                                        | Forms and lists                                          |
| Map margin      | Map collar               | Scale and credits use 20 pixel lines and 48 pixel targets. Show north only after rotation.                                                           | Roads, pins and labels                                   |
| Day row         | Atlas index              | At least 56 high. Give 48 to the tap and 8 to separation. Show date, title, count and open state.                                                    | Blank days without a date or number                      |
| Stop row        | Route key                | A 48 pixel target. Show the number, a small sign and the time above the name. Mark the next stop with one 40 pixel pen ring.                         | Unrelated lists                                          |
| Group of stops  | Stacked map marks        | Show a count on two discs. Keep a 48 pixel target. Open the group to reveal each place.                                                              | Road numbers                                             |
| Fold            | Change of panel          | One dotted line. A solid 1 pixel rule separates rows.                                                                                                | Repeated decoration behind text                          |
| Choice          | Index tab                | Keep a 48 pixel target and an 8 pixel gap. Mark selection with a check or a 2 pixel underline.                                                       | A command or a static label                              |
| Tag             | Legend entry             | Set status in words at 13 on 20. Show a change of state with a word or symbol.                                                                       | An interactive filter                                    |
| Action          | Key to the sheet         | At least 48 by 48. Use reverse ink and bold words for the main action. Use an outline and normal words for all others.                               | A floating box over the map                              |
| Line of actions | Lower edge of a form     | Put Cancel left and the main action right, with the same width. Keep the line in sight while the fields scroll.                                      | Save at the top or above Cancel                          |
| Field           | Line on a form           | Draw one ink line below the value. Keep 88 pixels from one label to the next: 20, 4, 48 and 16. Leave 4 pixels before help or an error.              | Placeholder as the only label                            |
| Check box       | Box on a form            | A 24 pixel square with our own check. Show the state in words too.                                                                                   | The box of the browser                                   |
| Window          | Scrapbook leaf           | Stand 16 pixels inside each edge, at the lower end of the screen. Use one light line, one large title and a scrollable body. Restore focus on close. | A second open window                                     |
| Ticket window   | Sheet of the traveller   | Take all the width of the phone, because a PDF needs it. Draw one line below the heading.                                                            | A frame around the ticket                                |
| Ticket          | Perforated booking stub  | Keep 16 pixel insets and a 40 pixel code line. Omit the code if the group cannot see it.                                                             | Stops without a ticket                                   |
| Stamp           | Booking mark             | Print one word on a double outline. Only a confirmed booking gets a stamp. Keep it clear of the code.                                                | A sign inside, a cancelled booking or a promise of entry |
| Note            | Strip of tape            | Use 17 on 24 with room for every line. Omit the tape when the note is empty.                                                                         | System text and controls                                 |
| Notice          | Correction in the margin | Use 20 or 24 pixel lines. Reserve 48 for each action. Keep a test day visible in reverse ink.                                                        | Map overlays and covered buttons                         |
| Empty state     | Blank index line         | Pair a 17 pixel explanation with one 48 pixel action after an 8 pixel gap. Hide it when content arrives.                                             | Decorative placeholders                                  |

Keep the same action size at rest, on focus, on press and while saving.
Preserve the existing roles and names for links, tabs, switches, checkboxes and buttons.
Show focus on both papers. Announce a change with the existing status region.
Keep a field label visible when the field is empty, full, read only or invalid.
Use a single underline for text and dates. Keep the full focus ring and give buttons their own outlines.
A window has one scrolling body. Keep its action row separate. Return focus to the control that opened it.
Show a reason beside a disabled action. Announce a failure and keep the entered value.
When the keyboard opens, scroll the active field into view and keep the way back visible.
Read the bottom inset through `--safe-bottom`. The shell and each full screen window apply it once.
Keep `viewport-fit=cover`. Firefox on Android can report the system bar even when the page ends above it.
The shared value handles the [Firefox issue](https://bugzilla.mozilla.org/show_bug.cgi?id=2057232).

## Changes of state

- Give one way to make a trip: the form "New trip" with a name and dates. "New" in the import opens the same form.
  Edit trip holds the destinations. The page of the trip holds the days and the stops.
- Start an empty library with the framed world map, New trip and Import. The first trip gets its pin on this map. Draw no pin and no route before that.
- Keep dates and Add stop when a trip has no places.
- Show the plan while a map loads. Keep the times, route marks and list when a tile fails.
- In a saved area, keep the map offline. Tell the traveller what still works outside that area.
- Reserve a line for an update. Give a test day its own band and a way to end the test.
- At 320 pixels, wrap the label first. Keep the action and the number on screen.
- Below 416 pixels, try four dates above three. Keep arrow keys in date order across the break.
- Reserve space below the title for search results, a retry message or a message about the signal.
- Keep both forms of a name together where possible. Let Ueno (上野) wrap before it reaches a control.
- Give search, busy area and street photo messages their own rows above the plan. Check all three together at 320 and 390 pixels.
- Keep trip pins clear of the list. When all trips cannot fit, show the current or next trip.
- Selecting a trip moves the map to its pin. Test a tap at 320, 390 and 565 pixels as well as on desktop.

## Motion

Show the destination immediately. Use a short change of ink for feedback.
Never delay the next stop until the map arrives. Reserve space before a tile or a font loads.
With reduced motion, change panels in place. Never require a swipe to reach another day.

## Never

- Never cover a place with the trip title, day selector or map tools.
- Never add hills, a permanent compass, a texture or a colour for each kind of stop.
- Never add an empty ticket, stamp, note, map or row as decoration. The empty library is the one exception.
- Never round a corner except on a road sign or stamp. Only paper on paper casts a shadow.
- Never use handwriting for a warning, price, clock, booking code or action.
- Never shrink a label to fit. Wrap it or move a secondary fact one tap deeper.

## Proof

These are layout samples. They use [Portugal Sample](../../tests/fixtures/portugal-sample/) and local map sketches.
The flight has a booking code. The tape repeats two stops from the plan as a sample note.
The trip has 40 stops. The one-stop view keeps the aquarium. The twelve-stop view keeps days one and four.
Repeat nine stops to test 49. Choose a sample state to see a longer title or another writing system.

Explore the tabs, day links and stops. Search uses sample places. The flight code copies on request.
The samples leave changes and directions off. They never read or write trip storage.
Check real map labels, distances, paper marks and the lettering again on the chosen screen.

Install the project dependencies and the Playwright Chromium and Firefox browsers. Run the check from the repository root.

```sh
node scripts/check-look-samples.mjs
```

The check opens local files with the network off. It writes screen pictures, grid overlays, `report.json` and `misses.txt` to the temporary directory.
Pass a directory as the first argument to keep the proof elsewhere.
Add `--review` for a short comparison at 565 × 1030 in Firefox at night and 390 × 664 in Chromium by day.
The full check keeps the 320, 360, 390, 412, 565 and 1280 pixel widths.
At 565 pixels the index adds the weekday and first stop time. The strip adds end times and place names.
Turn the ticket perforation upright to put the copy action next to the flight details.
The report lists box edges, text baselines and contrast for each line. A clean run leaves the list of misses empty.
A control case shifts a heading one pixel and hides its ink against the paper. The check must detect both changes.

Compare day, night and grey on the same phone. Then show the picture alone to a new reader for five seconds.
Ask for the trip, the day and the next stop. Record the answer before showing a second version.

Keep the new runtime files under 120 KB in total. Use local files that still work in flight mode.

For each new screen check both editions, long names, text enlargement, keyboard focus and the smallest phone.

The test `tests/e2e/one-shape.spec.ts` measures the windows, the line of actions, the fields and the buttons.
