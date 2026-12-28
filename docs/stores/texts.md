# Texts for the stores

**This is a draft for the owner.** The stores want no price, no rank and no promise about time, so the texts have none.

## Short texts

| Field                     | Limit | Text                                                                      |
| ------------------------- | ----- | ------------------------------------------------------------------------- |
| Name, both stores         | 30    | Tabiki                                                                    |
| Subtitle, Apple           | 30    | The plan of your trip                                                     |
| Short description, Google | 80    | Plan a trip and see each day on your phone, also without a signal.        |
| Search words, Apple       | 100   | travel,itinerary,offline,map,booking,budget,group,holiday,vacation,ticket |
| Kind of app, both stores  |       | Travel                                                                    |

## Long text

Both stores take 4,000 characters without any format. Apple calls it "Description" and Google "Full description".

```text
Tabiki is a trip planner for one person and the people who travel with them.

One person makes the plan. On each day of the trip, the phone of each person shows the next stop with its time and its place. This also works without a signal.

PLAN EACH DAY
Add stops with a time, a place and a price. The list and the map show the same numbers.

KEEP YOUR BOOKINGS TOGETHER
Flights, hotels, activities and restaurants hold their codes and their tickets, as a PDF or a picture.

SEE TODAY FIRST
On a travel day Tabiki opens on the next stop. If the day changes, skip a stop, move it or add a new one.

TRAVEL WITHOUT A SIGNAL
The plan, the bookings and the tickets are on your phone. You can save the map of a trip too.

WATCH THE MONEY
Give each kind of cost a limit, and see all prices in your own currency.

SEND THE TRIP TO YOUR GROUP
The others open one link and see the newest plan. They need no account. To send a trip, a planner needs an account from the maker of Tabiki.

YOUR TRIPS STAY ON YOUR PHONE
Tabiki has no server that stores your trips, and it has no advertisement and no tracking. The link for your group is the one exception. The phone locks a copy of the trip before it sends it. The key is only in the link, so the server cannot read the copy.

TAKE YOUR TRIPS WITH YOU
One tap saves a copy of everything. A trip is a set of text files that you can read without Tabiki.

The map comes from OpenFreeMap with data from OpenStreetMap.
```

### Only for Google, when the app saves its trips in the backup of the phone (#437)

Put this paragraph after "YOUR TRIPS STAY ON YOUR PHONE". Apple gets no text about Android.

```text
A NEW PHONE GETS YOUR TRIPS BACK
If the backup of your phone is on, Android saves your trips in your Google account. Your screen lock protects this copy, and Tabiki cannot read it. Tickets stay on the phone, so save a backup of everything in the settings too.
```

The same text for Google also needs a new sentence in place of "The link for your group is the one exception.":

```text
The link for your group and the backup of your phone are the two exceptions.
```

## Words for each picture

Google asks for a text of at most 140 characters for people who cannot see a picture.

| Picture       | Text                                                                            |
| ------------- | ------------------------------------------------------------------------------- |
| `1-today`     | The next stop at 09:30 with a button that opens a map app, and a small map      |
| `2-plan`      | The stops of a day in Lisbon beside a map with their numbers                    |
| `3-bookings`  | A flight and two hotels with their dates, codes and prices                      |
| `4-budget`    | The spent money and the rest, with a bar for each kind of cost                  |
| `5-night`     | The same day in dark colours, with the dinner as the next stop                  |
| `google-wide` | The name Tabiki beside two phones that show the next stop and the plan of a day |
