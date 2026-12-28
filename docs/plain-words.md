# Plain words

This list holds the words that change in the app. A person who only wants to travel understands each new word.

`node scripts/list-texts.mjs` prints every text that a person can see. It reads the source, so it also finds the text of a new screen.

**Status:** the owner approved the list. The app uses each section that says "In use". The other sections follow in their own pull requests.

## One name for one thing

| Name          | Meaning                                    | Words that go away                     |
| ------------- | ------------------------------------------ | -------------------------------------- |
| Trip          | One journey with its days                  | Field journal, itinerary               |
| Day           | One day of the trip                        |                                        |
| Stop          | One entry in the plan of a day             | Item, itinerary item, segment          |
| Place         | Where a stop is, or a result of the search | POI, pin, location, venue, coordinates |
| Destination   | A city or an area of the trip              |                                        |
| Way           | The line between two stops                 | Route thread                           |
| Booking       | A flight, a hotel, a table or a ticket     | Reference, reservation                 |
| Booking code  | The code of a booking                      | Confirmation, confirmation code        |
| File          | A document or a photo of a booking         | Attachment                             |
| Note          | A text of the person                       | Additional notes                       |
| Group         | The people who travel together             |                                        |
| Your currency | The currency for all sums                  | Home currency, base currency           |

## Rules

1. Only the first word has a capital letter: "Add booking", not "Add Booking".
2. A button says what happens: "Delete stop", not "Confirm".
3. An error says what is wrong and what to do. It starts with "Tabiki could not" when the app failed.
4. A text has no technical word, no code name and no short form such as "min" in a sentence.
5. The words of the share screen and the Today screen are the example. They stay as they are.

## Choices of the owner

| Word                | Proposal                             | Reason                                                              |
| ------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| `Field Journal`     | Your trips                           | It is a nice name, but it does not say what the list holds          |
| `Danger Zone`       | Delete all trips                     | The title then says what the section does                           |
| `Item`              | Stop                                 | The Today screen, the share screen and the merge already say "stop" |
| `Hold` on a booking | Not confirmed                        | The app knows only confirmed, not confirmed and cancelled           |
| `.trkip`            | "trip file", with `.trkip` behind it | A person must still find the file                                   |

## Trips page

**In use.**

| Old                                              | New                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| `Field Journal`                                  | Your trips                                                         |
| `Expand Field Journal`, `Collapse Field Journal` | Show your trips, Hide your trips                                   |
| `Continent filters`, `Tag filters`               | Show by continent, Show by tag                                     |
| `Unknown` (continent)                            | No place yet                                                       |
| `Americas`                                       | America                                                            |
| `Travel year waveform`                           | Your trips by year                                                 |
| `Expand waveform`, `Minimize waveform`           | Show the years, Hide the years                                     |
| `All-time`, `Year`                               | All years, This year                                               |
| `Trip pins`, `Trip pin {id}`                     | Trips on the map, {name of the trip} on the map                    |
| `Failed to load trips`                           | Tabiki could not open your trips. Close the app and open it again. |
| `Database not available`                         | Storage is unavailable. Reload Tabiki.                             |
| `New trip menu`                                  | New trip or import                                                 |

## New trip and edit trip

**In use.**

| Old                                                                | New                                                        |
| ------------------------------------------------------------------ | ---------------------------------------------------------- |
| `Give it a name and a rough window — edit later.`                  | Give the trip a name and dates. You can change them later. |
| `Update the trip name or dates.`                                   | Change the name or the dates.                              |
| `Couldn't read that date`                                          | Tabiki cannot read this date. Write it like 2027-05-10.    |
| `Toggle date picker`, `Open date picker`                           | Open the calendar                                          |
| `Could not create that trip. Please try again.`                    | Tabiki could not create the trip. Try again.               |
| `Failed to save trip. Please try again.`, `Failed to update trip`  | Tabiki could not save the trip. Try again.                 |
| `Could not finish creating the missing days. Reload to try again.` | Some days are missing. Reload to add them.                 |

## Trip page and plan

**In use.**

| Old                                                                | New                                                             |
| ------------------------------------------------------------------ | --------------------------------------------------------------- |
| `Field journal` above the name of the trip                         | Your trip                                                       |
| `Trip {name} — tap to edit`                                        | Edit {name}                                                     |
| `Trip sheet`, `Sheet tabs`, `Drag to resize sheet`                 | Plan and bookings, Parts of the trip, Drag to change the height |
| `{name} waveform across {n} days`                                  | {name}, {n} days                                                |
| `Zoom level`, `hour`, `day`, `trip`                                | Show, By hour, By day, Whole trip                               |
| `Drop a pin on the map or add an item to start shaping this trip.` | Tap the map or add a stop to start your plan.                   |
| `Add a day to see the hour-by-hour view.`                          | Add a day to see it hour by hour.                               |
| `Expand all`, `Collapse all`                                       | Open all days, Close all days                                   |
| `Collapse day`                                                     | Close this day                                                  |
| `Add item`, `{n} items`                                            | Add stop, {n} stops                                             |
| `No items planned for this day`                                    | No stops on this day yet                                        |
| `Day ink strip — {day}`                                            | Times of {day}                                                  |
| `Unscheduled`, `{n} unscheduled`                                   | Without a day, {n} without a day                                |
| `Assign your map drops to a day`                                   | Choose a day for these places                                   |
| `Pinned place {n}`                                                 | Place {n}                                                       |
| `Could not assign that place. Please try again.`                   | Tabiki could not add the place to the day. Try again.           |
| `Could not save that place. Please try again.`                     | Tabiki could not save the place. Try again.                     |
| `Could not add that day. Please try again.`                        | Tabiki could not add the day. Try again.                        |
| `{n} days fall outside the trip date range.`                       | {n} days are before or after your trip.                         |
| `No time set`, `Crosses midnight`, `Outside 06:00–24:00`           | No time, Ends after midnight, Early or late                     |

## Stop

**In use.**

| Old                                              | New                                          |
| ------------------------------------------------ | -------------------------------------------- |
| `New Item`, `Edit Item`, `Item name`             | New stop, Edit stop, Name of the stop        |
| `Delete this item?`, `Confirm Delete`            | Delete this stop?, Delete stop               |
| `Discard changes?`, `Discard`                    | Leave without saving?, Leave                 |
| `Dismiss`                                        | Close                                        |
| `Time Start`, `Time End`                         | Start, End                                   |
| `Duration (minutes)`, `Auto-calculated`          | How long, in minutes, Tabiki works it out    |
| `Location`, `Place name`                         | Place, Name of the place                     |
| `Destination pin`, `None`                        | Take the place from, No destination          |
| `Cost Amount`                                    | Price                                        |
| `Type` of a stop                                 | Kind of stop                                 |
| `Unscheduled` in the hour view                   | Other stops                                  |
| `Category`, `e.g. sightseeing`                   | Theme, for example sightseeing               |
| `Booked:` `Yes`, `No`                            | Booked, Not booked                           |
| `Link this item to one or more bookings.`        | Add the bookings that belong to this stop.   |
| `Link`, `Unlink`, `Linked`                       | Add, Remove, Added                           |
| `No bookings linked yet.`, `Available bookings`  | No bookings yet, Other bookings              |
| `Additional notes`                               | Notes                                        |
| `Day is required`, `Name is required`            | Choose a day., Give the stop a name.         |
| `End time must be after start time`              | The end must be later than the start.        |
| `Cost must be non-negative`                      | The price cannot be below 0.                 |
| `Failed to create item`, `Failed to update item` | Tabiki could not save the stop. Try again.   |
| `Failed to delete item`                          | Tabiki could not delete the stop. Try again. |

## Map

**In use.**

| Old                                                                           | New                                                                                              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Loading map surface…`                                                        | Loading the map…                                                                                 |
| `Tap anywhere to drop your first destination.`                                | Tap the map to add your first place.                                                             |
| `Tap the map to drop your first destination · Esc to cancel`                  | Tap the map to add your first place                                                              |
| `Compass rosette — points to true north`, `Reset bearing to north`            | Turn the map to north                                                                            |
| `Select visible trip day`                                                     | Show the stops of one day                                                                        |
| `Map tools`, `Layers and POI search`                                          | Map, Find a place                                                                                |
| `Open map layers and POI search`, `Collapse map tools`                        | Find a place, Close                                                                              |
| `Search places first, then tune overlays.`                                    | Search the part of the map that you see.                                                         |
| `POI search`, `Search POIs, names, or streets`                                | Search, Name of a place or a street                                                              |
| `Transit`, `Stays`, `Attractions`                                             | Trains and buses, Hotels, Sights                                                                 |
| `Layer visibility`, `POI`, `Heatmap`, `Street`                                | Show on the map, Places, Busy areas, Street photos                                               |
| `Heatmap mode`, `Discovery`, `Coverage`                                       | Busy areas, Places to find, Your stops                                                           |
| `No places match`                                                             | No places found.                                                                                 |
| `Search failed — tap to retry`                                                | The search did not work. Try again.                                                              |
| `POI discovery is hidden. Toggle POI back on to show discovery pins.`         | You turned off the places. Turn on "Places" to see them.                                         |
| `Offline: {n} cached places`                                                  | No signal. {n} places from your last search.                                                     |
| `No places found.` without a signal                                           | The search needs a signal.                                                                       |
| `{mode} heatmap computing…` and its error                                     | Looking for busy areas…, Tabiki could not find the busy areas. Try again.                        |
| `{mode} heatmap ready · {n} hot cells from …`                                 | {n} busy areas                                                                                   |
| `POI Details`, `Pin Details`, `Discovery result`, `Discovery pin`             | Place, Stop, Result of your search, Place                                                        |
| `Unassigned`, `Type`                                                          | Without a day, Kind                                                                              |
| `Add To Day`, `Add to Day {n}`                                                | Add to a day, Add to day {n}                                                                     |
| `Hours`                                                                       | Opening hours                                                                                    |
| `Place ID: {id}`                                                              | Hide it. The id helps only the app.                                                              |
| `Offline Cache`, `Showing cached POI details. Reviews are hidden offline.`    | No signal, You see saved details. Reviews need a signal.                                         |
| `Street level`, `Street-level imagery`                                        | Photos by Mapillary, Street photo                                                                |
| `Captured`, `Sequence`, `Coordinates`, the id as title                        | Date of the photo, hide the others                                                               |
| `Street-level photos aren't available — configure in Settings.`               | Street photos are not available yet. The link is gone, because the settings cannot turn them on. |
| `Street-level imagery is unavailable while offline.`                          | Street photos need a signal.                                                                     |
| `Loading Mapillary coverage in the current map view…`                         | Looking for street photos…                                                                       |
| `Offline mode active. Using downloaded map coverage.`                         | No signal. You see your saved map.                                                               |
| `Offline mode active. Download a trip region first for reliable tile access.` | No signal, and this trip has no saved map.                                                       |
| `drive`, `walk`, `transit` on the way card                                    | By car, On foot, By train or bus                                                                 |
| `Failed to initialize the map renderer.`                                      | Tabiki could not draw the map. Reload the page.                                                  |
| `Old route`, `hr`                                                             | Not up to date, h                                                                                |

## Offline map

**In use.** The panel had plain words already, so the list is short.

| Old                                                                    | New                                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `Offline map`                                                          | Map without a signal                                               |
| `Save map for offline use`                                             | Save the map for use without a signal                              |
| `Using your saved map offline.`                                        | No signal. You see your saved map.                                 |
| `Your pins stay visible without a signal.`                             | Your stops stay on the map without a signal.                       |
| `Add a stop or destination with coordinates to save a map.`            | Add a stop with a place on the map first.                          |
| `The signal was lost. Nothing was saved. Try again.`                   | The signal is gone. Tabiki saved nothing. Try again.               |
| `Save time unavailable`                                                | Tabiki does not know when you saved it.                            |
| `Remove this offline map? Your trip and pins will stay on this phone.` | Remove this saved map? Your trip and its stops stay on this phone. |

## Bookings

**In use.**

| Old                                                                        | New                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `{n} confirmed or tentative`, `Running total`                              | {n} bookings, Total                                           |
| `Booked`, `Hold`                                                           | Confirmed, Not confirmed                                      |
| `pending`, `confirmed`, `cancelled`                                        | Not confirmed, Confirmed, Cancelled                           |
| `add a flight, hotel, activity, restaurant, or reference`                  | Add a flight, a hotel, a table or a ticket.                   |
| `Lodging`                                                                  | Hotels                                                        |
| `Booking detail`, `Booking Type`, `Display Name`                           | Booking, Kind of booking, Name                                |
| `ANA NH203`                                                                | for example Flight to Lisbon                                  |
| `Provider`                                                                 | Company                                                       |
| `Confirmation`, `Confirmation Code`                                        | Booking code                                                  |
| `Cost Amount`, `Cost Currency`                                             | Price, Currency                                               |
| `Type Details`                                                             | More about this booking                                       |
| `Venue`, `Property Name`                                                   | Place, Name of the hotel                                      |
| `Time Slot`, `Slot {time}`, `Ticket Count`                                 | Entry time, Entry at {time}, Number of tickets                |
| `Party Size`, `Party of {n}`                                               | Number of people, {n} people                                  |
| `Reservation Time`, `Dietary Notes`                                        | Time, Food wishes                                             |
| `Special Instructions`                                                     | Good to know                                                  |
| `Cabin Class`                                                              | Class                                                         |
| `Add Custom Field`, `Field`, `Value`                                       | Add your own line, Title, Text                                |
| `Linked items`, `Available items`, `{n} linked items`                      | Stops with this booking, Other stops, {n} stops               |
| `Link this booking to one or more itinerary items.`                        | Add the stops that belong to this booking.                    |
| `Attachments`, `Attach document`, `No attachments yet.`                    | Files, Add a file, No files yet.                              |
| `Store confirmation emails, PDFs, and photos with the booking.`            | Keep emails, tickets and photos with the booking.             |
| `This browser cannot save attachments. Update your browser and try again.` | This browser cannot save files. Update it and try again.      |
| `{n} bytes`, `File unavailable`                                            | {n} KB or MB, This file is missing                            |
| `Failed to create booking`, `Failed to update booking`                     | Tabiki could not save the booking. Try again.                 |
| `Failed to delete booking`                                                 | Tabiki could not delete the booking. Try again.               |
| `Failed to update linked items`                                            | Tabiki could not change the stops of this booking. Try again. |
| `Failed to delete attachment`                                              | Tabiki could not delete the file. Try again.                  |

## Budget

**In use.**

| Old                                                           | New                                                                                                       |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `Total Budget`, `Remaining`                                   | Budget, Left                                                                                              |
| `Daily Burn Rate`                                             | Planned for each day, without flights and hotels                                                          |
| `Allocated`, `Actual`                                         | Planned, Spent                                                                                            |
| `No allocations`                                              | Nothing planned yet                                                                                       |
| `Allocations per category`                                    | How much for what?                                                                                        |
| `Food & Dining`, `Miscellaneous`                              | Food, Other                                                                                               |
| `Home currency`                                               | Your currency                                                                                             |
| `One or more categories are over budget.`                     | You planned less than you spent. Look at the red lines.                                                   |
| `{n} bookings excluded — no exchange rate available.`         | {n} bookings do not count, because Tabiki has no exchange rate for them:                                  |
| `Rates may be outdated`                                       | These rates are old, so the sums can be wrong.                                                            |
| `Over limit by {sum}`, `{sum} over budget`                    | {sum} too much                                                                                            |
| `No category breakdown yet — add costs to items or bookings.` | Add prices to your stops and bookings to see more here.                                                   |
| `Failed to load budget`                                       | Tabiki could not open the budget. Reload the page.                                                        |
| `Failed to create plan`, `Failed to update allocation`        | Tabiki could not save the budget. Try again.                                                              |
| `Failed to delete plan`, `Failed to refresh rates`            | Tabiki could not delete the budget. Try again., Tabiki could not get new exchange rates. Try again later. |

## Import and trip builder

**In use.**

| Old                                                                                           | New                                                                     |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `Input`, `Preview`, `Merge`                                                                   | Choose, Check, Compare                                                  |
| `Paste`, `Upload`, `Folder`, `Builder`                                                        | Text, File, Folder, New                                                 |
| `Paste your .trkip file content here...`, `{n} chars`                                         | Paste the text of a trip file (.trkip) here, {n} letters                |
| `Choose files`, `.trkip, .trkip.md, or .zip`                                                  | Choose a file, Trip file (.trkip) or ZIP file                           |
| `Drop a folder here`, `.trkip and .trkip.md files will be imported`                           | Drop a folder here, Tabiki takes the trip files (.trkip) from it        |
| `Dropped {n} files`                                                                           | {n} files found                                                         |
| `No .trkip files found in the dropped folder`                                                 | This folder holds no trip file (.trkip).                                |
| `Unsupported file type: {type}. Expected .trkip or .zip`                                      | Tabiki cannot read this kind of file. Choose a trip file (.trkip).      |
| `All valid`, `{n} errors`, `{n} warnings`                                                     | Everything is fine, {n} things to correct, {n} things to check          |
| `No data to preview`                                                                          | Nothing to show yet                                                     |
| `Slug (auto-generated)`                                                                       | Hide it. The app makes it.                                              |
| `Items`, `Review`                                                                             | Stops, Check                                                            |
| `Status`, `Planning`, `Active`, `Completed`                                                   | Stage of the trip, Planning, On the trip, Finished                      |
| `Lat`, `Lng`                                                                                  | Latitude, Longitude                                                     |
| `Untitled Trip`                                                                               | Trip without a name                                                     |
| `Trip Name`, `Start Date`, `End Date`, `Home Currency`                                        | Name of the trip, Start, End, Your currency                             |
| `Type`, `Category`, `Location`, `Cost`, `Duration (min)`                                      | Kind of stop, Theme, Place, Price, How long, in minutes                 |
| `Review your trip above. Once you import, it will be processed and available in the preview.` | Check your trip. Then tap "Import trip".                                |
| `Live .trkip Preview`, `Show .trkip Preview`, `Hide .trkip Preview`                           | Trip file, Show the trip file, Hide the trip file                       |
| `Fill in trip details to see the .trkip preview.`                                             | Fill in the trip to see its file.                                       |
| `Import wizard steps`                                                                         | Steps                                                                   |
| `1 time overlap detected`, `{n} time overlaps detected`                                       | Two stops are at the same time, {n} pairs of stops are at the same time |
| `Import failed` and the technical reason                                                      | Tabiki could not import the trip. Try again.                            |

## Compare two trips

**In use.**

| Old                                     | New                                        |
| --------------------------------------- | ------------------------------------------ |
| `Your Trip`, `Yours`, `Your item`       | Your trip, Yours, Your stop                |
| `Incoming`, `Incoming item`             | From the file, Stop from the file          |
| `Conflict {n} of {total}`               | Day {n} of {total} to compare              |
| `Previous conflict`, `Next conflict`    | Day before, Next day                       |
| `No conflicts to resolve`               | Both trips are the same                    |
| `Take incoming`                         | Take from the file                         |
| `Keep item`, `Discard item`             | Keep this stop, Leave this stop out        |
| `Reset`                                 | Start again                                |
| `Apply Merge`                           | Save this trip                             |
| `Merge failed` and the technical reason | Tabiki could not save the trip. Try again. |

## Limits for a trip

The import counts only the trip files. It leaves pictures and other files out of both counts. The first and last dates both count as days.
The limit on dates applies when Tabiki fills the days of a trip. A viewer of a group link only reads the days in the copy.

- This trip is too large for Tabiki. It has more than 1,000 trip files.
- This trip is too large for Tabiki. Its trip files have more than 20 MB.
- This trip is too long for Tabiki. It has more than 900 days. Look at the year of its dates.

## Messages about a trip file

**In use.** The log of the browser keeps the code and the technical message.

A person sees these messages in the import. The new text names the day or the stop, not the field of the file.

| Old                                                                                          | New                                                                                      |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `YAML parse error: {reason}`, `Failed to parse frontmatter`                                  | Tabiki cannot read line {n} of this file.                                                |
| `Missing opening frontmatter delimiter (---)`, `Missing closing frontmatter delimiter (---)` | This is not a trip file. A trip file starts and ends its first part with the line `---`. |
| `No valid trip file found in folder`, `No trip file found in folder`                         | The file with the trip is missing. Add `trip.trkip`.                                     |
| `Multiple trip files found — "{name}" overwrites previous trip file`                         | There are two trips. Tabiki uses {name}.                                                 |
| `Unrecognized or missing file type "{type}" — skipped`                                       | Tabiki left out {name}, because it is no trip and no day.                                |
| `Unknown field "{field}" — preserved`                                                        | Tabiki does not know "{field}". It keeps the text.                                       |
| `Unknown format_version …`                                                                   | This file comes from another version of Tabiki. Check the trip well.                     |
| `format_version is required`, `type must be "trip"`, `type must be "day"`                    | The first part of this file is not complete. Export the trip again.                      |
| `{field} is required`                                                                        | The {name of the field} is missing.                                                      |
| `{field} must be a valid YYYY-MM-DD date`                                                    | The {name of the field} must look like 2027-05-10.                                       |
| `Invalid time format "{time}"`                                                               | The time "{time}" must look like 09:30.                                                  |
| `end_date is before start_date`                                                              | The trip ends before it starts.                                                          |
| `Unknown currency "{code}" — not a recognized ISO 4217 code`                                 | Tabiki does not know the currency "{code}". Use a code such as EUR.                      |
| `cost.amount is required and must be a number`                                               | A price must be a number.                                                                |
| `cost.amount should be an integer (minor units)`                                             | A price must be a whole number.                                                          |
| `[PARSE_ERROR]` and other codes in front of a message                                        | Hide them                                                                                |
| `Invalid item type "{type}"`                                                                 | Tabiki does not know the kind of stop "{name}".                                          |
| `Duplicate item ID across days: {id}`                                                        | Two stops have the same id: {names and dates of both stops}.                             |
| `Duplicate item ID "{id}"` inside one day                                                    | Two stops of one day have the same id: {id}.                                             |
| `Duplicate date: {date}`                                                                     | Two days have the date {date}.                                                           |
| `Day references trip "{a}" but folder trip slug is "{b}"`                                    | The day {date} belongs to another trip.                                                  |
| `Day date {date} is outside trip range {start} to {end}`                                     | The day {date} is before or after the trip.                                              |
| `The import leaves out {n} unreadable entries of "{field}"`                                  | Tabiki left out {n} entries of the {budget, map or tags} that it cannot read.            |
| `Duplicate file after extension normalization: "{name}"`                                     | Two files have the name "{name}". Keep one of them.                                      |

## Settings and backup

**In use.**

| Old                                                                                                 | New                                                                                             |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `Theme`, `System`                                                                                   | Colours, Like the phone                                                                         |
| `Planning`, `Show guided hints when planning`                                                       | Tips for the first trip                                                                         |
| `Re-enables the first-trip planning hints, including the first-drop prompt and auto-rise behavior.` | Shows the tips again that help you to plan your first trip.                                     |
| `Trip Defaults`, `Base currency`                                                                    | New trips, Your currency                                                                        |
| `New trips start in this currency unless you change them later.`                                    | New trips start in this currency.                                                               |
| `Danger Zone`, `Wipe Database`, `Wiping…`                                                           | Delete all trips (title and button), Deleting…                                                  |
| `Deletes all local data and reloads the app.`                                                       | Deletes all trips, bookings and files on this device. Save a backup first.                      |
| `This will delete ALL trips and data. Are you sure?`                                                | Delete all trips, bookings and files on this device? You cannot get them back without a backup. |
| `attachments` in the texts of the backup                                                            | files                                                                                           |
| `booking link` in the texts of the backup                                                           | stop with a booking                                                                             |
| `Backup comparison`, `budget override`                                                              | Your trip and the backup, own budget choice                                                     |

## Messages of the whole app

**In use.**

| Old                                                      | New                                                                  |
| -------------------------------------------------------- | -------------------------------------------------------------------- |
| `You're offline — all data is saved locally`             | No signal. Tabiki saves everything on this device.                   |
| `Back online!`                                           | The signal is back.                                                  |
| `Add Tabiki to your home screen for the best experience` | Put Tabiki on your home screen. Then it also opens without a signal. |
| `Install app prompt`, `Dismiss install prompt`           | Put Tabiki on the home screen, Not now                               |
| `Storage is unavailable. Please reload and try again.`   | Storage is unavailable. Reload Tabiki.                               |

## Not in this change

- The parts that no page loads stay as they are. `node scripts/list-texts.mjs --unused` lists them.
- The checks of `validateFolder` have no screen: day numbers, missing days, missing points on the map and missing prices. Their messages stay technical.
- The setting "Trip cards" had no effect, so it is gone.
- The page for an old browser never opens, because nothing loads it. It has its own issue.
