/**
 * Every sound in assets/audio, bundled by Metro (see docs/design/sound-spec.md). The files are built
 * by docs/design/tools/build_sounds.py; a missing one fails the bundle and the Jest run.
 */
export const SOUND_FILES = {
  'war-horn': require('../../../assets/audio/war-horn.wav') as number,
  'end-gong': require('../../../assets/audio/end-gong.wav') as number,
  'push-start-strike': require('../../../assets/audio/push-start-strike.wav') as number,
  'hold-signal': require('../../../assets/audio/hold-signal.wav') as number,
  'drum-catch': require('../../../assets/audio/drum-catch.wav') as number,
  'drum-tap': require('../../../assets/audio/drum-tap.wav') as number,
  'ease-off-bell': require('../../../assets/audio/ease-off-bell.wav') as number,
  'sea-calm': require('../../../assets/audio/sea-calm.m4a') as number,
  'crew-murmur': require('../../../assets/audio/crew-murmur.m4a') as number,
};

/** The name of one sound file in assets/audio; `SOUND_FILES` is the one list of them. */
export type SoundName = keyof typeof SOUND_FILES;

/** Builds a record with one value per sound; written out so the compiler checks that none is missing. */
export function soundRecord<T>(valueFor: (name: SoundName) => T): Record<SoundName, T> {
  return {
    'war-horn': valueFor('war-horn'),
    'end-gong': valueFor('end-gong'),
    'push-start-strike': valueFor('push-start-strike'),
    'hold-signal': valueFor('hold-signal'),
    'drum-catch': valueFor('drum-catch'),
    'drum-tap': valueFor('drum-tap'),
    'ease-off-bell': valueFor('ease-off-bell'),
    'sea-calm': valueFor('sea-calm'),
    'crew-murmur': valueFor('crew-murmur'),
  };
}

/**
 * Builds a record from one promise per sound, once every promise has settled: on a failure the
 * first one is thrown, and nothing is still running when the caller cleans up after it.
 */
export async function settledSoundRecord<T>(
  valueFor: (name: SoundName) => Promise<T>,
): Promise<Record<SoundName, T>> {
  const pending = soundRecord(valueFor);
  await Promise.allSettled(Object.values(pending));
  return {
    'war-horn': await pending['war-horn'],
    'end-gong': await pending['end-gong'],
    'push-start-strike': await pending['push-start-strike'],
    'hold-signal': await pending['hold-signal'],
    'drum-catch': await pending['drum-catch'],
    'drum-tap': await pending['drum-tap'],
    'ease-off-bell': await pending['ease-off-bell'],
    'sea-calm': await pending['sea-calm'],
    'crew-murmur': await pending['crew-murmur'],
  };
}

/**
 * How far into a file its attack starts. The drum cuts keep 10 ms before each hit so it doesn't
 * click (build_sounds.py, cut_hit), so the engine starts them that much early to land on the beat.
 */
export const SOUND_ONSET_MS: Partial<Record<SoundName, number>> = {
  'drum-catch': 10,
  'drum-tap': 10,
};

/**
 * Each sound's starting playback gain. Signals start near-equal in loudness as heard (sound spec:
 * horn and strike about −7 LUFS, gong −11, drum −10, wood −17, bell −18), so the bell, the R36 safety cue,
 * isn't lost under the drum. Tuned by ear on the phone.
 */
export const PLAYBACK_GAIN: Record<SoundName, number> = {
  'war-horn': 0.4,
  // −10.8 LUFS at 0.6 plays at about −15 LUFS, as loud as the falling horn it replaced (G6d).
  'end-gong': 0.6,
  'push-start-strike': 0.4,
  'hold-signal': 1,
  // −12.5 LUFS at 0.6 plays as loud as the old taiko did (−10.1 at 0.45): about −17 LUFS as heard.
  'drum-catch': 0.6,
  'drum-tap': 0.6,
  'ease-off-bell': 1,
  'sea-calm': 1,
  'crew-murmur': 1,
};
