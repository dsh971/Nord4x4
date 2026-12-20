import { timedSegment } from '../session/sessionBuilders';
import type { TimedSegment } from '../session/sessionPlan';
import { SECOND } from '../time';
import type { EasyRowContent, EasyRowFormat } from './voyage';

/** An easy row's segments in one format, all in the steady zone, adding up to `lengthMs` (R13). */
export function easyRowSegments(
  format: EasyRowFormat,
  lengthMs: number,
  content: EasyRowContent,
): readonly TimedSegment[] {
  const steady = (durationMs: number) => timedSegment('steady', durationMs, content.zone);
  if (format === 'steady') return [steady(lengthMs)];
  if (format === 'rateLadder') return ladder(lengthMs, content);

  const drillsMs = content.techniqueDrills.reduce((sum, drill) => sum + drill.durationMs, 0);
  const fullStrokesMs = lengthMs - content.techniqueWarmUpMs - drillsMs;
  if (fullStrokesMs <= 0) {
    // validateProgram rules this out for every easy-row length; this guards other callers.
    throw new Error(`A technique row of ${lengthMs} ms is too short for its warm-up and drills`);
  }
  return [
    steady(content.techniqueWarmUpMs),
    ...content.techniqueDrills.map((drill) => ({ ...steady(drill.durationMs), drill: drill.name })),
    { ...steady(fullStrokesMs), drill: content.techniqueFinish },
  ];
}

function ladder(lengthMs: number, content: EasyRowContent): readonly TimedSegment[] {
  const steps = content.ladder;
  const totalShare = steps.reduce((sum, step) => sum + step.share, 0);
  let usedMs = 0;
  return steps.map((step, index) => {
    // Whole seconds per step; the last step takes what's left, so the row ends on time.
    const durationMs =
      index === steps.length - 1
        ? lengthMs - usedMs
        : Math.round((lengthMs * step.share) / totalShare / SECOND) * SECOND;
    usedMs += durationMs;
    return {
      ...timedSegment('steady', durationMs, content.zone),
      strokesPerMinute: step.strokesPerMinute,
      strokeRateRange: step.strokeRateRange,
    };
  });
}
