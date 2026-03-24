/**
 * migrations/index.ts
 *
 * Registry of all database migrations for trKip Planner.
 *
 * Schema migrations are intentionally deferred to Epic 1 (F1.2).
 * This file exists so the MigrationRunner has a stable import target.
 * Add entries here in ascending `version` order as new migrations are created.
 */

import type { Migration } from '../MigrationRunner'

export const migrations: readonly Migration[] = []
