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

- **YAML frontmatter + Markdown body** -- structured data lives in a `---`-delimited YAML header; freeform notes, descriptions, and narrative content follow in the Markdown body.
- **Format version**: `1.0`
- **AI-agnostic** -- the format carries no dependency on any AI provider or model. Any tool that reads YAML + Markdown can consume `.trkip` files.
- **Obsidian-compatible** -- `.trkip` files follow the same frontmatter conventions as Obsidian Markdown, enabling rendering and editing in Obsidian vaults with no conversion step.
- **Forward-compatible** -- all top-level interfaces include a `[key: string]: unknown` index signature. Parsers must preserve unrecognized fields rather than discarding them.

## 2. Folder Structure

A `.trkip` trip is a folder containing one trip file and zero or more day files. All files use the `.trkip` extension. Non-`.trkip` files in the folder are ignored by the parser.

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

| Field            | Type            | Required | Description                                                                            | Constraints                                                              |
| ---------------- | --------------- | -------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `type`           | `string`        | Required | File type discriminator                                                                | Must be `"trip"`                                                         |
| `format_version` | `string`        | Required | Format spec version                                                                    | `"1.0"` for this spec                                                    |
| `name`           | `string`        | Required | Human-readable trip name                                                               | Non-empty string                                                         |
| `slug`           | `string`        | Required | URL-safe trip identifier                                                               | ASCII lowercase + hyphens; see [6.1 Trip Slug](#61-trip-slug)            |
| `start_date`     | `string`        | Required | Trip start date                                                                        | ISO 8601 date (`YYYY-MM-DD`)                                             |
| `end_date`       | `string`        | Required | Trip end date                                                                          | ISO 8601 date (`YYYY-MM-DD`)                                             |
| `home_currency`  | `string`        | Required | Primary currency for budgeting                                                         | ISO 4217 currency code (e.g. `"USD"`, `"JPY"`)                           |
| `destinations`   | `Destination[]` | Required | Ordered list of destinations                                                           | Array of destinations (no minimum enforced by parser)                    |
| `status`         | `TripStatus`    | Optional | Current trip status                                                                    | One of `"planning"`, `"active"`, `"completed"`; defaults to `"planning"` |
| `body`           | `string`        | Required | Markdown content after frontmatter (synthesized by parser; do not write as a YAML key) | May be empty string                                                      |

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
| `lat`     | `number` | Required | Latitude                        | Latitude as number (range not enforced by parser)  |
| `lng`     | `number` | Required | Longitude                       | Longitude as number (range not enforced by parser) |
| `country` | `string` | Optional | ISO 3166-1 alpha-2 country code | Two uppercase letters (e.g. `"JP"`, `"US"`)        |

Destination objects also accept additional fields via the `[key: string]: unknown` index signature.

### 3.3 TripStatus Enum

| Value       | Description                     |
| ----------- | ------------------------------- |
| `planning`  | Trip is being planned (default) |
| `active`    | Trip is currently underway      |
| `completed` | Trip has concluded              |

## 4. Day File Reference

Day files (`day-{n}.trkip`) represent a single day of the trip. Each contains a list of scheduled items in its frontmatter and optional narrative content in the Markdown body.

### 4.1 Day Fields

| Field            | Type       | Required | Description                                                                            | Constraints                                  |
| ---------------- | ---------- | -------- | -------------------------------------------------------------------------------------- | -------------------------------------------- |
| `type`           | `string`   | Required | File type discriminator                                                                | Must be `"day"`                              |
| `format_version` | `string`   | Required | Format spec version                                                                    | `"1.0"` for this spec                        |
| `trip`           | `string`   | Required | Slug of the parent trip                                                                | Must match the `slug` in `trip.trkip`        |
| `date`           | `string`   | Required | Calendar date for this day                                                             | ISO 8601 date (`YYYY-MM-DD`)                 |
| `day_number`     | `number`   | Required | Sequential day number                                                                  | Positive integer (1-based)                   |
| `items`          | `Item[]`   | Required | Scheduled items for this day                                                           | YAML array in frontmatter; may be empty `[]` |
| `title`          | `string`   | Optional | Human-readable day title                                                               | e.g. `"Arrival & Shibuya"`                   |
| `cities`         | `string[]` | Optional | Cities visited this day                                                                | Array of city name strings                   |
| `body`           | `string`   | Required | Markdown content after frontmatter (synthesized by parser; do not write as a YAML key) | May be empty string                          |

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

| Field        | Type       | Required | Description                           | Constraints                                                                    |
| ------------ | ---------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| `id`         | `string`   | Required | Unique item identifier                | Format: `{slug}-{nanoid(4)}`; see [6.2 Item ID](#62-item-id)                   |
| `type`       | `ItemType` | Required | Item type discriminator               | One of: `activity`, `meal`, `transport`, `stay`, `shopping`, `rest`            |
| `name`       | `string`   | Required | Human-readable item name              | Non-empty string                                                               |
| `time_start` | `string`   | Optional | Start time                            | `HH:MM` 24-hour format                                                         |
| `time_end`   | `string`   | Optional | End time                              | `HH:MM` 24-hour format                                                         |
| `duration`   | `number`   | Optional | Duration in minutes                   | Numeric; no unit, minimum, or integer requirement enforced at the format layer |
| `location`   | `Location` | Optional | Where this item takes place           | See [4.3 Location Object](#43-location-object)                                 |
| `cost`       | `Cost`     | Optional | Cost of this item                     | See [4.4 Cost Object](#44-cost-object)                                         |
| `category`   | `string`   | Optional | Freeform category tag                 | See [5.2 Common Categories](#52-common-categories) for suggestions             |
| `booked`     | `boolean`  | Optional | Whether this item is confirmed/booked | Defaults to `false` if omitted                                                 |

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

Categories provide finer-grained classification within an item type. They are **suggestions, not enforced** -- any freeform string is valid as a `category` value. The following are recognized by default:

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
- Non-ASCII input (e.g. `"東京"`, `"Hội An"`) is stripped entirely, producing an empty slug that falls back to `"trip"`.

Examples:

| Input                 | Slug                |
| --------------------- | ------------------- |
| `"Tokyo Spring 2026"` | `tokyo-spring-2026` |
| `"My-Trip!!"`         | `my-trip`           |
| `"東京旅行"`          | `trip` (fallback)   |

### 6.2 Item ID

Item IDs combine a slugified name with a random suffix for uniqueness.

- Format: `{slug}-{nanoid(4)}`
- Slug: `slugify(name, 36)` with a fallback to `"item"` if the result is empty.
- Suffix: 4 characters from the nanoid alphabet (CSPRNG-backed).
- nanoid alphabet: `abcdefghijklmnopqrstuvwxyz0123456789` (36 characters, lowercase alphanumeric only).

Examples:

| Input Name           | Possible ID             |
| -------------------- | ----------------------- |
| `"Shibuya Crossing"` | `shibuya-crossing-a1b2` |
| `"Lunch at 鳥貴族"`  | `lunch-at-c3d4`         |
| `"東京タワー"`       | `item-e5f6` (fallback)  |

### 6.3 Slugify Rules

The `slugify(input, maxLength?)` function applies the following transformations in order:

1. Convert to lowercase.
2. Remove all characters except ASCII letters (`a-z`), digits (`0-9`), spaces, and hyphens.
3. Replace whitespace sequences with a single hyphen.
4. Collapse consecutive hyphens into one.
5. Trim leading and trailing hyphens.
6. If `maxLength` is specified and the slug exceeds it, truncate at the last hyphen before the limit to avoid mid-word cuts.

---

## 7. Currencies

The `.trkip` format uses [ISO 4217](https://en.wikipedia.org/wiki/ISO_4217) three-letter currency codes for `home_currency` (trip files) and `cost.currency` (item cost objects).

Cost amounts are expressed in **minor units** (cents, pence, sen, etc.) as integers. For example, $12.50 USD is stored as `1250`. Non-integer amounts produce a validation warning.

### Recognized Currency Codes

The parser recognizes the following 35 common currencies. Codes outside this set are accepted but produce a warning — the format is permissive by design.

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

Any valid ISO 4217 code can be used. Unrecognized codes trigger a warning, not an error, so the format supports all world currencies without requiring parser updates.

---

## 8. Validation Rules

> **Note**: Validation rules may evolve with F1.7 (Validation Engine). The rules below reflect format version `1.0`.

The parser validates `.trkip` files at three levels: trip fields, day fields, and item fields. Folder-level validation runs when parsing an entire trip folder. Issues are classified as **errors** (parsing fails, `data` is `null`) or **warnings** (parsing succeeds, issue is informational).

> **Important**: The Constraints column in §3–§4 field reference tables describes format-level requirements — what valid data should contain. Not all constraints are enforced by the current parser. The tables below are the authoritative reference for what the parser currently validates. Constraints not listed here as errors or warnings are aspirational and may be enforced in future versions.

### Trip Errors

| Field                  | Rule                                        | Severity |
| ---------------------- | ------------------------------------------- | -------- |
| `type`                 | Must be `"trip"`                            | error    |
| `format_version`       | Required; must be a non-empty value         | error    |
| `name`                 | Required; must be a non-empty string        | error    |
| `slug`                 | Required; must be a non-empty string        | error    |
| `home_currency`        | Required; must be a non-empty string        | error    |
| `start_date`           | Required; must be a valid `YYYY-MM-DD` date | error    |
| `end_date`             | Required; must be a valid `YYYY-MM-DD` date | error    |
| `destinations`         | Must be an array                            | error    |
| `destinations[n].name` | Required; must be a string                  | error    |
| `destinations[n].lat`  | Required; must be a number                  | error    |
| `destinations[n].lng`  | Required; must be a number                  | error    |

### Day Errors

| Field            | Rule                                             | Severity |
| ---------------- | ------------------------------------------------ | -------- |
| `type`           | Must be `"day"`                                  | error    |
| `format_version` | Required; must be a non-empty value              | error    |
| `trip`           | Required; must be a non-empty string (trip slug) | error    |
| `date`           | Required; must be a valid `YYYY-MM-DD` date      | error    |
| `day_number`     | Required; must be a positive integer (≥ 1)       | error    |
| `items`          | Must be an array                                 | error    |

### Item Errors

Items are validated within day files. Each rule applies per item at index `n`.

| Field                    | Rule                                                                                     | Severity |
| ------------------------ | ---------------------------------------------------------------------------------------- | -------- |
| `items[n].id`            | Required; must be a string                                                               | error    |
| `items[n].type`          | Required; must be a string                                                               | error    |
| `items[n].type`          | Must be a valid `ItemType` (`activity`, `meal`, `transport`, `stay`, `shopping`, `rest`) | error    |
| `items[n].name`          | Required; must be a string                                                               | error    |
| `items[n].cost.amount`   | Required when `cost` is present; must be a number                                        | error    |
| `items[n].cost.currency` | Required when `cost` is present; must be a non-empty string                              | error    |
| `items[n].location.name` | Required when `location` is present; must be a non-empty string                          | error    |

### Warnings

Warnings are informational and do not prevent successful parsing.

| Scope  | Field                    | Rule                                                                   | Severity |
| ------ | ------------------------ | ---------------------------------------------------------------------- | -------- |
| Trip   | `format_version`         | Unknown version (not `"1.0"`); parsing continues with best effort      | warning  |
| Trip   | `home_currency`          | Not a recognized ISO 4217 code (see [§7 Currencies](#7-currencies))    | warning  |
| Trip   | `end_date`               | `end_date` is before `start_date`                                      | warning  |
| Trip   | `status`                 | Unknown trip status (valid values: `planning`, `active`, `completed`)  | warning  |
| Trip   | _(any)_                  | Unknown field `"{fieldname}"` — preserved                              | warning  |
| Day    | `format_version`         | Unknown version (not `"1.0"`); parsing continues with best effort      | warning  |
| Day    | _(any)_                  | Unknown field `"{fieldname}"` — preserved                              | warning  |
| Item   | `items[n].id`            | Duplicate item ID within the same day file                             | warning  |
| Item   | `items[n].cost.amount`   | Non-integer value (amounts should be in minor units)                   | warning  |
| Item   | `items[n].cost.currency` | Not a recognized ISO 4217 code                                         | warning  |
| Item   | `items[n].time_start`    | Invalid time format (expected `HH:MM`, 24-hour)                        | warning  |
| Item   | `items[n].time_end`      | Invalid time format (expected `HH:MM`, 24-hour)                        | warning  |
| Folder | `type`                   | Multiple trip files found — later file overwrites earlier              | warning  |
| Folder | `type`                   | Unrecognized or missing file type — file skipped                       | warning  |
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

This means any field beyond the defined schema is captured in the parsed object, not silently dropped.

### Unknown Field Preservation

When the parser encounters a field not in the known field set (e.g., `weather` on a day file or `rating` on an item), it:

1. **Preserves** the field on the parsed object via the spread operator (`...fm.data`)
2. **Emits a warning**: `Unknown field "weather" — preserved`
3. **Does not reject** the file

This guarantees that a parse → serialize roundtrip does not lose data added by newer format versions or third-party tools.

### Unknown Format Versions

When `format_version` is present but does not match the current version (`"1.0"`):

- A **warning** is emitted: `Unknown format_version "X", parsing with best effort`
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
- **Warn, don't reject**: If you encounter an unknown `format_version`, parse what you can and surface a warning to the user.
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
