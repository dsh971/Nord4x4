import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { Button } from '../../design/components/Button';
import { Text } from '../../design/components/Text';
import { colors, space } from '../../design/tokens';
import { describeError } from '../../domain/errors/describeError';
import type { RowingPath } from '../../domain/profile/profile';
import type { SessionPlan } from '../../domain/session/sessionPlan';
import type { Database } from '../../services/db/database';
import { getDatabase, useDatabaseMigrations } from '../../services/db/client';
import { clearCheckpoint } from '../../services/db/repositories/checkpointRepository';
import {
  describeLeftoverRow,
  describeMisfitRow,
  nextLeftoverRowChangeWallMs,
  readLeftover,
  saveLeftoverAsPartlyRowed,
  type Leftover,
} from './leftoverRow';

/**
 * At launch (U8, R1): opens the app's data, then offers the row a killed app left, to pick up or to
 * end as Partly rowed without rowing it again. A checkpoint that can't be read is shown with a way to
 * discard it, and data that can't be opened says so; neither is passed over in silence. Read again
 * each time the screen shows.
 */
export function LeftoverRowOffer({
  path,
  plan,
  onPickUp,
}: {
  path: RowingPath;
  plan: SessionPlan;
  onPickUp: () => void;
}) {
  const migrations = useDatabaseMigrations();
  const [leftover, setLeftover] = useState<Leftover>({ kind: 'none' });
  const [actionError, setActionError] = useState<string | null>(null);
  // Set by the first press, so a second one can't open the row twice; cleared when the screen shows.
  const [isPickingUp, setIsPickingUp] = useState(false);

  const reread = useCallback(() => {
    setIsPickingUp(false);
    if (migrations.kind === 'ready') setLeftover(readLeftover(getDatabase(), plan));
  }, [migrations.kind, plan]);
  useFocusEffect(reread);

  const act = (what: string, change: (db: Database) => void) => () => {
    try {
      change(getDatabase());
      setActionError(null);
    } catch (error) {
      setActionError(`${what} failed: ${describeError(error)}`);
    }
    reread();
  };
  const pickUp = () => {
    setIsPickingUp(true);
    onPickUp();
  };

  if (migrations.kind === 'failed') {
    return <Card eyebrow="The app's data couldn't be opened" body={migrations.error.message} />;
  }
  if (leftover.kind === 'unreadable') {
    return (
      <Card
        eyebrow="An unfinished row couldn't be read"
        body={leftover.message}
        error={actionError}
      >
        <Button
          label="Discard it"
          variant="secondary"
          onPress={act('Discarding it', clearCheckpoint)}
        />
      </Card>
    );
  }
  if (leftover.kind === 'failed') {
    return (
      <Card eyebrow="The app's data couldn't be read" body={leftover.message} error={actionError}>
        <Button label="Try again" variant="secondary" onPress={reread} />
      </Card>
    );
  }
  if (leftover.kind === 'none') return null;
  const endRow = (
    <Button
      label="End the row"
      variant="secondary"
      onPress={act('Ending it', (db) => saveLeftoverAsPartlyRowed(db, leftover, { path }))}
    />
  );
  if (leftover.kind === 'misfit') {
    return (
      <Card
        eyebrow="An unfinished row can't be picked up"
        body={describeMisfitRow(leftover)}
        error={actionError}
      >
        {endRow}
        <Button
          label="Discard it"
          variant="secondary"
          onPress={act('Discarding it', clearCheckpoint)}
        />
      </Card>
    );
  }
  return (
    <UnfinishedRowCard leftover={leftover} plan={plan} error={actionError}>
      <Button label="Pick up the row" onPress={pickUp} isDisabled={isPickingUp} />
      {endRow}
    </UnfinishedRowCard>
  );
}

function UnfinishedRowCard({
  leftover,
  plan,
  error,
  children,
}: {
  leftover: Extract<Leftover, { kind: 'row' }>;
  plan: SessionPlan;
  error: string | null;
  children: ReactNode;
}) {
  const wallNowMs = useCardWallNowMs(leftover, plan);
  return (
    <Card
      eyebrow="Unfinished row"
      body={describeLeftoverRow(leftover, plan, wallNowMs)}
      error={error}
    >
      {children}
    </Card>
  );
}

function Card({
  eyebrow,
  body,
  error = null,
  children,
}: {
  eyebrow: string;
  body: string;
  error?: string | null;
  children?: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text variant="eyebrow" color="textPush">
        {eyebrow}
      </Text>
      <Text variant="body">{body}</Text>
      {error === null ? null : (
        <Text variant="caption" color="textPush">
          {error}
        </Text>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    gap: space.sm,
    margin: space.lg,
    padding: space.md,
    backgroundColor: colors.card,
  },
});

/**
 * The wall clock for the card, read again exactly when its words next change, and when the app comes
 * back to the front. Nothing runs while the words can't change (a paused row) or the screen is
 * covered, such as by the row it picked up.
 */
function useCardWallNowMs(leftover: Extract<Leftover, { kind: 'row' }>, plan: SessionPlan): number {
  const [wallNowMs, setWallNowMs] = useState(() => Date.now());
  const nextChangeWallMs = nextLeftoverRowChangeWallMs(leftover, plan, wallNowMs);
  useFocusEffect(
    useCallback(() => {
      if (nextChangeWallMs === null) return undefined;
      const refresh = () => setWallNowMs(Date.now());
      // Overdue after the screen was covered or the app was away: fires at once.
      const timeout = setTimeout(refresh, Math.max(0, nextChangeWallMs - Date.now()));
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => {
        clearTimeout(timeout);
        subscription.remove();
      };
    }, [nextChangeWallMs]),
  );
  return wallNowMs;
}
