import { CASUAL_EFFORTS, CASUAL_LENGTHS, type CasualEffort } from '../../../domain/profile/profile';
import type { RowIdentity } from '../../../domain/rows/rowRecord';
import { oneOf } from './values';

/** A row identity as the `rows` and `checkpoint` tables store it (schema.ts, `identityColumns`). */
export type IdentityColumns = {
  readonly kind: RowIdentity['kind'];
  readonly sessionIndex: number | null;
  readonly casualEffort: CasualEffort | null;
  readonly casualLength: number | null;
};

/** The columns that store a row identity. */
export function toIdentityColumns(identity: RowIdentity): IdentityColumns {
  switch (identity.kind) {
    case 'voyage':
      return {
        kind: identity.kind,
        sessionIndex: identity.sessionIndex,
        casualEffort: null,
        casualLength: null,
      };
    case 'casual':
      return {
        kind: identity.kind,
        sessionIndex: null,
        casualEffort: identity.effort,
        casualLength: identity.length,
      };
    case 'free':
      return { kind: identity.kind, sessionIndex: null, casualEffort: null, casualLength: null };
  }
}

/** The row identity stored in these columns; throws if they don't make one, naming `where`. */
export function readIdentity(columns: IdentityColumns, where: string): RowIdentity {
  switch (columns.kind) {
    case 'voyage':
      if (columns.sessionIndex === null) throw new Error(`${where} is a voyage row with no index`);
      return { kind: 'voyage', sessionIndex: columns.sessionIndex };
    case 'casual':
      if (columns.casualEffort === null || columns.casualLength === null) {
        throw new Error(`${where} is a casual row with no effort or length`);
      }
      return {
        kind: 'casual',
        effort: oneOf(columns.casualEffort, CASUAL_EFFORTS, `${where}'s casual_effort`),
        length: oneOf(columns.casualLength, CASUAL_LENGTHS, `${where}'s casual_length`),
      };
    case 'free':
      return { kind: 'free' };
  }
}
