import { warningStartsAtMs } from '../../domain/session/sessionMachine';
import { segmentTimings, workPositionAt, type SessionPlan } from '../../domain/session/sessionPlan';
import type { WarningNotification } from '../../services/notifications/warningNotifications';
import { WARNING_BANNERS } from './banners';
import { sessionLeftLabel } from './gaugeModel';

// A notification due sooner than this would arrive after the warning has passed.
const MIN_LEAD_MS = 1_000;

/** Every push and pickup warning of `plan` still to come at `sessionMs`, in order, for a rower who has left the app (R43). */
export function workWarningsFrom(plan: SessionPlan, sessionMs: number): WarningNotification[] {
  const warnings: WarningNotification[] = [];
  for (const [index, { startMs }] of segmentTimings(plan).entries()) {
    // Numbered as the gauge numbers them, so "Push 2" here is "Push 2 of 3" there.
    const work = workPositionAt(plan, index);
    if (work === null) {
      continue;
    }
    const number = work.index + 1;
    const warnAtMs = warningStartsAtMs(startMs);
    const leadMs = warnAtMs - sessionMs;
    if (leadMs < MIN_LEAD_MS) {
      continue;
    }
    const leadSeconds = (startMs - warnAtMs) / 1000;
    warnings.push({
      id: `${work.kind}-${number}`,
      secondsFromNow: leadMs / 1000,
      title: WARNING_BANNERS[work.kind].text,
      sound: 'warHorn',
      body:
        work.kind === 'push'
          ? `Push ${number} starts in ${leadSeconds} s`
          : `Pickup starts in ${leadSeconds} s`,
    });
  }
  return warnings;
}

// Soon enough to read as an answer to leaving; the session time it shows is from the moment of leaving.
const STILL_ROWING_DELAY_SECONDS = 1;

/**
 * The silent notice, sent as the rower leaves, that the row goes on without them, with the session
 * time left when they left; a row with no end (Row freely) gives no time.
 */
export function stillRowingNotice(sessionLeftMs: number | null): WarningNotification {
  return {
    id: 'still-rowing',
    secondsFromNow: STILL_ROWING_DELAY_SECONDS,
    title: 'Row still going',
    body:
      sessionLeftMs === null
        ? 'Open for sound'
        : `${sessionLeftLabel(sessionLeftMs)} · Open for sound`,
    sound: 'none',
  };
}
