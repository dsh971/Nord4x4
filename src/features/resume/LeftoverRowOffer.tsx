import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '../../design/components/Button';
import { Text } from '../../design/components/Text';
import { colors, space } from '../../design/tokens';
import { describeError } from '../../domain/errors/describeError';
import type { RowingPath } from '../../domain/profile/profile';
import { plannedLengthMs, type SessionPlan } from '../../domain/session/sessionPlan';
import type { Database } from '../../services/db/database';
import { getDatabase, useDatabaseMigrations } from '../../services/db/client';
import { clearCheckpoint } from '../../services/db/repositories/checkpointRepository';
import { formatClock } from '../rowing/gaugeModel';
import { readLeftover, saveLeftoverAsPartlyRowed, type Leftover } from './leftoverRow';

/**
 * At launch (U8): opens the app's data, then offers the row a killed app left, to pick up or save as
 * Partly rowed. A checkpoint that can't be read is shown with a way to discard it, and data that
 * can't be opened says so; neither is passed over in silence. Read again each time the screen shows.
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
    return (
      <Card eyebrow="The app's data couldn't be opened" body={migrations.error.message}>
        {null}
      </Card>
    );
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
  const { saved } = leftover;
  const rowed = `${formatClock(Math.max(0, saved.checkpoint.sessionMs), 'down')} rowed, as of its last save.`;
  const saveAsPartlyRowed = (
    <Button
      label="Save as Partly rowed"
      variant="secondary"
      onPress={act('Saving it', (db) =>
        saveLeftoverAsPartlyRowed(db, saved, { path, plannedMs: plannedLengthMs(plan) }),
      )}
    />
  );
  if (leftover.kind === 'misfit') {
    return (
      <Card
        eyebrow="An unfinished row can't be picked up"
        body={`${rowed} ${leftover.message}.`}
        error={actionError}
      >
        {saveAsPartlyRowed}
        <Button
          label="Discard it"
          variant="secondary"
          onPress={act('Discarding it', clearCheckpoint)}
        />
      </Card>
    );
  }
  return (
    <Card eyebrow="Unfinished row" body={rowed} error={actionError}>
      <Button label="Pick up the row" onPress={pickUp} isDisabled={isPickingUp} />
      {saveAsPartlyRowed}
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
  children: React.ReactNode;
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
