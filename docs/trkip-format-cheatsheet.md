# .trkip Format Cheatsheet

## Folder Layout

```
my-trip/
├── trip.trkip       # type: trip (required, exactly one)
├── day-1.trkip      # type: day
├── day-2.trkip      # type: day
└── ...
```

## Trip Required Fields

| Field            | Type            | Example             |
| ---------------- | --------------- | ------------------- |
| `type`           | `"trip"`        | `trip`              |
| `format_version` | `string`        | `"1.0"`             |
| `name`           | `string`        | `Tokyo Spring 2026` |
| `slug`           | `string`        | `tokyo-spring-2026` |
| `start_date`     | `string`        | `"2026-04-01"`      |
| `end_date`       | `string`        | `"2026-04-10"`      |
| `home_currency`  | `string`        | `SGD`               |
| `destinations`   | `Destination[]` | See below           |

**Destination**: `name` (string, required), `lat` (number, required), `lng` (number, required), `country` (string, optional).

**Optional**: `status` (`planning` | `active` | `completed`)

## Day Required Fields

| Field            | Type     | Example             |
| ---------------- | -------- | ------------------- |
| `type`           | `"day"`  | `day`               |
| `format_version` | `string` | `"1.0"`             |
| `trip`           | `string` | `tokyo-spring-2026` |
| `date`           | `string` | `"2026-04-01"`      |
| `day_number`     | `number` | `1`                 |
| `items`          | `Item[]` | `[]`                |

**Optional**: `title` (string), `cities` (string[])

## Item Required Fields

| Field  | Type       | Example                 |
| ------ | ---------- | ----------------------- |
| `id`   | `string`   | `shibuya-crossing-a1b2` |
| `type` | `ItemType` | `activity`              |
| `name` | `string`   | `Shibuya Crossing`      |

**Optional**: `time_start`, `time_end` (HH:MM), `duration` (minutes), `location`, `cost`, `category`, `booked`

## Item Types

`activity` | `meal` | `transport` | `stay` | `shopping` | `rest`

## Sub-Objects

**Location**: `name` (required), `address`, `lat`, `lng`, `place_id` (all optional)

**Cost**: `amount` (number, required), `currency` (string, required)

## ID Format

- **Trip slug**: `slugify(name, 50)` or `"trip"` -- ASCII lowercase + hyphens, max 50 chars
- For a new **item ID**, append a hyphen and 12 random characters from `a-z` and `0-9` to `slugify(name, 36)` or `item`. Keep existing IDs unchanged.

## Minimal Trip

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

## Minimal Day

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
