# F1.2: Core SQLite Schema — Design Doc

## Overview

Normalized SQLite schema for persisting trip planning data. Five tables with a repository-per-entity ORM layer built on the existing `BaseRepository` and `MigrationRunner` from Epic 0. Location and cost are flattened onto items (1:1 relationships); tags get a junction table for queryability.

### Design Goals

- **Storage-efficient**: Normalize to eliminate duplication; flatten 1:1 relationships to avoid per-row overhead of separate tables.
- **Queryable**: Indexes on every FK and every column used in cross-trip discovery queries (country, tag, currency).
- **Forward-compatible**: `extra_fields TEXT` column (JSON, max 4KB) on `trips`, `destinations`, `days`, and `items` preserves unknown fields from `.trkip` import.
- **Immutable domain objects**: Repositories return new objects on every read; never mutate inputs.

### Dependencies

- `SqliteAdapter` (F0.3) — `execute()`, `executeBatch()`, transaction support
- `BaseRepository<T>` (F0.3) — abstract CRUD with `toRow()`/`fromRow()` mapping
- `MigrationRunner` (F0.3) — version-tracked, idempotent migrations
- `.trkip` format types (F1.1) — `Trip`, `Day`, `Item`, `Destination`, `Location`, `Cost`

---

## Schema

### `trips`

| Column           | Type | Constraint                  | Notes                                         |
| ---------------- | ---- | --------------------------- | --------------------------------------------- |
| `id`             | TEXT | PK                          | = slug from .trkip frontmatter (not nanoid)   |
| `format_version` | TEXT | NOT NULL                    | e.g. "1.0"                                    |
| `name`           | TEXT | NOT NULL                    | Human-readable trip name                      |
| `start_date`     | TEXT | NOT NULL                    | ISO 8601 (YYYY-MM-DD)                         |
| `end_date`       | TEXT | NOT NULL                    | ISO 8601 (YYYY-MM-DD)                         |
| `home_currency`  | TEXT | NOT NULL                    | ISO 4217 currency code                        |
| `status`         | TEXT | NOT NULL DEFAULT 'planning' | 'planning' \| 'active' \| 'completed'         |
| `body`           | TEXT | NOT NULL DEFAULT ''         | Markdown body preserved from .trkip           |
| `extra_fields`   | TEXT |                             | JSON object, max 4KB, validated in repository |
| `created_at`     | TEXT | NOT NULL                    | ISO 8601 UTC timestamp                        |
| `updated_at`     | TEXT | NOT NULL                    | ISO 8601 UTC timestamp                        |

### `destinations`

| Column         | Type    | Constraint                                 | Notes                |
| -------------- | ------- | ------------------------------------------ | -------------------- |
| `id`           | TEXT    | PK                                         | nanoid               |
| `trip_id`      | TEXT    | NOT NULL, FK → trips(id) ON DELETE CASCADE |                      |
| `name`         | TEXT    | NOT NULL                                   | City/region name     |
| `lat`          | REAL    | NOT NULL                                   | Latitude             |
| `lng`          | REAL    | NOT NULL                                   | Longitude            |
| `country`      | TEXT    |                                            | ISO country name     |
| `sort_order`   | INTEGER | NOT NULL                                   | Ordering within trip |
| `extra_fields` | TEXT    |                                            | JSON object, max 4KB |

### `days`

| Column           | Type    | Constraint                                 | Notes                 |
| ---------------- | ------- | ------------------------------------------ | --------------------- |
| `id`             | TEXT    | PK                                         | nanoid                |
| `trip_id`        | TEXT    | NOT NULL, FK → trips(id) ON DELETE CASCADE |                       |
| `format_version` | TEXT    | NOT NULL                                   |                       |
| `date`           | TEXT    | NOT NULL                                   | ISO 8601 (YYYY-MM-DD) |
| `day_number`     | INTEGER | NOT NULL                                   | 1-indexed             |
| `title`          | TEXT    |                                            | Optional day title    |
| `cities`         | TEXT    |                                            | JSON array of strings |
| `body`           | TEXT    | NOT NULL DEFAULT ''                        | Markdown body         |
| `extra_fields`   | TEXT    |                                            | JSON object, max 4KB  |

### `items`

| Column              | Type    | Constraint                                | Notes                                                     |
| ------------------- | ------- | ----------------------------------------- | --------------------------------------------------------- |
| `id`                | TEXT    | PK                                        | nanoid on creation; preserved from .trkip on import       |
| `day_id`            | TEXT    | NOT NULL, FK → days(id) ON DELETE CASCADE |                                                           |
| `type`              | TEXT    | NOT NULL                                  | ItemType: activity, meal, transport, stay, shopping, rest |
| `name`              | TEXT    | NOT NULL                                  |                                                           |
| `time_start`        | TEXT    |                                           | HH:MM                                                     |
| `time_end`          | TEXT    |                                           | HH:MM                                                     |
| `duration`          | INTEGER |                                           | Minutes                                                   |
| `category`          | TEXT    |                                           |                                                           |
| `booked`            | INTEGER |                                           | 0/1 boolean                                               |
| `sort_order`        | INTEGER | NOT NULL                                  | Ordering within day                                       |
| `location_name`     | TEXT    |                                           | Flattened Location fields                                 |
| `location_address`  | TEXT    |                                           |                                                           |
| `location_lat`      | REAL    |                                           |                                                           |
| `location_lng`      | REAL    |                                           |                                                           |
| `location_place_id` | TEXT    |                                           |                                                           |
| `cost_amount`       | INTEGER |                                           | Minor units (e.g. 980 = 9.80 in 2-exponent currency)      |
| `cost_currency`     | TEXT    |                                           | ISO 4217                                                  |
| `extra_fields`      | TEXT    |                                           | JSON object, max 4KB                                      |

### `trip_tags`

| Column    | Type | Constraint                                 | Notes                 |
| --------- | ---- | ------------------------------------------ | --------------------- |
| `trip_id` | TEXT | NOT NULL, FK → trips(id) ON DELETE CASCADE |                       |
| `tag`     | TEXT | NOT NULL                                   |                       |
|           |      | PK: `(trip_id, tag)`                       | Composite primary key |

---

## Indexes

| Index                         | Columns                     | Rationale                      |
| ----------------------------- | --------------------------- | ------------------------------ |
| `idx_destinations_trip_id`    | `destinations(trip_id)`     | Load destinations for a trip   |
| `idx_destinations_country`    | `destinations(country)`     | "Find trips visiting Japan"    |
| `idx_days_trip_id_day_number` | `days(trip_id, day_number)` | Load days in order for a trip  |
| `idx_items_day_id`            | `items(day_id)`             | Load items for a day           |
| `idx_items_cost_currency`     | `items(cost_currency)`      | Budget aggregation by currency |
| `idx_trip_tags_tag`           | `trip_tags(tag)`            | "Find trips tagged X"          |

Primary keys are auto-indexed. `trip_tags(trip_id)` is covered by the composite PK.

---

## Migration

Single migration (version 1) applied via `MigrationRunner`:

- Uses `executeBatch()` for atomicity (all tables created or none)
- All `CREATE TABLE` statements use `IF NOT EXISTS` for idempotency (per MigrationRunner's ledger-gap warning)
- `down()` drops all tables in reverse dependency order: `trip_tags`, `items`, `days`, `destinations`, `trips`
- Registered in `src/shared/db/migrations/index.ts`

---

## Repository Layer

### Base Pattern

All repositories extend `BaseRepository<T>` except `TripTagRepository` (composite PK doesn't fit `findById(id)` pattern).

Each repository's `toRow()` / `fromRow()`:

- Serializes/deserializes `extra_fields` as JSON
- Validates `extra_fields` size (max 4096 bytes serialized)
- Throws `ExtraFieldsError` on violation (entity type + actual size in message)

### `TripRepository extends BaseRepository<PersistedTrip>`

| Method                              | Returns                  | Description                                            |
| ----------------------------------- | ------------------------ | ------------------------------------------------------ |
| `findAll()`                         | `PersistedTrip[]`        | Inherited                                              |
| `findById(slug)`                    | `PersistedTrip \| null`  | Inherited                                              |
| `create(trip)`                      | `PersistedTrip`          | Inherited; sets `created_at` and `updated_at`          |
| `update(trip)`                      | `PersistedTrip`          | Inherited; updates `updated_at`                        |
| `delete(slug)`                      | `void`                   | Inherited; cascades to destinations, days, items, tags |
| `findWithDestinations(slug)`        | `{ trip, destinations }` | Single query with JOIN                                 |
| `findWithEverything(slug)`          | `FullTrip`               | Trip + destinations + days + items + tags              |
| `findByTag(tag)`                    | `PersistedTrip[]`        | JOIN through trip_tags                                 |
| `findByDestinationCountry(country)` | `PersistedTrip[]`        | JOIN through destinations                              |

### `DestinationRepository extends BaseRepository<PersistedDestination>`

| Method                                   | Returns                  | Description                                        |
| ---------------------------------------- | ------------------------ | -------------------------------------------------- |
| `findByTripId(tripId)`                   | `PersistedDestination[]` | Ordered by `sort_order`                            |
| `replaceForTrip(tripId, destinations[])` | `PersistedDestination[]` | Delete-and-reinsert (destinations edited as a set) |

### `DayRepository extends BaseRepository<PersistedDay>`

| Method                 | Returns          | Description                         |
| ---------------------- | ---------------- | ----------------------------------- |
| `findByTripId(tripId)` | `PersistedDay[]` | Ordered by `day_number`             |
| `findWithItems(dayId)` | `{ day, items }` | Day + items ordered by `sort_order` |

### `ItemRepository extends BaseRepository<PersistedItem>`

| Method                        | Returns           | Description               |
| ----------------------------- | ----------------- | ------------------------- |
| `findByDayId(dayId)`          | `PersistedItem[]` | Ordered by `sort_order`   |
| `reorder(dayId, itemIds[])`   | `void`            | Batch update `sort_order` |
| `moveToDay(itemId, newDayId)` | `PersistedItem`   | Re-parent an item         |

`toRow()` flattens `location?: Location` and `cost?: Cost` to prefixed columns.
`fromRow()` reconstructs nested objects (null if all prefixed columns are null).

### `TripTagRepository` (standalone, no BaseRepository)

| Method                           | Returns    | Description             |
| -------------------------------- | ---------- | ----------------------- |
| `findByTripId(tripId)`           | `string[]` | Tag names for a trip    |
| `replaceForTrip(tripId, tags[])` | `void`     | Delete-and-reinsert     |
| `findTripsByTag(tag)`            | `string[]` | Trip IDs matching a tag |

---

## Domain Types

Persisted types extend the F1.1 format types with DB-specific fields.

**Key mapping rules:**

- `Trip.slug` is omitted from `PersistedTrip` — the DB `id` column carries the slug value. `toRow()` maps `slug` → `id`; `fromRow()` maps `id` → `slug` (and sets `id` as alias).
- `Item.id` from the `.trkip` format IS the DB `id` — item IDs are preserved on import, not replaced. The nanoid PK in the schema is populated from the format's `Item.id`.
- `Day.type`, `Day.trip`, `Day.items` are omitted — `type` is implicit, `trip` becomes `trip_id` FK, `items` are a separate table.

```typescript
// Trip.slug → DB id column; Trip.type omitted (implicit)
interface PersistedTrip extends Omit<Trip, 'type' | 'slug'> {
  readonly id: string // = slug
  readonly slug: string // alias for id, kept for domain compatibility
  readonly created_at: string
  readonly updated_at: string
}

// Destination gains id, trip_id, sort_order
interface PersistedDestination extends Destination {
  readonly id: string // nanoid
  readonly trip_id: string
  readonly sort_order: number
}

// Day.type, Day.trip, Day.items omitted; gains id, trip_id
interface PersistedDay extends Omit<Day, 'type' | 'trip' | 'items'> {
  readonly id: string // nanoid
  readonly trip_id: string
}

// Item.id preserved from .trkip format; gains day_id, sort_order
interface PersistedItem extends Item {
  readonly day_id: string
  readonly sort_order: number
}

interface FullTrip {
  readonly trip: PersistedTrip
  readonly destinations: readonly PersistedDestination[]
  readonly days: readonly PersistedDay[]
  readonly items: readonly PersistedItem[] // all items across all days
  readonly tags: readonly string[]
}
```

---

## Extra Fields Validation

Enforced in each repository's `toRow()` before INSERT/UPDATE:

1. Parse `extra_fields` — must be a JSON object (not array, not primitive, not null). Absent extra fields are stored as `null` (not `"{}"`).
2. Serialize to string and measure byte length (`new TextEncoder().encode(json).byteLength`).
3. If > 4096 bytes, throw `ExtraFieldsError` with entity type and actual size.
4. On `fromRow()`, parse JSON string back to object. `null` column → `undefined` on domain type.

---

## Decisions Log

| Decision                                   | Rationale                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 5 tables, not 6                            | Location and cost are 1:1 with items; flattening avoids row overhead without losing queryability                          |
| `trips.id = slug`                          | Matches .trkip format; slug is the natural identifier                                                                     |
| `extra_fields` with 4KB cap                | Forward-compatible unknown field preservation; cap prevents bloat; reject (not truncate) on overflow                      |
| Tags as junction table                     | Queryable by tag; storage-efficient when tags repeat across trips                                                         |
| `cities` as JSON array on days             | Rarely queried independently; 1-3 values; not worth a table                                                               |
| Single migration                           | No existing data; no benefit to splitting across versions                                                                 |
| `created_at` / `updated_at` on trips only  | Days and items don't need audit timestamps in current scope                                                               |
| `ON DELETE CASCADE` everywhere             | Deleting a trip cleans up the full graph; no orphans                                                                      |
| Option A (relationship-aware repositories) | Named methods for predictable joins; avoids building query-builder infrastructure                                         |
| No SAVEPOINT wrapper for migration v1      | `IF NOT EXISTS` idempotency is sufficient for the first migration; SAVEPOINT wrapper deferred until data migrations exist |
