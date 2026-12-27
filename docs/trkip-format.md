# .trkip Format Specification

> Version 1.0 | Technical Reference

## Table of Contents

- [1. Overview](#1-overview)
- [2. Folder Structure](#2-folder-structure)
- [3. Trip File Reference](#3-trip-file-reference)
  - [3.1 Trip Fields](#31-trip-fields)
  - [3.2 Destination Object](#32-destination-object)
  - [3.3 TripStatus Enum](#33-tripstatus-enum)
- [4. Day File Reference](#4-day-file-reference)
  - [4.1 Day Fields](#41-day-fields)
  - [4.2 Item Object](#42-item-object)
  - [4.3 Location Object](#43-location-object)
  - [4.4 Cost Object](#44-cost-object)
- [5. Item Types & Categories](#5-item-types--categories)
  - [5.1 ItemType Enum](#51-itemtype-enum)
  - [5.2 Common Categories](#52-common-categories)
- [6. ID Format](#6-id-format)
  - [6.1 Trip Slug](#61-trip-slug)
  - [6.2 Item ID](#62-item-id)
  - [6.3 Slugify Rules](#63-slugify-rules)
- [7. Currencies](#7-currencies)
- [8. Validation Rules](#8-validation-rules)
- [9. Forward Compatibility](#9-forward-compatibility)
- [10. Examples](#10-examples)
- [11. Changelog](#11-changelog)

---

## 1. Overview

`.trkip` is a structured interchange format for trip planning data. Each `.trkip` file combines YAML frontmatter with a freeform Markdown body, making trips both machine-parseable and human-readable.

Key characteristics:

- **YAML frontmatter + Markdown body**. Put structured data between `---` delimiters. Follow it with notes and descriptions in Markdown.
- **Format version**: `1.0`
- **AI-agnostic** -- the format carries no dependency on any AI provider or model. Any tool that reads YAML + Markdown can consume `.trkip` files.
- **Obsidian-compatible** -- `.trkip` files follow the same frontmatter conventions as Obsidian Markdown, enabling rendering and editing in Obsidian vaults with no conversion step.
- **Forward-compatible** -- all top-level interfaces include a `[key: string]: unknown` index signature. Parsers must preserve unrecognized fields rather than discarding them.

## 2. Folder Structure

A `.trkip` folder contains one trip file and zero or more day files. The parser ignores files without the `.trkip` extension.

```
my-tokyo-trip/
├── trip.trkip          # Required. type: trip
├── day-1.trkip         # Optional. type: day
├── day-2.trkip         # Optional. type: day
├── day-3.trkip         # Optional. type: day
├── notes.md            # Ignored (not .trkip)
└── packing-list.txt    # Ignored (not .trkip)
```

Rules:

- Exactly one file with `type: trip` must exist: `trip.trkip`.
- Day files follow the naming pattern `day-{n}.trkip` where `{n}` is the day number.
- Each day file must have `type: day` in its frontmatter.
- Files without the `.trkip` extension are not parsed and can coexist freely in the folder.

## 3. Trip File Reference

The trip file (`trip.trkip`) defines the overall trip metadata: destinations, dates, currency, and status.

### 3.1 Trip Fields

| Field            | Type            | Required | Description                                                                           | Constraints                                                                   |
| ---------------- | --------------- | -------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `type`           | `string`        | Required | File type discriminator                                                               | Must be `"trip"`                                                              |
| `format_version` | `string`        | Required | Format spec version                                                                   | `"1.0"` for this spec                                                         |
| `name`           | `string`        | Required | Human-readable trip name                                                              | Non-empty string                                                              |
| `slug`           | `string`        | Required | URL-safe trip identifier                                                              | Lowercase ASCII and hyphens. See [6.1 Trip Slug](#61-trip-slug)               |
| `start_date`     | `string`        | Required | Trip start date                                                                       | ISO 8601 date (`YYYY-MM-DD`)                                                  |
| `end_date`       | `string`        | Required | Trip end date                                                                         | ISO 8601 date (`YYYY-MM-DD`)                                                  |
| `home_currency`  | `string`        | Required | Primary currency for budgeting                                                        | ISO 4217 currency code (e.g. `"USD"`, `"JPY"`)                                |
| `destinations`   | `Destination[]` | Required | Ordered list of destinations                                                          | Array of destinations (no minimum enforced by parser)                         |
| `status`         | `TripStatus`    | Optional | Current trip status                                                                   | One of `"planning"`, `"active"`, `"completed"` with a default of `"planning"` |
| `body`           | `string`        | Required | Markdown after frontmatter. The parser reads it from the body. Omit this key in YAML. | May be empty string                                                           |

All Trip objects also accept arbitrary additional fields via the `[key: string]: unknown` index signature for forward compatibility.

Example `trip.trkip`:

```yaml
---
type: trip
format_version: '1.0'
name: Tokyo Spring 2026
slug: tokyo-spring-2026
start_date: '2026-04-01'
end_date: '2026-04-10'
home_currency: SGD
status: planning
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
    country: JP
  - name: Kyoto
    lat: 35.0116
    lng: 135.7681
    country: JP
---
# Tokyo Spring 2026

Planning notes, packing lists, and other freeform content go here.
```

### 3.2 Destination Object

Each entry in the `destinations` array describes a place the trip visits.

| Field     | Type     | Required | Description                     | Constraints                                        |
| --------- | -------- | -------- | ------------------------------- | -------------------------------------------------- |
| `name`    | `string` | Required | Destination name                | Non-empty string                                   |
| `lat`     | `number` | Optional | Latitude                        | Latitude as number (range not enforced by parser)  |
| `lng`     | `number` | Optional | Longitude                       | Longitude as number (range not enforced by parser) |
| `country` | `string` | Optional | ISO 3166-1 alpha-2 country code | Two uppercase letters (e.g. `"JP"`, `"US"`)        |

Leave out `lat` and `lng` for a destination without a known place. Tabiki then does not show it on the map. It reads `0, 0` as no place too.

Destination objects also accept additional fields via the `[key: string]: unknown` index signature.

### 3.3 TripStatus Enum

| Value       | Description                    |
| ----------- | ------------------------------ |
| `planning`  | Planning in progress (default) |
| `active`    | Trip is currently underway     |
| `completed` | Trip has concluded             |

## 4. Day File Reference

Day files (`day-{n}.trkip`) represent a single day of the trip. Each contains a list of scheduled items in its frontmatter and optional narrative content in the Markdown body.

### 4.1 Day Fields

| Field            | Type       | Required | Description                                                                           | Constraints                                           |
| ---------------- | ---------- | -------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `type`           | `string`   | Required | File type discriminator                                                               | Must be `"day"`                                       |
| `format_version` | `string`   | Required | Format spec version                                                                   | `"1.0"` for this spec                                 |
| `trip`           | `string`   | Required | Slug of the parent trip                                                               | Must match the `slug` in `trip.trkip`                 |
| `date`           | `string`   | Required | Calendar date for this day                                                            | ISO 8601 date (`YYYY-MM-DD`)                          |
| `day_number`     | `number`   | Required | Sequential day number                                                                 | Positive integer (1-based)                            |
| `items`          | `Item[]`   | Required | Scheduled items for this day                                                          | YAML array in frontmatter. Use `[]` for an empty day. |
| `title`          | `string`   | Optional | Human-readable day title                                                              | e.g. `"Arrival & Shibuya"`                            |
| `cities`         | `string[]` | Optional | Cities visited this day                                                               | Array of city name strings                            |
| `body`           | `string`   | Required | Markdown after frontmatter. The parser reads it from the body. Omit this key in YAML. | May be empty string                                   |

Day objects also accept arbitrary additional fields via the `[key: string]: unknown` index signature.

Example `day-1.trkip`:

```yaml
---
type: day
format_version: '1.0'
trip: tokyo-spring-2026
date: '2026-04-01'
day_number: 1
title: Arrival & Shibuya
cities:
  - Tokyo
items:
  - id: arrive-narita-a1b2
    type: transport
    name: Arrive at Narita
    time_start: '14:00'
    time_end: '15:30'
    location:
      name: Narita International Airport
      lat: 35.7647
      lng: 140.3864
    cost:
      amount: 3500
      currency: JPY
    category: flight
    booked: true
  - id: shibuya-crossing-c3d4
    type: activity
    name: Shibuya Crossing
    time_start: '18:00'
    duration: 60
    location:
      name: Shibuya Crossing
      address: '2 Chome-2-1 Dogenzaka, Shibuya City'
      lat: 35.6595
      lng: 139.7004
    category: sightseeing
---
## Day 1 Notes

Freeform notes about the day go here.
```

### 4.2 Item Object

Each entry in the `items` array represents a single scheduled activity, meal, transport leg, or other event.

| Field        | Type       | Required | Description                    | Constraints                                                         |
| ------------ | ---------- | -------- | ------------------------------ | ------------------------------------------------------------------- |
| `id`         | `string`   | Required | Unique item identifier         | See [6.2 Item ID](#62-item-id)                                      |
| `type`       | `ItemType` | Required | Item type discriminator        | One of: `activity`, `meal`, `transport`, `stay`, `shopping`, `rest` |
| `name`       | `string`   | Required | Human-readable item name       | Non-empty string                                                    |
| `time_start` | `string`   | Optional | Start time                     | `HH:MM` 24-hour format                                              |
| `time_end`   | `string`   | Optional | End time                       | `HH:MM` 24-hour format                                              |
| `duration`   | `number`   | Optional | Duration in minutes            | The format accepts any number without a unit                        |
| `location`   | `Location` | Optional | Where this item takes place    | See [4.3 Location Object](#43-location-object)                      |
| `cost`       | `Cost`     | Optional | Cost of this item              | See [4.4 Cost Object](#44-cost-object)                              |
| `category`   | `string`   | Optional | Freeform category tag          | See [5.2 Common Categories](#52-common-categories) for suggestions  |
| `booked`     | `boolean`  | Optional | Whether the user has a booking | Defaults to `false` if omitted                                      |

Item objects also accept additional fields via the `[key: string]: unknown` index signature.

### 4.3 Location Object

| Field      | Type     | Required | Description               | Constraints                                        |
| ---------- | -------- | -------- | ------------------------- | -------------------------------------------------- |
| `name`     | `string` | Required | Location name             | Non-empty string                                   |
| `address`  | `string` | Optional | Street address            | Freeform string                                    |
| `lat`      | `number` | Optional | Latitude                  | Latitude as number (range not enforced by parser)  |
| `lng`      | `number` | Optional | Longitude                 | Longitude as number (range not enforced by parser) |
| `place_id` | `string` | Optional | External place identifier | e.g. Google Places ID                              |

Location objects also accept additional fields via the `[key: string]: unknown` index signature.

### 4.4 Cost Object

| Field      | Type     | Required | Description     | Constraints                                    |
| ---------- | -------- | -------- | --------------- | ---------------------------------------------- |
| `amount`   | `number` | Required | Monetary amount | Numeric value                                  |
| `currency` | `string` | Required | Currency code   | ISO 4217 currency code (e.g. `"JPY"`, `"USD"`) |

Cost objects also accept additional fields via the `[key: string]: unknown` index signature.

## 5. Item Types & Categories

### 5.1 ItemType Enum

Every item must declare exactly one of the following types:

| Value       | Description                                   |
| ----------- | --------------------------------------------- |
| `activity`  | Sightseeing, tours, experiences, attractions  |
| `meal`      | Breakfast, lunch, dinner, snacks, cafe visits |
| `transport` | Flights, trains, buses, taxis, walking        |
| `stay`      | Hotels, hostels, Airbnb, accommodation        |
| `shopping`  | Markets, malls, souvenir shops                |
| `rest`      | Free time, downtime, rest periods             |

### 5.2 Common Categories

Use categories to describe items in more detail. The parser accepts any string for `category`. The app suggests these values by default.

**Activity categories**: `sightseeing`, `temple`, `museum`, `park`, `beach`, `nightlife`

**Meal categories**: `breakfast`, `lunch`, `dinner`, `snack`, `cafe`

**Transport categories**: `flight`, `train`, `bus`, `taxi`, `walk`

**Stay categories**: `hotel`, `hostel`, `airbnb`

**Shopping categories**: `shopping`

## 6. ID Format

### 6.1 Trip Slug

The trip slug is a URL-safe, ASCII-only identifier derived from the trip name.

- Generated by: `slugify(name, 50)` with a fallback to `"trip"` if the result is empty.
- Character set: ASCII lowercase letters (`a-z`), digits (`0-9`), and hyphens (`-`).
- Maximum length: 50 characters (truncated at the last hyphen to avoid mid-word cuts).
- The slug function removes non-ASCII characters. If no characters remain, as in `"東京"`, it uses `"trip"`.

Examples:

| Input                 | Slug                |
| --------------------- | ------------------- |
| `"Tokyo Spring 2026"` | `tokyo-spring-2026` |
| `"My-Trip!!"`         | `my-trip`           |
| `"東京旅行"`          | `trip` (fallback)   |

### 6.2 Item ID

Tabiki creates new item IDs with the pattern `{slug}-{nanoid(12)}`.
Keep existing IDs unchanged, including those with four random characters.

- Use `slugify(name, 36)` for the slug. If the result is empty, use `item`.
- Append a hyphen and 12 random characters from `a-z` and `0-9`.

Examples:

| Input Name           | Possible ID                     |
| -------------------- | ------------------------------- |
| `"Shibuya Crossing"` | `shibuya-crossing-a1b2c3d4e5f6` |
| `"Lunch at 鳥貴族"`  | `lunch-at-c3d4e5f6g7h8`         |
| `"東京タワー"`       | `item-e5f6g7h8i9j0` (fallback)  |

### 6.3 Slugify Rules

The `slugify(input, maxLength?)` function applies the following transformations in order:

1. Convert to lowercase.
2. Remove all characters except ASCII letters (`a-z`), digits (`0-9`), spaces, and hyphens.
3. Replace whitespace sequences with a single hyphen.
4. Collapse consecutive hyphens into one.
5. Trim leading and trailing hyphens.
6. If the slug exceeds `maxLength`, truncate at the last hyphen before the limit to avoid mid-word cuts.

---

## 7. Currencies

The `.trkip` format uses [ISO 4217](https://en.wikipedia.org/wiki/ISO_4217) three-letter currency codes for `home_currency` (trip files) and `cost.currency` (item cost objects).

Write costs as integers in **minor units** such as cents, pence or sen. For example, write $12.50 USD as `1250`. The parser warns about non-integer amounts.

ISO 4217 sets the number of decimals for each currency:

| Decimals | Currencies                                                                          | Example                 |
| -------- | ----------------------------------------------------------------------------------- | ----------------------- |
| 0        | BIF, CLP, DJF, GNF, ISK, JPY, KMF, KRW, PYG, RWF, UGX, UYI, VND, VUV, XAF, XOF, XPF | `2000` JPY is ¥2,000    |
| 3        | BHD, IQD, JOD, KWD, LYD, OMR, TND                                                   | `2000` BHD is 2.000 BHD |
| 2        | All others                                                                          | `2000` EUR is €20.00    |

The cost of a booking is different. Its `cost_amount` is a plain amount, so `240` with EUR is €240.

### Recognized Currency Codes

The parser recognizes these 35 common currencies. It accepts other codes with a warning.

| Code  | Currency                    |
| ----- | --------------------------- |
| `AED` | United Arab Emirates Dirham |
| `AUD` | Australian Dollar           |
| `BHD` | Bahraini Dinar              |
| `BRL` | Brazilian Real              |
| `CAD` | Canadian Dollar             |
| `CHF` | Swiss Franc                 |
| `CNY` | Chinese Yuan                |
| `CZK` | Czech Koruna                |
| `DKK` | Danish Krone                |
| `EUR` | Euro                        |
| `GBP` | British Pound Sterling      |
| `HKD` | Hong Kong Dollar            |
| `HUF` | Hungarian Forint            |
| `IDR` | Indonesian Rupiah           |
| `ILS` | Israeli New Shekel          |
| `INR` | Indian Rupee                |
| `JPY` | Japanese Yen                |
| `KRW` | South Korean Won            |
| `MXN` | Mexican Peso                |
| `MYR` | Malaysian Ringgit           |
| `NOK` | Norwegian Krone             |
| `NZD` | New Zealand Dollar          |
| `PHP` | Philippine Peso             |
| `PLN` | Polish Zloty                |
| `RON` | Romanian Leu                |
| `RUB` | Russian Ruble               |
| `SAR` | Saudi Riyal                 |
| `SEK` | Swedish Krona               |
| `SGD` | Singapore Dollar            |
| `THB` | Thai Baht                   |
| `TRY` | Turkish Lira                |
| `TWD` | New Taiwan Dollar           |
| `USD` | United States Dollar        |
| `VND` | Vietnamese Dong             |
| `ZAR` | South African Rand          |

You can use any ISO 4217 code, even if the parser does not recognize it.

---

## 8. Validation Rules

> **Note**: Validation rules may evolve with F1.7 (Validation Engine). The rules below reflect format version `1.0`.

The parser checks trip fields, day fields and item fields. It also checks the folder when you load a whole trip. An **error** stops parsing and returns `null` for `data`. A **warning** lets parsing continue.

> **Important**. The Constraints columns in sections 3 and 4 describe the format requirements. The tables below list the checks the parser runs today. Future versions may check more requirements.

### Trip Errors

| Field                  | Rule                             | Severity |
| ---------------------- | -------------------------------- | -------- |
| `type`                 | Must be `"trip"`                 | error    |
| `format_version`       | Required non-empty value         | error    |
| `name`                 | Required non-empty string        | error    |
| `slug`                 | Required non-empty string        | error    |
| `home_currency`        | Required non-empty string        | error    |
| `start_date`           | Required valid `YYYY-MM-DD` date | error    |
| `end_date`             | Required valid `YYYY-MM-DD` date | error    |
| `destinations`         | Must be an array                 | error    |
| `destinations[n].name` | Required string                  | error    |
| `destinations[n].lat`  | Must be a number, if present     | error    |
| `destinations[n].lng`  | Must be a number, if present     | error    |

### Day Errors

| Field            | Rule                                  | Severity |
| ---------------- | ------------------------------------- | -------- |
| `type`           | Must be `"day"`                       | error    |
| `format_version` | Required non-empty value              | error    |
| `trip`           | Required non-empty string (trip slug) | error    |
| `date`           | Required valid `YYYY-MM-DD` date      | error    |
| `day_number`     | Required positive integer (≥ 1)       | error    |
| `items`          | Must be an array                      | error    |

### Item Errors

The parser checks each item at index `n` in the day file.

| Field                    | Rule                                                                                     | Severity |
| ------------------------ | ---------------------------------------------------------------------------------------- | -------- |
| `items[n].id`            | Required string                                                                          | error    |
| `items[n].type`          | Required string                                                                          | error    |
| `items[n].type`          | Must be a valid `ItemType` (`activity`, `meal`, `transport`, `stay`, `shopping`, `rest`) | error    |
| `items[n].name`          | Required string                                                                          | error    |
| `items[n].cost.amount`   | If `cost` exists, supply a number                                                        | error    |
| `items[n].cost.currency` | If `cost` exists, supply a non-empty string                                              | error    |
| `items[n].location.name` | If `location` exists, supply a non-empty string                                          | error    |

### Warnings

Warnings are informational and do not prevent successful parsing.

| Scope  | Field                    | Rule                                                                   | Severity |
| ------ | ------------------------ | ---------------------------------------------------------------------- | -------- |
| Trip   | `format_version`         | For versions other than `"1.0"`, the parser reads what it can          | warning  |
| Trip   | `home_currency`          | Not a recognized ISO 4217 code (see [§7 Currencies](#7-currencies))    | warning  |
| Trip   | `end_date`               | `end_date` is before `start_date`                                      | warning  |
| Trip   | `status`                 | Unknown trip status (valid values: `planning`, `active`, `completed`)  | warning  |
| Trip   | _(any)_                  | The parser keeps the unknown field `"{fieldname}"`                     | warning  |
| Day    | `format_version`         | For versions other than `"1.0"`, the parser reads what it can          | warning  |
| Day    | _(any)_                  | The parser keeps the unknown field `"{fieldname}"`                     | warning  |
| Item   | `items[n].id`            | Duplicate item ID within the same day file                             | warning  |
| Item   | `items[n].cost.amount`   | Non-integer value (amounts should be in minor units)                   | warning  |
| Item   | `items[n].cost.currency` | Not a recognized ISO 4217 code                                         | warning  |
| Item   | `items[n].time_start`    | Invalid time format (expected `HH:MM`, 24-hour)                        | warning  |
| Item   | `items[n].time_end`      | Invalid time format (expected `HH:MM`, 24-hour)                        | warning  |
| Folder | `type`                   | For multiple trip files, the last file replaces earlier files          | warning  |
| Folder | `type`                   | The parser skips files with a missing or unknown type                  | warning  |
| Folder | `day_number`             | Day's `day_number` does not match its position in date-sorted sequence | warning  |
| Folder | `trip`                   | Day's `trip` slug does not match the folder's trip `slug`              | warning  |

### Folder-Level Errors

| Field         | Rule                                               | Severity |
| ------------- | -------------------------------------------------- | -------- |
| `folder`      | No valid trip file found in folder                 | error    |
| `frontmatter` | File with unparseable frontmatter (corrupted YAML) | error    |

---

## 9. Forward Compatibility

The `.trkip` format is designed to evolve without breaking existing tools.

### Index Signatures

All TypeScript interfaces (`Trip`, `Day`, `Item`, `Destination`, `Location`, `Cost`) include an index signature:

```typescript
readonly [key: string]: unknown
```

The parser keeps fields outside the schema in the object.

### Unknown Field Preservation

When the parser encounters a field not in the known field set (e.g., `weather` on a day file or `rating` on an item), it:

1. **Preserves** the field on the parsed object via the spread operator (`...fm.data`)
2. **Emits a warning**: `Unknown field "weather" — preserved`
3. **Does not reject** the file

This guarantees that a parse → serialize roundtrip does not lose data added by newer format versions or third-party tools.

### Unknown Format Versions

When `format_version` is present but does not match the current version (`"1.0"`):

- The parser warns with `Unknown format_version "X", parsing with best effort`
- Parsing **continues** using the current parser logic
- The file is **not rejected**

This allows older parsers to handle files written by newer versions on a best-effort basis.

### Unrecognized File Types

Files within a `.trkip` folder whose `type` field is neither `"trip"` nor `"day"` are:

- **Skipped** during folder parsing
- **Flagged** with a warning: `Unrecognized or missing file type "X" — skipped`
- **Not treated as errors** (unless the frontmatter itself is unparseable)

This allows future file types (e.g., `"checklist"`, `"expense-report"`) to coexist in a trip folder without breaking existing parsers.

### Recommendations for Tool Authors

- **Preserve unknown fields**: When reading and re-writing `.trkip` files, pass through any fields your tool does not recognize. Do not strip them.
- If you encounter an unknown `format_version`, parse what you can and show a warning.
- **Ignore unknown file types**: Skip files with unrecognized `type` values rather than failing the entire folder parse.
- **Use the index signature**: Access unknown fields via the object's index signature (`trip['custom_field']`) rather than casting or ignoring them.

---

## 10. Examples

### 10.1 Minimal Trip File

The fewest fields needed for a valid `trip.trkip`:

```yaml
---
type: trip
format_version: '1.0'
name: Weekend Getaway
slug: weekend-getaway
start_date: '2026-06-01'
end_date: '2026-06-02'
home_currency: USD
destinations:
  - name: Portland
    lat: 45.5152
    lng: -122.6784
---
```

### 10.2 Minimal Day File

The fewest fields needed for a valid `day-1.trkip`:

```yaml
---
type: day
format_version: '1.0'
trip: weekend-getaway
date: '2026-06-01'
day_number: 1
items: []
---
```

### 10.3 Realistic Multi-Day Example

A 3-day trip to Japan with mixed item types, costs, and locations.

**`trip.trkip`**:

```yaml
---
type: trip
format_version: '1.0'
name: Japan Golden Week 2026
slug: japan-golden-week-2026
start_date: '2026-04-29'
end_date: '2026-05-01'
home_currency: SGD
status: planning
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
    country: JP
  - name: Hakone
    lat: 35.2326
    lng: 139.1070
    country: JP
---
Three-day trip covering Tokyo highlights and a Hakone day trip.
```

**`day-1.trkip`**:

```yaml
---
type: day
format_version: '1.0'
trip: japan-golden-week-2026
date: '2026-04-29'
day_number: 1
title: Arrival & Asakusa
cities:
  - Tokyo
items:
  - id: arrive-haneda-x1y2
    type: transport
    name: Arrive at Haneda Airport
    time_start: '10:00'
    time_end: '11:00'
    location:
      name: Haneda Airport Terminal 3
      lat: 35.5494
      lng: 139.7798
    cost:
      amount: 0
      currency: JPY
    category: flight
    booked: true
  - id: sensoji-temple-a3b4
    type: activity
    name: Senso-ji Temple
    time_start: '14:00'
    duration: 90
    location:
      name: Senso-ji Temple
      address: '2-3-1 Asakusa, Taito City'
      lat: 35.7148
      lng: 139.7967
    category: temple
  - id: ramen-dinner-c5d6
    type: meal
    name: Ichiran Ramen Asakusa
    time_start: '18:30'
    time_end: '19:30'
    location:
      name: Ichiran Ramen Asakusa
      lat: 35.7117
      lng: 139.7960
    cost:
      amount: 1490
      currency: JPY
    category: dinner
---
First day exploring Asakusa area. Senso-ji is best visited in the afternoon when the crowds thin out.
```

**`day-2.trkip`**:

```yaml
---
type: day
format_version: '1.0'
trip: japan-golden-week-2026
date: '2026-04-30'
day_number: 2
title: Hakone Day Trip
cities:
  - Hakone
items:
  - id: romancecar-out-e7f8
    type: transport
    name: Romancecar to Hakone
    time_start: '08:00'
    time_end: '09:30'
    cost:
      amount: 2330
      currency: JPY
    category: train
    booked: true
  - id: owakudani-g9h0
    type: activity
    name: Owakudani Valley
    time_start: '10:30'
    duration: 120
    location:
      name: Owakudani
      lat: 35.2430
      lng: 139.0228
    category: sightseeing
  - id: hakone-lunch-i1j2
    type: meal
    name: Lunch at Lake Ashi
    time_start: '13:00'
    location:
      name: Lakeside Restaurant
      lat: 35.2048
      lng: 139.0220
    cost:
      amount: 2500
      currency: JPY
    category: lunch
  - id: onsen-stay-k3l4
    type: stay
    name: Hakone Onsen Ryokan
    location:
      name: Yumoto Onsen
      address: 'Yumoto, Hakone, Ashigarashimo District'
      lat: 35.2326
      lng: 139.1070
    cost:
      amount: 25000
      currency: JPY
    category: hotel
    booked: true
---
Day trip to Hakone with optional overnight at a ryokan. The Romancecar is worth booking in advance for window seats.
```

**`day-3.trkip`**:

```yaml
---
type: day
format_version: '1.0'
trip: japan-golden-week-2026
date: '2026-05-01'
day_number: 3
title: Shibuya & Shopping
cities:
  - Tokyo
items:
  - id: shibuya-cross-m5n6
    type: activity
    name: Shibuya Crossing
    time_start: '10:00'
    duration: 30
    location:
      name: Shibuya Crossing
      lat: 35.6595
      lng: 139.7004
    category: sightseeing
  - id: shopping-harajuku-o7p8
    type: shopping
    name: Harajuku Takeshita Street
    time_start: '11:00'
    time_end: '13:00'
    location:
      name: Takeshita Street
      lat: 35.6702
      lng: 139.7026
    cost:
      amount: 8000
      currency: JPY
    category: shopping
  - id: rest-hotel-q9r0
    type: rest
    name: Afternoon Rest
    time_start: '14:00'
    duration: 120
---
Final day for shopping and leisure before the evening flight home.
```

---

## 11. Changelog

| Version | Date       | Summary                                                                                                                                                                       |
| ------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0     | 2026-03-28 | Initial format specification. Defines trip and day file structure, 6 item types, 20 common categories, ID generation, validation rules, and forward compatibility guarantees. |
