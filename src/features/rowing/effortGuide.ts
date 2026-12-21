import type { EffortLevel, SegmentType } from '../../domain/session/sessionPlan';

/** Perceived-effort coaching for when bpm can't be used (R30): a 1–10 effort and a talk test. */
export type EffortGuide = {
  readonly effort: string;
  /** How much breath the rower has for talking, e.g. "Single words only". */
  readonly speech: string;
  readonly talkTest: string;
};

const PUSH: EffortGuide = {
  effort: '7–8',
  speech: 'Single words only',
  talkTest: "Talk test: you can't finish a sentence.",
};
const INTERMEDIATE: EffortGuide = {
  effort: '5–6',
  speech: 'Short sentences',
  talkTest: 'Talk test: you can talk, but not sing.',
};
// Draft copy: the boards only show the push and intermediate guides. The coach reviews them all (R17).
const CASUAL_HARD: EffortGuide = {
  effort: '7',
  speech: 'A few words',
  talkTest: 'Talk test: a few words at a time.',
};
const EASY: EffortGuide = {
  effort: '3–4',
  speech: 'Full sentences',
  talkTest: 'Talk test: you could chat the whole way.',
};

/** The effort guide the gauge shows for each kind of segment. */
export const EFFORT_GUIDES: Record<SegmentType, EffortGuide> = {
  push: PUSH,
  pickup: PUSH,
  // The steady zone is the easy band, 60–70% of max HR (coach packet, section 3).
  steady: EASY,
  warmUp: EASY,
  rest: EASY,
  easy: EASY,
  coolDown: EASY,
  benchmark: EASY,
  open: EASY,
};

/** The guide for a casual row's block, by the level its effort is coached at (R57). */
export const EFFORT_GUIDES_BY_LEVEL: Record<EffortLevel, EffortGuide> = {
  easy: EASY,
  intermediate: INTERMEDIATE,
  hard: CASUAL_HARD,
};
