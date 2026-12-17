import { asc, eq } from 'drizzle-orm';

import { ENJOYMENT_RATINGS, type RowRecord, type SavedRow } from '../../../domain/rows/rowRecord';
import type { Database } from '../database';
import { heartRateSamples, rows } from '../schema';
import { clearCheckpointOfRow } from './checkpointRepository';
import { readIdentity, toIdentityColumns } from './rowIdentity';
import { oneOfOrNull } from './values';

// Well under SQLite's limit on bound values, however long the row.
const SAMPLES_PER_INSERT = 500;

/**
 * Saves a finished row and its heart-rate samples to a voyage, and clears the row's own checkpoint,
 * all in one transaction: a kill part way leaves either the checkpoint or the saved row, never both.
 * A row is known by its voyage and start time, so saving the same row again is refused and the ship
 * can't move twice for it; another row's checkpoint is left alone.
 */
export function saveRow(db: Database, voyageId: number, record: RowRecord): number {
  return db.transaction((tx) => {
    const { id } = tx
      .insert(rows)
      .values({
        voyageId,
        ...toIdentityColumns(record.row),
        path: record.path,
        startedAtMs: record.startedAtMs,
        day: record.day,
        plannedMs: record.plannedMs,
        rowedMs: record.rowedMs,
        outcome: record.outcome,
        enjoyment: record.enjoyment,
        distanceMetres: record.distanceMetres,
      })
      .returning({ id: rows.id })
      .get();
    for (let start = 0; start < record.heartRateSamples.length; start += SAMPLES_PER_INSERT) {
      const batch = record.heartRateSamples.slice(start, start + SAMPLES_PER_INSERT);
      tx.insert(heartRateSamples)
        .values(batch.map((sample) => ({ rowId: id, atMs: sample.atMs, bpm: sample.bpm })))
        .run();
    }
    clearCheckpointOfRow(tx, voyageId, record.startedAtMs);
    return id;
  });
}

/** A voyage's rows in the order they were saved, each with its samples in time order. */
export function readRows(db: Database, voyageId: number): SavedRow[] {
  return db
    .select()
    .from(rows)
    .where(eq(rows.voyageId, voyageId))
    .orderBy(asc(rows.id))
    .all()
    .map((row) => ({
      id: row.id,
      row: readIdentity(row, `row ${row.id}`),
      path: row.path,
      startedAtMs: row.startedAtMs,
      day: row.day,
      plannedMs: row.plannedMs,
      rowedMs: row.rowedMs,
      outcome: row.outcome,
      enjoyment: oneOfOrNull(row.enjoyment, ENJOYMENT_RATINGS, `row ${row.id}'s enjoyment`),
      distanceMetres: row.distanceMetres,
      heartRateSamples: db
        .select({ atMs: heartRateSamples.atMs, bpm: heartRateSamples.bpm })
        .from(heartRateSamples)
        .where(eq(heartRateSamples.rowId, row.id))
        .orderBy(asc(heartRateSamples.atMs))
        .all(),
    }));
}
