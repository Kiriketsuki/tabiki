# F1.1: .trkip Format Specification — Design Doc

## Overview

The `.trkip` format is a hybrid YAML frontmatter + markdown interchange format for trip planning data. It is the structured language that trKip Planner, AI agents, and external tools use to represent trips.

### Design Goals

- **Machine-readable**: YAML frontmatter holds all structured data. AI agents generate it, the app parses it deterministically.
- **Human-readable**: Markdown body is free-form notes preserved on round-trip. Opens cleanly in any text editor or Obsidian.
- **Offline-first**: Files are self-contained. A trip is a folder with `trip.trkip` + `day-{n}.trkip` files — no external dependencies.
- **Forward-compatible**: Unknown fields are warnings, not errors. Unknown `format_version` triggers best-effort parse.

### Frontmatter/Body Split

All structured data lives in YAML frontmatter. The markdown body after the closing `---` is an opaque blob — the app preserves it on round-trip but never parses it for structure. Both trip and day files support a body.

---

## File Structure

A trip is a folder containing one trip file and one or more day files:

```
my-tokyo-trip/
├── trip.trkip        # Trip metadata + destinations
├── day-1.trkip       # Day 1 itinerary items
├── day-2.trkip
└── day-3.trkip
```

Discovery is convention-based: glob for `*.trkip`, identify by `type` field, order days by `date`.

---

## Trip File

### Example

```yaml
---
type: trip
format_version: "1.0"
name: "Tokyo & Kyoto Spring 2026"
slug: tokyo-kyoto-spring-2026
start_date: 2026-04-10
end_date: 2026-04-17
home_currency: SGD
status: planning
destinations:
  - name: Tokyo
    lat: 35.6762
    lng: 139.6503
    country: Japan
  - name: Kyoto
    lat: 35.0116
    lng: 135.7681
    country: Japan
---

A week exploring Tokyo's modern energy and Kyoto's ancient temples.
Focusing on cherry blossom spots, local food, and day trips.

## Packing List
- [ ] JR Pass (7-day)
- [ ] Portable WiFi
- [ ] Rain jacket
```

### Fields

| Field            | Type   | Required | Description                                             |
| ---------------- | ------ | -------- | ------------------------------------------------------- |
| `type`           | string | yes      | Always `"trip"`                                         |
| `format_version` | string | yes      | Format version, currently `"1.0"`                       |
| `name`           | string | yes      | Human-readable trip name                                |
| `slug`           | string | yes      | URL/filesystem-safe identifier, used as folder name     |
| `start_date`     | string | yes      | ISO 8601 date (`YYYY-MM-DD`)                            |
| `end_date`       | string | yes      | ISO 8601 date (`YYYY-MM-DD`)                            |
| `home_currency`  | string | yes      | ISO 4217 currency code for the traveler's home currency |
| `destinations`   | array  | yes      | List of destination objects (see below)                 |
| `status`         | string | no       | `planning` (default), `active`, or `completed`          |

### Destination Object

| Field     | Type   | Required | Description      |
| --------- | ------ | -------- | ---------------- |
| `name`    | string | yes      | Destination name |
| `lat`     | number | yes      | Latitude         |
| `lng`     | number | yes      | Longitude        |
| `country` | string | no       | Country name     |

---

## Day File

### Example

```yaml
---
type: day
format_version: '1.0'
trip: tokyo-kyoto-spring-2026
date: 2026-04-11
day_number: 2
title: 'Shibuya & Harajuku'
cities:
  - Tokyo
items:
  - id: meiji-shrine-a7k2
    type: activity
    name: Meiji Shrine
    time_start: '09:00'
    time_end: '10:30'
    duration: 90
    location:
      name: Meiji Jingu
      address: 1-1 Yoyogikamizonocho, Shibuya
      lat: 35.6764
      lng: 139.6993
    cost:
      amount: 0
      currency: JPY
    category: temple
    booked: false
  - id: ichiran-ramen-b3x9
    type: meal
    name: Ichiran Ramen Shibuya
    time_start: '12:30'
    time_end: '13:15'
    duration: 45
    location:
      name: Ichiran Shibuya
      lat: 35.6595
      lng: 139.7005
    cost:
      amount: 980
      currency: JPY
    category: lunch
    booked: false
  - id: takeshita-street-c1m4
    type: activity
    name: Takeshita Street
    time_start: '14:00'
    category: shopping
---
Shibuya crossing in the morning is less crowded. Head to Meiji Shrine
early before the tour groups arrive.

The ramen spot Yuki recommended — get the extra-rich broth option.
```

### Fields

| Field            | Type     | Required | Description                                        |
| ---------------- | -------- | -------- | -------------------------------------------------- |
| `type`           | string   | yes      | Always `"day"`                                     |
| `format_version` | string   | yes      | Format version, currently `"1.0"`                  |
| `trip`           | string   | yes      | Slug of the parent trip                            |
| `date`           | string   | yes      | ISO 8601 date (`YYYY-MM-DD`)                       |
| `day_number`     | integer  | yes      | 1-based day index                                  |
| `items`          | array    | yes      | List of itinerary item objects                     |
| `title`          | string   | no       | Human-readable day label (e.g. "Arrival Day")      |
| `cities`         | string[] | no       | Primary cities for this day (for multi-city trips) |

### Item Object

| Field        | Type    | Required | Description                                                         |
| ------------ | ------- | -------- | ------------------------------------------------------------------- |
| `id`         | string  | yes      | Slug + 4-char nanoid (e.g. `meiji-shrine-a7k2`)                     |
| `type`       | string  | yes      | One of: `activity`, `meal`, `transport`, `stay`, `shopping`, `rest` |
| `name`       | string  | yes      | Display name                                                        |
| `time_start` | string  | no       | `HH:MM` format                                                      |
| `time_end`   | string  | no       | `HH:MM` format                                                      |
| `duration`   | integer | no       | Duration in minutes                                                 |
| `location`   | object  | no       | Location object (see below)                                         |
| `cost`       | object  | no       | Cost object (see below)                                             |
| `category`   | string  | no       | Open-ended categorization string                                    |
| `booked`     | boolean | no       | Default `false`                                                     |

### Location Object

| Field      | Type   | Required                  | Description               |
| ---------- | ------ | ------------------------- | ------------------------- |
| `name`     | string | yes (if location present) | Location name             |
| `address`  | string | no                        | Street address            |
| `lat`      | number | no                        | Latitude                  |
| `lng`      | number | no                        | Longitude                 |
| `place_id` | string | no                        | External place identifier |

### Cost Object

| Field      | Type    | Required              | Description                                         |
| ---------- | ------- | --------------------- | --------------------------------------------------- |
| `amount`   | integer | yes (if cost present) | Amount in minor currency units (cents, pence, etc.) |
| `currency` | string  | yes (if cost present) | ISO 4217 currency code                              |

**Minor units convention:** The `amount` is an integer in the currency's smallest unit. The ISO 4217 exponent determines interpretation:

| Currency | Exponent | `amount: 1500` means |
| -------- | -------- | -------------------- |
| USD      | 2        | $15.00               |
| JPY      | 0        | ¥1500                |
| BHD      | 3        | BHD 1.500            |

Zero precision loss, no floating point.

**Free items:** `amount: 0` is valid and preferred over omitting `cost` entirely. A present `cost` with `amount: 0` signals "this item is free" explicitly; an absent `cost` signals "cost is unknown/not tracked."

---

## ID Generation

### Trip Slug

- Slugify the trip `name`: lowercase, replace spaces/special chars with hyphens, strip non-alphanumeric-hyphens, collapse consecutive hyphens, trim leading/trailing hyphens
- Max length: 50 chars (truncate at word boundary)
- No nanoid suffix — slug is stable, used as folder name and referenced by day files

### Item ID

- Format: `{slug}-{nanoid(4)}`
- Slug portion: slugify the item `name`, cap at 36 chars (truncate at word boundary)
- Nanoid: 4 characters, alphabet `a-z0-9` (lowercase alphanumeric only)
- Total max: 41 chars
- Examples: `meiji-shrine-a7k2`, `ichiran-ramen-b3x9`, `airport-transfer-to-hotel-z4w1`

### Collision Handling

The 4-char nanoid over `[a-z0-9]` gives 1,679,616 combinations — collisions within a single trip are negligible. Duplicate IDs within a day file are reported as a warning.

---

## Cross-File Validation

Cross-file consistency checks (e.g., day file `trip` slug matching `trip.trkip` slug, day `date` within trip date range) are **deferred to F1.7 (Validation Engine)**. The folder parser in F1.1 parses files independently; it does not enforce cross-file invariants.

---

## Validation

### Two-Tier System

Files are validated with a two-tier error/warning system. Errors reject the file (`data: null` in the parse result). Warnings accept the file with issues reported.

### Errors (file rejected)

| Rule                         | Applies to | Description                                                                       |
| ---------------------------- | ---------- | --------------------------------------------------------------------------------- |
| Missing `type`               | all        | No `type` field in frontmatter                                                    |
| Invalid `type`               | all        | `type` not `trip` or `day`                                                        |
| Missing `format_version`     | all        | No `format_version` field                                                         |
| Missing required field       | trip       | Any of: `name`, `slug`, `start_date`, `end_date`, `destinations`, `home_currency` |
| Missing required field       | day        | Any of: `trip`, `date`, `day_number`, `items`                                     |
| `items` not array            | day        | `items` present but not a YAML sequence                                           |
| `destinations` not array     | trip       | `destinations` present but not a YAML sequence                                    |
| Destination missing required | trip       | Any destination without `name`, `lat`, or `lng`                                   |
| Item missing required        | day        | Any item without `id`, `type`, or `name`                                          |
| Invalid item type            | day        | Item `type` not in allowed set                                                    |
| Invalid date                 | all        | `date`, `start_date`, `end_date` not valid `YYYY-MM-DD`                           |

### Warnings (file accepted, issues reported)

| Rule                     | Applies to | Description                                                          |
| ------------------------ | ---------- | -------------------------------------------------------------------- |
| Unknown fields           | all        | Fields not in the spec — forward-compatible, preserved on round-trip |
| Unknown `format_version` | all        | Version not recognized — best-effort parse                           |
| Invalid time format      | day        | `time_start`/`time_end` not `HH:MM`                                  |
| Invalid currency         | all        | `cost.currency` or `home_currency` not valid ISO 4217                |
| Day number mismatch      | day        | `day_number` doesn't match position in date sequence                 |
| Duplicate item ID        | day        | Two items share the same `id` within one day file                    |

### ParseResult Shape

```typescript
type ParseResult<T> = {
  data: T | null
  validation: {
    errors: ValidationIssue[]
    warnings: ValidationIssue[]
  }
}

type ValidationIssue = {
  field: string
  message: string
  value?: unknown
}
```

`data` is `null` if any errors are present. Warnings never prevent parsing.

---

## Format Versioning

- Every file includes `format_version: "1.0"`
- Missing `format_version` is an error (file rejected)
- Unknown `format_version` (e.g. `"2.0"`) triggers a warning and best-effort parse
- Unknown fields are preserved on round-trip (forward-compatible)

---

## Obsidian Compatibility

The `.trkip` format is **Obsidian-agnostic**. It does not embed wikilinks, tags, or dataview fields at the spec level. However, the format is designed to be compatible:

- YAML frontmatter renders as note properties in Obsidian
- Markdown body renders as note content
- The file extension `.trkip` can be associated with markdown rendering

Obsidian-specific features (wikilinks between day files, tags, dataview fields) are the concern of F1.5, not the format specification.

---

## Architecture

```
src/lib/trkip-format/
├── types/
│   ├── trip.ts            # Trip, Destination interfaces
│   ├── day.ts             # Day, Item, Location, Cost interfaces
│   ├── common.ts          # ParseResult, ValidationResult, ValidationIssue
│   └── index.ts           # re-exports
├── parser/
│   ├── frontmatter.ts     # Extract YAML frontmatter + markdown body
│   ├── trip-parser.ts     # Parse trip.trkip → ParseResult<Trip>
│   ├── day-parser.ts      # Parse day-{n}.trkip → ParseResult<Day>
│   └── folder-parser.ts   # Parse Map<string, string> → ParseResult<TripFolder>
├── serializer/
│   ├── trip-serializer.ts     # Trip → string
│   ├── day-serializer.ts      # Day → string
│   └── folder-serializer.ts   # TripFolder → Map<string, string>
├── ids/
│   └── generate-id.ts     # slugify(name, 36) + '-' + nanoid(4, 'a-z0-9')
├── validation/
│   └── validate.ts         # Shared validation rules, error/warning classification
├── constants.ts            # ITEM_TYPES, COMMON_CATEGORIES, FORMAT_VERSION
└── index.ts                # Public API re-exports
```

### Key Design Decisions

- **Pure TS library** — no Vue, no SQLite, no filesystem. Testable in isolation.
- **Two external deps**: `yaml` for YAML parse/stringify, `nanoid` for ID generation.
- **I/O via `Map<string, string>`** — folder parser takes filename-to-content map, folder serializer returns one. Caller handles filesystem/SQLite/network.
- **Immutable outputs** — parsers and serializers return new objects, never mutate inputs.
- **Markdown body preserved** — parser splits frontmatter and body; serializer re-joins them. Body is an opaque string on the domain model.
- **Validation co-located** — `validate.ts` holds shared rules called by both trip and day parsers. Parsers return `ParseResult<T>` with data + validation.
- **Unknown field preservation** — the `yaml` npm package parses to plain objects by default, preserving all keys. No schema-based parsing that would drop unknown fields. Round-trip fidelity verified by serializer tests.

---

_Authored by: Clault KiperS 4.6_
