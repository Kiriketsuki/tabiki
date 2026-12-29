# Who can use Tabiki

[Issue 562](https://github.com/Kiriketsuki/tabiki/issues/562) covers the screens, the windows and the map.
We used Portugal Sample and its test bookings.
The measure is [WCAG 2.2 at levels A and AA](https://www.w3.org/TR/WCAG22/).
An automatic check can miss a fault. It cannot tell us what a person hears.

## What blocked a person

The first check used the app at `0355c80e`. We also tried 312% text before the changes for the largest phone size.
The list includes faults that we found during the repairs. The biggest loss comes first.

1. A person could open all 40 stops by keyboard. On each day they could not move from Plan to Bookings or Budget.
   The other tabs skipped Tab, and the arrows, Home and End did nothing.
   After Enter on Open all days, the keyboard stayed on Close all days. The button went below the part in view.
   The phone page for licences left the focus on the page itself. A step back lost the link to the licences.
   A person who made the letters larger could lose sight of Keep my trips and the name of a part.
   On the iPhone, a tap on Back gave focus to the licence link. The note about backups then pushed it below the bar.
   In Make a report, Tab could skip the file. With double text it could also start in the middle of the file.
2. The largest text on an iPhone left the trip list at its usual size.
   At 320 pixels with double text, a warning covered Name. Edit and Replace lost letters.
   The ticket name had room for one letter. The choices below a short plan covered its stops.
   At 312%, Plan had no room for the stops. At 320 pixels, the list had a height of zero.
   On Today, the time and the word Fixed left only one letter on each line of the stop name.
   A long notice could cover the page and the bottom bar. A person could miss Reload after a problem with the database.
   With the window open, a change of size could leave a strip of eight pixels for the name of the day.
   Some large words on buttons went past the edge. Two examples were Search and Import.
   At the largest size, the heading Settings could break in the middle of its only word.
   A first change to titles hid the heading when a trip or a booking did not exist.
   In the import preview, the day name ran down the page one letter at a time.
   Back and Import could cover the warning about a price. Even the word Everything could break in two.
   The ring of the next stop could cross the first digit of its time.
   After a change to the ticket notice, a long list of names could hide OK on a small phone.
   The keyboard could skip the name of a new ticket. Then a person could not read the end of a long name.
3. The map named the cities. The list lacked the ways between stops.
   Focus could leave a place and move to the plan below. A stop off the map could also lose focus.
   When the text grew, Busy areas kept the focus but the button could go out of sight.
   The frame of the map hid its focus line. On a phone on its side only part of the small map could fit.
   A late notice could cut off the top of a pin at 320 pixels. It could also interrupt a drag.
   With large text, Tab could show the middle of a stop and leave its time above the part in view.
   A date above a two-line day name could leave part of the name behind the bar, even when both lines fit the list.
   In WebKit the first Shift and Tab together after a click left Close without a visible line.
4. A person had to drag a folder. The four choices of how to import a trip ran into each other.
5. On 25 screens or windows the name of a control left out some of the words on it.
   For example, a person could see Add and the reader had only New trip or import.
   By hour left the end time out of the name.
6. The line for the selected tab went away in forced colours.
   With less motion, a change of theme could briefly hide Back to bookings and the name of the flight.
7. The notice of a new version and the message about the signal could arrive before a reader could follow them.
   The same update could come back into the message after a slow page or the loss of the signal.
   A search put the results and the count in the same message.

## Seven days with the keys and with the names

After import, the first walk used only the keyboard. We started each day at Today with the clock set for that day.
The second walk chose each control by its role and name.
Before the repairs, that walk could choose Bookings even when the keyboard skipped its tab.
That walk reads the words in the browser tree. It cannot reproduce the voice or gestures of a reader.
The keyboard walk recorded 300 positions in Chromium, 321 in Firefox and 316 in WebKit.
That check looked for an outline and a clear point in the middle of each control.
It missed the focus line under the frame of the map and the time at the start of a long row.

We walked all seven days again in three browsers at 200% with more contrast, at 312% and with the phone on its side.
We repeated the walk by name at 312% with more contrast.
Chromium also ran the walk at the width of an open foldable phone, on a tablet and with forced colours.
All 15 walks reached the 40 stops, the bookings and the budget.

For each day, check the next stop on Today, its time, address and booking code.
Open every stop in order. Check its name and times. Close it and find the same row.
Open Budget and Bookings. Find the booking and its code.

| Day in May | Stop on Today                     | Stops | Keys before | Names before | Keys after | Names after |
| ---------- | --------------------------------- | ----- | ----------- | ------------ | ---------- | ----------- |
| Mon 10     | Leave bags at Sample House Lisbon | 6     | Blocked     | Booking      | Done       | Done        |
| Tue 11     | Jerónimos Monastery               | 6     | Blocked     | Booking      | Done       | Done        |
| Wed 12     | Pena Palace                       | 6     | Blocked     | Booking      | Done       | Done        |
| Thu 13     | Oceanário de Lisboa               | 6     | Blocked     | Booking      | Done       | Done        |
| Fri 14     | Check in at Sample House Porto    | 6     | Blocked     | Booking      | Done       | Done        |
| Sat 15     | Livraria Lello                    | 6     | Blocked     | Booking      | Done       | Done        |
| Sun 16     | Fly home on EX102                 | 4     | Blocked     | Booking      | Done       | Done        |

Blocked means the keys stopped at the tabs. Booking means the check found every stop and the booking.
Done means the test reached all the stops and the booking, and found the words above.
The three browsers are Chromium, Firefox and WebKit.

## How to read the table

The table gives the results of the full survey. The sections below also describe the later checks and repairs.
A dash means that this check has no result. Check means that a person must look at a finding.

- Tree counts the browsers that gave the roles, names and order of the parts.
  Chromium also gave its full tree. A count does not mean the phone said all the words.
- Keys names the check. Walk starts from Today. Back tries Escape and the step back.
  Tab follows the focus on the page or inside a window. Enter, Type and Escape use that control directly.
  Open means that the check opened the page. Tap means that the check used the map. File uses a test file.
- At 320 by 568 pixels, 200% and 312% give the size of the text in the browser.
  The second size is close to the largest text on the test iPhone.
  Fit checks the width and the middle of each visible button in the bottom bar.
  Fit R means we checked the size again after Firefox drew the larger letters.
  A button can use the margin for a finger. The test checks the edge of the screen.
  A long title can still end in dots. Edit trip and the tree have the whole name.
- Day and Night use axe. Clear means that axe found no fault under the rules of the test.
  The test keeps each A and AA rule, and each other fault that axe calls serious or critical.
  Part means that the same checks passed, but axe could not tell the contrast of some words.
  We checked the colours of the paper separately. A person must still check words over a picture or a map.
  In the colour columns, R marks a second check after WebKit showed ink from the old theme on the new paper.
  We asked WebKit to paint the page. Then axe checked the contrast of all the words again.
  Six rows have R under Night. Six have R under More. Four rows have both.
  We later fixed the flash and removed the second check from the regular test.
- More checks the contrast of the text on both papers with more contrast on.
  Only Chromium ran the check in forced colours.
- Motion checks for a running effect with less motion on. Still allows a change of up to 0.01 milliseconds.
- Side, Fold and Tablet check the width at 664 by 320, 717 by 800 and 1024 by 768.
  Fold uses the inside width of an open phone. No test here checked a hinge.
- App marks a tree from the app on a virtual Android phone or iPhone.
  A means Android and I means iPhone. Use the list below to check the voice.

| Screen or window                        | Tree | Keys   | 200%  | 312%  | Day   | Night  | More    | Motion | Side | Fold | Tablet | App |
| --------------------------------------- | ---- | ------ | ----- | ----- | ----- | ------ | ------- | ------ | ---- | ---- | ------ | --- |
| First visit                             | 3    | Tab    | Fit   | Fit   | Part  | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Trips and pins                          | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| Filters and years                       | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Add menu                                | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| New trip                                | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Where to and Places                     | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Edit trip                               | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Calendar for End                        | 3    | Escape | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Invalid date                            | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Delete trip                             | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Leave trip form                         | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Plan and map                            | 3    | Walk   | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| One day and list                        | 3    | Walk   | Fit   | Fit   | Part  | Part R | Clear R | Still  | Fit  | Fit  | Fit    | A I |
| Time of the next stop                   | 3    | Tab    | Fit   | Fit R | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| All days open                           | 3    | Tab    | Fit   | Fit R | Part  | Part R | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| By hour                                 | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Whole trip                              | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Name and notes of a day                 | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| New stop                                | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stop details                            | 3    | Walk   | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| Delete stop                             | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Edit stop                               | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Save fails                              | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Leave stop form                         | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stops off the map                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Place on the map                        | 3    | Back   | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Find a place                            | 3    | Tab    | Fit   | Fit R | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Stops and ways                          | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Stop on the map                         | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Way to the next stop                    | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Busy areas                              | 3    | Tab    | Fit R | Fit R | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Street photos unavailable               | 3    | Tab    | Fit   | Fit R | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Search results                          | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Place and choice of day                 | 3    | Back   | Fit   | Fit   | Part  | Part R | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Save map                                | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Bookings list                           | 3    | Walk   | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| Bookings by date and stamp              | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear R | Still  | Fit  | Fit  | Fit    | -   |
| Booking details                         | 3    | Walk   | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| Edit booking                            | 3    | Tab    | Fit   | Fit   | Part  | Part R | Clear R | Still  | Fit  | Fit  | Fit    | -   |
| Choose stops for booking                | 3    | Tab    | Fit   | Fit   | Part  | Part R | Clear R | Still  | Fit  | Fit  | Fit    | -   |
| Leave booking form                      | 3    | Tab    | Fit   | Fit   | Part  | Part R | Clear R | Still  | Fit  | Fit  | Fit    | -   |
| New booking                             | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Booking missing                         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| File of a booking                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Budget                                  | 3    | Walk   | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| Budget form                             | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Today                                   | 3    | Walk   | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Fixed stop on Today                     | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Today with a flight                     | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Ticket on Today                         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stop in the list on Today               | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stop with missing time                  | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Add time or place                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Notes for today                         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Start later                             | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Later from the next stop                | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stay longer                             | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Add a stop on Today                     | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Add a stop on Today, at Save            | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Test day on Today                       | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Change test day                         | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| End test with changes                   | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Settings                                | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| Back up everything                      | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Choose a day                            | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Delete all trips                        | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Compare with backup                     | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Import a file                           | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Import text                             | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Preview an import                       | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Compare trips                           | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Import a folder                         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| File did not arrive                     | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Share this trip                         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Open a shared trip                      | 3    | Open   | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Sharing without signal                  | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| No signal and return                    | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Put Tabiki on the home screen           | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Install with no signal                  | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| The database did not open               | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| No space for an update                  | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| New version ready                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Words that the app could not save       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Slow page                               | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Page did not load                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Phone full above a form                 | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Missing trip                            | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Privacy page                            | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| A file waits for a booking              | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Which booking gets this file            | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| The ticket save failed                  | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| No booking for a ticket                 | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| A ticket did not arrive                 | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Many tickets after the app closed       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Open source licences                    | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A I |
| One licence and its terms               | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| No part matches the name                | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| The licences did not open               | 3    | Back   | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Price left out of an import             | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | A   |
| Make a report                           | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| The app could not open the page         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Sign in to share a trip                 | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Choose what to show the group           | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Link for the group                      | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| A change to share                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stop a link                             | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| A link that the planner stopped         | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Check these lines                       | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Another phone published first           | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Open trip from a link                   | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Plan of a trip from a friend            | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Stop in a trip from a friend            | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Bookings in a trip from a friend        | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Booking from a friend                   | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Today in a trip from a friend           | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Next stop from a friend                 | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Trips with a trip from a friend         | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| Remove this trip from my phone          | 3    | Tab    | Fit   | Fit R | Part  | Part   | Clear R | Still  | Fit  | Fit  | Fit    | -   |
| Open a trip in the browser              | 3    | Tab    | Fit   | Fit   | Part  | Part   | Clear   | Still  | Fit  | Fit  | Fit    | -   |
| This trip is not on this phone any more | 3    | Tab    | Fit   | Fit   | Clear | Clear  | Clear   | Still  | Fit  | Fit  | Fit    | -   |

## Where the check stopped

The checks give the names, roles and order on the test phones. They also count changes to a message.
They cannot prove which words a person hears, whether a reader says them twice or how the focus follows a finger.
The fold check used the inside width of a phone in a browser. It did not test a real hinge.
A person still needs to try the steps below on each phone.

On 57 screens or windows axe left a question about the colour of some words.
The columns for Day and Night show where. A person still needs to look at each mark on the maps.

In nine forms, a check of the date field found transparent digits under the words of a date.
The visible words used the main ink on both papers. With focus, the field shows the digits instead.
The [date test](../tests/e2e/date-field-keyboard.spec.ts) checks the change in both directions.

Axe left a question about focus behind 32 windows.
In 31 of them we checked the first control and 337 moves with Tab and Shift+Tab in each browser.
Every move kept the focus inside the window, in view and with a line around it.
Two windows opened by a tap showed the line on the first key press.
For the calendar, the [check with the keys](../tests/e2e/date-field-keyboard.spec.ts) used Tab, the arrows and Escape.

Axe could not compare the words on the charts with the names it found.
The [check of the names](../tests/e2e/keyboard-stop.spec.ts) reads the monastery and both times in By hour.
In Whole trip it reads the day, date and count, then looks for those times in the description.
These checks use sample stops. A person must still listen to both charts.

On six screens for sharing, axe could not compare the names of the switches with every word on the buttons.
Each tree gave the names Booking codes, Costs and Notes.
The rest of the text explains the choice. Each switch gives its state separately.
We opened and changed only test links. A test took the place of the service for sharing.

The licence check used two sample parts and their terms in a browser.
The test also checked what happens when the file with the licences does not open.

The ticket check gave the app a sample file, a list of names or a message that the file did not arrive.
It used the same calls as the phone. It did not move a file between two real apps.

On six pages Firefox first gave the time the width it had at the previous text size.
The stop was outside the part in view. We read the width again, moved to the stop, then changed the size again.
Each time the clock text fit after Firefox drew the page. Its right edge stayed at or below 302 of the 320 pixels.

Before the page settled, Firefox gave a height of 21 pixels for Plan behind Busy areas at twice the text size.
The same check passed after the next change of size. We opened Busy areas again. Escape returned to Find a place. Plan then had 183 pixels at double size and 208 at 312%.
In each browser we opened a stop on the same page. Escape returned to that stop.

## What the checks found

The regular [browser test](../tests/e2e/accessibility.spec.ts) checks 22 screens and views in each theme.

In a [run with the map tests](https://github.com/Kiriketsuki/tabiki/actions/runs/52524320610), Firefox missed Change on all three tries. The recording still showed “Opening the budget…” after five seconds.
The test now opens Budget from Bookings in the same trip.

We [ran the screen test on its own](https://github.com/Kiriketsuki/tabiki/actions/runs/52538521230). It took 11.7 seconds in Chromium, 19.3 in Firefox and 20.2 in WebKit.
We [ran it with the other tests](https://github.com/Kiriketsuki/tabiki/actions/runs/52537508212). It took 22.2 seconds in Chromium, 55.4 in Firefox and about 78 in WebKit.
The other tests also opened Budget from a link and checked the amounts. The limit for the screen test stayed at two minutes.
The 19 files gave 168 passes in Chromium, 162 in Firefox and 160 in WebKit. No check needed a second try.
Firefox skipped six checks. WebKit skipped eight. Chromium ran them all.

To check axe, we gave it pale words by day and a button without a name at night.
It found both faults and saw both repairs. When we took the name away again, it found the fault in both themes.
The [window tests](../tests/e2e/windows.spec.ts) also check the names and the path of the focus.

### Map and focus

- The first notice that Tabiki works without a signal can make the map shorter.
  At 320 pixels, [the top pin](https://github.com/Kiriketsuki/tabiki/actions/runs/52512831641) started 17 pixels above the map. A drag could end before Tabiki saved the position.
  [After the repair](https://github.com/Kiriketsuki/tabiki/actions/runs/52515366564), both pins stayed inside at 320, 390 and 565 pixels by day and by night.
  If a notice comes during a drag or a zoom, Tabiki waits for the move to end. It then keeps the chosen position.
- With [less motion](https://github.com/Kiriketsuki/tabiki/actions/runs/52517481766), Chromium put the top pin two pixels above the map at 320 pixels on both papers.
  At 390 pixels, the pin stayed 12 pixels inside the map. The map kept the old scale at both widths.
  We [held back the map or the notice](https://github.com/Kiriketsuki/tabiki/actions/runs/52520102889) for one second. Chromium and Firefox kept the old scale with and without motion.
  The [next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52521165260) found another case at 390 pixels with the usual motion. On the first try both browsers cut off two pixels.
  We [gave the credits another line](https://github.com/Kiriketsuki/tabiki/actions/runs/52523306095) and took it away before the notice. Neither browser changed the scale.
  The map now follows the space on the page until a person moves the map or the sheet. It has no timer.
  In [the same check after the repair](https://github.com/Kiriketsuki/tabiki/actions/runs/52524320610), both browsers kept both pins in view at 320, 390 and 565 pixels.
  In a separate check at 1280 pixels, a notice could come between the first look at the scale and a key press.
  We [waited for the notice before pressing Down](https://github.com/Kiriketsuki/tabiki/actions/runs/52526316701). The notice changed the scale. The key lowered the sheet and kept that scale.
- On Trips, each trip pin has a row in Your trips. On Today, the name of the next stop leads to its map.
  The map of the trip names Lisbon and Porto. Both names also stand in Destinations in Edit trip.
  A saved place with no day stands in Choose a day for these places.
- Find a place has a list called Stops and ways. It uses the points before the map puts them in groups.
  The list gives the day, stop number, name, place and address when they exist.
  A way gives its other stop, how to travel, the distance and the time.
  A straight line has its own words. So does a way that is out of date.
- The list of places below Search and the places on the map use the same answers.
  The button for a result leads to its name and the choice of day.
- Left and Right move through the parts of a trip. Home and End reach the first and last parts.
  If a person changed the budget, the question about the new words comes first.
- Enter on Open all days keeps the button above the bar when the map comes back. Space closes the days.
  A tap still keeps the same day in view.
- On the plan, the line for keyboard focus runs inside the frame of the map.
  A tall heading scrolls with the stops. The date scrolls if it takes more than half of the list.
  It also scrolls if that makes room for the whole name of the day.
  A longer name can fill several screens. The date stays while a person reads that day, as long as the stops have room.
  On a long stop, the first lines with its number and time come into view.
- In Make a report, Tab goes from What happened? to the first line of Report file. End shows the last line.
  Escape gives the focus back to Make a report. We did not send a report.
- On the phone, Enter on Open source licences puts the focus on Back to Settings.
  That button and a step back both return the focus to the link.
  The link stays in view if a note about backups arrives after a tap on Back.
  The name of a part stays in view with larger letters.
- In Settings, the question about all trips puts the focus on Keep my trips.
  Escape and a step back both keep the trips and return the focus to Delete all trips.
- A place takes focus when its window opens. Escape and the step back both close the top part first.
  The window tests check that focus stays inside and goes back to the control that opened the window.

### Words and messages

- The monastery has the words “09:30 to 11:00”. The flight has “Departure” and “Sun 9 May, 23:50”.
  In Whole trip, the day has a description with the times of the marks, including a stop that ends the next day.
  Only a person can tell whether a voice says the names of the day and month or reads the letters.
- End gets the focus and the mark for an invalid value. Its description gives a reason and an example.
  It also gives the first date that works.
- The web app gives notice of an update on its own line. The button sits outside that message.
  The test checks that the line exists before the words arrive.
  A slow page and a lost signal can hide Update. When it comes back, the words are still there for the person to read.
  The message below the map has a line of its own before the signal goes.
- Two losses of signal gave one message. Two returns gave one more.
  The failed save gave one alert. The search count and the buttons for the places have separate parts.
  These counts describe changes to the page. A real reader can still miss a change or say it twice.

### A change of theme with less motion

In an [earlier check](https://github.com/Kiriketsuki/tabiki/actions/runs/52529636309), axe found dark words on dark paper and light words on light paper.
We [watched the booking without axe](https://github.com/Kiriketsuki/tabiki/actions/runs/52534791969) at 320, 390 and 565 pixels. We changed to night and back to day.
With less motion, each part had a transition of 0.01 milliseconds. The words could start to change colour after the paper.

In WebKit, the title or Back to bookings kept the old ink in 45 of the 108 frames we checked.
The same readings caught six frames in Chromium and none in Firefox. The recordings showed more.
The link was hard to see in the first picture of all six changes in WebKit and Chromium.
It also faded into the paper in Firefox at 565 pixels on the change to night.

With less motion, Tabiki now changes the ink and paper together. The usual motion stays the same.
In the [same check after the change](https://github.com/Kiriketsuki/tabiki/actions/runs/52537508212), the link and title stood out in all 18 first pictures. All 324 readings had the right ink.

The [test of the first frame](../tests/e2e/theme-start.spec.ts) reads both colours when the paper changes. It runs without axe.
The screen test keeps the first answer from axe. It does not try a colour again.
The measurements used two extra test files. We removed them after the comparison.

### Colour and size

| Part on paper                 | Day        | Night      |
| ----------------------------- | ---------- | ---------- |
| Quiet words                   | 5.97 to 1  | 9.00 to 1  |
| Line of a field               | 12.65 to 1 | 13.95 to 1 |
| Focus                         | 6.25 to 1  | 7.66 to 1  |
| Fine line between parts       | 1.72 to 1  | 2.24 to 1  |
| Fine line with more contrast  | 4.41 to 1  | 6.64 to 1  |
| Quiet words on the bottom bar | 5.33 to 1  | 7.17 to 1  |
| Focus on the bottom bar       | 5.58 to 1  | 6.10 to 1  |

These ratios use the colour values of the two themes.
The fine line only separates parts of the page. The line below a field uses the main ink.
More contrast gives the quiet words the main ink and makes the focus line thicker.
We made Chromium ignore the function that mixes colours.
[The empty box for plain letters](https://github.com/Kiriketsuki/tabiki/actions/runs/52514325855) kept a solid line in the main ink of each paper.
In forced colours a line under the selected choice stays when a shadow goes away.

In Settings, Plain letters for names starts off.
It gives the names and notes the same letters as the rest of the page.
Each device keeps its own choice. The size of the text stays the same.
[Delete all trips](https://github.com/Kiriketsuki/tabiki/actions/runs/52512492306) kept the choice of letters and colours after both windows opened again.

### Large text and keys

- At 320 pixels with double text, a person can scroll from the Name field to the warning and Save.
  The title of a missing trip or booking has the full line.
  The bottom bar keeps the enlarged names on one line. At wider sizes they have room to grow further.
- When a block is too short for the words on the hour chart, a narrow screen shows the same stops in time order.
  The name and both times can use more than one line.
- On Today, a fixed stop can have its name on a line below the time.
  A ticket can have its name on a line above Download and Close.
- If a notice needs more space, the person can reach it with Tab and scroll through its words.
  The line for an update adds a stop only when its words need to scroll.
- The import preview gives the day, name and price a line each when the columns get too narrow.
  In the open day, the times can also take their own line.
  If a booking has two prices, the warning stays in view as the text grows.
  Show and Hide have room below the warning.
- Import and Search can take a line of their own. The credit below a map grows with the letters.
  A window leaves room for the current field when the text grows or the keyboard opens.

### On the test phones

Android used its own text setting. Its body text grew from 17 to 34 pixels.
The title grew from 32 to 64 pixels. The middle of each action in the bar stayed in reach on each page.
While a window was open, the bar behind it did not take a tap.
The Android check used `uiautomator dump` to read the parts that the phone could see.
The first 19 trees contained words. The tree for the map gave “Stop 1”, “Arrive in Lisbon”, “On foot” and “2 min”.
The flight gave the dates and times. We also checked a width of 320 pixels and a side view of 568 by 272 pixels.

We read eight more Android trees at 34 pixels. On the import page we read the warning about line 28.
In Settings the first answer was Keep my trips. We chose it and checked that the trip stayed.
The licence page gave the search field, number of parts and terms. We opened a part and turned the phone on its side.
Back to Settings put the focus on Open source licences. The bottom bar still had three buttons in reach.

The iPhone check used the tree of the app from XCTest.
We changed the size in Settings and opened the same trip list again.
On the iPhone the body text grew from 17 to 53 pixels.
The middle of each button on the bottom bar stayed in reach at both sizes.
We read ten trees. Three show Settings, before and after the change to plain letters and with the phone on its side.
The switch changed from 0 to 1. The stop window had its name and Close had focus.
The booking gave the words “Sun 9 May, 23:50” and “Mon 10 May, 09:10”.

At 53 pixels, OpenFreeMap and OpenMapTiles each fit on one line by day and by night.
The link for OpenStreetMap contributors used two lines.

The iPhone showed 48 parts. Its tree gave Back to Settings, Find a part or licence and the count.
We read the tree with the phone upright and on its side.
With the largest text, the backup note in Settings used 1039 points.
On the first return the licence link had focus 958 points below the top of the bottom bar.
We tried the same steps with the repair. The link kept focus. It began at 681 points and ended at 741.
The bottom bar started at 767 points. The whole link stayed above it.

## A short check with TalkBack or VoiceOver

Use only Portugal Sample on a test phone. Use TalkBack on Android and VoiceOver on iPhone.

1. Open the trip. Listen for its name and dates. Check the words on each button against what you hear.
2. Find the monastery on Day 2. Listen for 09:30 to 11:00. Open it and go back to the same stop.
3. Open the flight to Lisbon. Listen for Sunday 9 May at 23:50. The date and time belong together.
4. In Edit trip, type a word in End. Save. Listen for the reason, an example and the first possible date. Correct it.
5. Open Find a place, then Stops and ways. Find a group and a way. Search. Listen for the count once.
6. Turn the signal off and on. Listen once per change. If a save fails or an update appears, listen once for that too.
7. Open a sample ticket from another app. Read the whole name. Find its booking.
8. Set the largest text. In Find a place, choose Busy areas. Turn the phone on its side. Find that button and use the bottom bar.
9. In Settings, choose Open source licences. Find a part. Read its name, version and terms.
   Tap Back to Settings. Check that the link stays in reach when the backup note appears.
   Open Make a report. Read from the first line of Report file to the end. Close without saving.
10. Turn on Plain letters for names. Read a trip, Today and a booking. Open the app again. Check that the choice stayed.

Note the phone, system version, reader, screen and any wrong or missing words.

## Runs

- The [first set of screens](https://github.com/Kiriketsuki/tabiki/actions/runs/52329319360)
  and [second set](https://github.com/Kiriketsuki/tabiki/actions/runs/52330649142) gave the first table.
  These runs include failed steps. We counted only the screens that gave results.
- [Pictures before the changes](https://github.com/Kiriketsuki/tabiki/actions/runs/52333720023)
  and [the first tests of the faults](https://github.com/Kiriketsuki/tabiki/actions/runs/52335369449)
  show the failures at 320 pixels.
- The [Android app](https://github.com/Kiriketsuki/tabiki/actions/runs/52329717757)
  and [iPhone app](https://github.com/Kiriketsuki/tabiki/actions/runs/52329931244) gave the original text sizes.
  The [first trees of the iPhone](https://github.com/Kiriketsuki/tabiki/actions/runs/52334735663)
  covered Trips, Plan and the first day before a step opened the wrong window.
- [More contrast and 312% text](https://github.com/Kiriketsuki/tabiki/actions/runs/52342434938) shows the page before the changes to those settings.
  This run stopped early. It saved the 54 pictures for the three widths and both themes before it stopped.
- The [walk with keys and names](https://github.com/Kiriketsuki/tabiki/actions/runs/52384525089) used every stop and booking.
  It found hidden fields and a problem with the focus on the map.
  The [separate check of a trip pin](https://github.com/Kiriketsuki/tabiki/actions/runs/52420801024) ran all seven steps of the Japan example.
- The [first check of the buttons](https://github.com/Kiriketsuki/tabiki/actions/runs/52390419270) used the largest text in a narrow window.
  The [next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52397621403) tried the fields and buttons again in all three browsers.
  The [check in the regular test](https://github.com/Kiriketsuki/tabiki/actions/runs/52388737591) also used a button without a name and text with too little contrast.
  Each browser found both faults on both papers. The faults only appeared on a test page.
- The [check of long ticket names](https://github.com/Kiriketsuki/tabiki/actions/runs/52407135642) found that a notice could hide OK.
  The [next check of that notice](https://github.com/Kiriketsuki/tabiki/actions/runs/52410229916) used Tab to reach the whole button after the last name.
- The [first check of Open all days](https://github.com/Kiriketsuki/tabiki/actions/runs/52421645458) found the focus above the screen.
  The [next check on the long trip](https://github.com/Kiriketsuki/tabiki/actions/runs/52429788760) also checked where a person who tapped kept reading.
- The [check of the import warning](https://github.com/Kiriketsuki/tabiki/actions/runs/52446094909) found the bottom of the warning behind the buttons.
  It also found the same update in the live message three times.
  In the [next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52447033686) the update went into the live message once.
  At 390 by 664, the three pictures in Chromium still matched the ones from before that repair.
- We followed up a test that had to run twice in WebKit.
  The [comparison in WebKit](https://github.com/Kiriketsuki/tabiki/actions/runs/52448708703) opened Day 8 with and without a date.
  We tried each case 12 times on main and 12 times with these changes. The stop opened on all 48 tries.
  WebKit gave a second notice about a change of size on four tries on main and two on this branch.
  The regular test still allows only one.
- The [Android check](https://github.com/Kiriketsuki/tabiki/actions/runs/52384536353) gave 19 trees and the [iPhone check](https://github.com/Kiriketsuki/tabiki/actions/runs/52379384216) gave ten.
  The [first look at the credits](https://github.com/Kiriketsuki/tabiki/actions/runs/52385475589) showed a break inside OpenFreeMap.
  The [next iPhone pictures](https://github.com/Kiriketsuki/tabiki/actions/runs/52402918787) show the whole name on one line at 53 pixels by day and by night.
- The [first check of Make a report](https://github.com/Kiriketsuki/tabiki/actions/runs/52471260067) missed the file with Tab.
  The [check at double text size](https://github.com/Kiriketsuki/tabiki/actions/runs/52480781992) reached the middle of the report and missed the start in all three browsers.
- The [first check of the last day](https://github.com/Kiriketsuki/tabiki/actions/runs/52474327514) lost the time at the start of a tall stop.
  The [walk with the larger letters](https://github.com/Kiriketsuki/tabiki/actions/runs/52476203926) reached the stops. After a restore the whole plan could still move up.
- The [survey after set 15](https://github.com/Kiriketsuki/tabiki/actions/runs/52478366808) covered 101 screens and windows. All 15 walks through the seven days finished.
  In Chromium the test measured the notice of an update before the letters had loaded.
  At all three stops after the page settled, the notice was 65 pixels high. The live message gave the update once.
  The [next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52480781992) waited for the letters and checked the same notice again.
- The [check with a group](https://github.com/Kiriketsuki/tabiki/actions/runs/52480090995) added 19 screens for the planner and a friend.
  We checked the same trip in a link, on the phone and after the planner stopped the link.
- The [check in Android](https://github.com/Kiriketsuki/tabiki/actions/runs/52480041021) opened a licence and went back to Settings.
  The [check in Chrome on Android](https://github.com/Kiriketsuki/tabiki/actions/runs/52476728380) also used the full name of Add to start a new trip.
- The [comparison with set 15](https://github.com/Kiriketsuki/tabiki/actions/runs/52476275797) used two builds and the same trip in Chromium.
  At 390 and 565 pixels we compared 101 screens and windows by day and by night.
  Of 404 pairs, 322 matched at every pixel. A control or heading moved more than two pixels in 34 pairs.
  The new choice in Settings takes one line. Open all days keeps its button in view for the keyboard.
  We also checked the titles and the buttons on a phone of 320 pixels, with text up to 312%.
  Seven titles split a word at that size before the repair. No title in that check split a word after it.
- The [check of both ends of the report](https://github.com/Kiriketsuki/tabiki/actions/runs/52486116408) used 100%, 200% and 312% by day and by night.
  Tab reached the first line and End reached the last line in all 18 cases.
  This run also checked the map and the first stop after we opened a backup at four widths.
- The [first return from the licences on iPhone](https://github.com/Kiriketsuki/tabiki/actions/runs/52488040606) gave focus to a link below the bottom bar.
  The [next iPhone check of the licences](https://github.com/Kiriketsuki/tabiki/actions/runs/52495575625) used the largest letters.
  We read the page with the phone upright and on its side. We went back to the link in Settings.
- In [the check with a change of text size](https://github.com/Kiriketsuki/tabiki/actions/runs/52484363656), the trip stayed open while the letters grew.
  We checked the number, ring and start time together, with the map beside them.
- The [full check of the changed pages](https://github.com/Kiriketsuki/tabiki/actions/runs/52490849647) ran 30 regular test files before we found the last fault on the iPhone.
  Chromium passed 298 tests. Firefox passed 292 and skipped six. WebKit passed 290 and skipped eight.
  Both skipped the checks of a full phone during an update, forced colours, a tap on the calendar and the safe areas.
  WebKit also skipped two checks of a trip from a friend without a signal.
  Chromium ran all of them.
  The check of 22 views took 42 seconds in Chromium, 48 in Firefox and about 72 in WebKit.
- The [check of Fly home](https://github.com/Kiriketsuki/tabiki/actions/runs/52485232142) found part of the name behind the bar at 390 by 844.
  The [next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52486041230) followed Tab from the name to the map and the first two stops.
- The [first check by touch](https://github.com/Kiriketsuki/tabiki/actions/runs/52486041230) found that the date went out of view at double text size.
  The [next check](https://github.com/Kiriketsuki/tabiki/actions/runs/52488665148) kept the date of Day 2 above its first and last stops.
  All 15 walks through the week reached the 40 stops, the bookings and the budget again.
- The [second check of Street photos](https://github.com/Kiriketsuki/tabiki/actions/runs/52489560063) measured the time as Firefox drew the page at both text sizes.
- The [pictures of Day 2](https://github.com/Kiriketsuki/tabiki/actions/runs/52490185591) show the first and last stops at 320, 390 and 565 pixels in Chromium.
  At 320 pixels and 312% text the list on main had no height. We recorded that page before trying to open Day 2.
- The [check after a tap on Back](https://github.com/Kiriketsuki/tabiki/actions/runs/52495596217) used the phone view in a browser.
  The test made room for the late backup note above the licence link.
  We ran seven files in Chromium, Firefox and WebKit after the change.
- With a [tap after a press of Enter](https://github.com/Kiriketsuki/tabiki/actions/runs/52498194178), even the old link stayed in view.
  The browser kept the focus line for a keyboard. We tried a [tap on a fresh page](https://github.com/Kiriketsuki/tabiki/actions/runs/52499762544) at 320 and 414 pixels.
  With touch alone, all three browsers lost sight of the old link. The link still had focus.
  At 414 by 896 pixels, the top of the old link moved to 1771 or 1772 pixels. The repaired link stayed at 715 or 716.
- The [check with the backup note on a fresh page](https://github.com/Kiriketsuki/tabiki/actions/runs/52501178455) waited for the words about the iPhone.
  We tried the same steps with and without the change to the link. Only the repaired link stayed in view.
- The [first unit check](https://github.com/Kiriketsuki/tabiki/actions/runs/52503201453) stopped before the app could set the bar colours. The test phone could not report a change of text size.
  The app now reads the first size even on that phone. The [next unit check](https://github.com/Kiriketsuki/tabiki/actions/runs/52505130243) passed all 4436 tests.
  We also checked the headings of the booking groups and the window for street photos.
- The [first style check](https://github.com/Kiriketsuki/tabiki/actions/runs/52503201357) asked us to share the sizes for the warning about a price and the notice about a file.
  The [next style check](https://github.com/Kiriketsuki/tabiki/actions/runs/52505130265) passed. The import and the notice use the same sizes as in the pictures.
- After we moved the rule to the paper parts, we [checked the text size on the iPhone again](https://github.com/Kiriketsuki/tabiki/actions/runs/52505338644).
  The body grew from 17 to 53 pixels. The three buttons at the bottom stayed in reach.
- The [last run of 30 browser files](https://github.com/Kiriketsuki/tabiki/actions/runs/52505124779) covered the changes to the paper parts and the separate tap check.
  Chromium passed 299 tests. Firefox passed 293 and skipped six.
  WebKit passed 290 on the first try and skipped eight. The check of the map at 390 by 664 passed after two more tries.
  The two timeouts gave no measurement. The five seconds for the comparison included the wait for both parts of the page.
  We now wait for the map margin and the trip sheet to appear first.
  Then the same five seconds and the same limit of one pixel apply.
  The check of 22 views took 30 seconds in Chromium, 48 in Firefox and about 90 in WebKit.
