import { and, count, desc, eq, ne } from 'drizzle-orm';

import type { Database } from '../database';
import { rows, voyages } from '../schema';

/** Starts a new voyage, which becomes the current one (R47's restart, R62's new voyage). */
export function startVoyage(db: Database, startedAtMs: number): number {
  return db.insert(voyages).values({ startedAtMs }).returning({ id: voyages.id }).get().id;
}

/** The current voyage's id, or null before the first one starts. */
export function readCurrentVoyageId(db: Database): number | null {
  const latest = db
    .select({ id: voyages.id })
    .from(voyages)
    .orderBy(desc(voyages.id))
    .limit(1)
    .get();
  return latest?.id ?? null;
}

/**
 * Where the ship is on a voyage: the count of its completed rows (R62, KTD17). Partly rowed rows and
 * Row freely don't move it.
 */
export function readRoutePosition(db: Database, voyageId: number): number {
  const [only] = db
    .select({ stops: count() })
    .from(rows)
    .where(and(eq(rows.voyageId, voyageId), eq(rows.outcome, 'completed'), ne(rows.kind, 'free')))
    .all();
  if (only === undefined) throw new Error('Counting the route position returned no result');
  return only.stops;
}
