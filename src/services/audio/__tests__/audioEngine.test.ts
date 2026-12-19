import { AudioContext, AudioManager } from 'react-native-audio-api';

import { AudioEngine } from '../audioEngine';

// Jest resolves every bundled file to one stub, so each file is mocked as its own name instead.
jest.mock('../assets', () => {
  const actual = jest.requireActual('../assets');
  const names = Object.keys(actual.SOUND_FILES);
  return { ...actual, SOUND_FILES: Object.fromEntries(names.map((name) => [name, name])) };
});

const mockClose = jest.fn(() => Promise.resolve());
const decodeEveryFile = (name: string) => Promise.resolve({ duration: name.length });
const mockDecode = jest.fn(decodeEveryFile);

jest.mock('react-native-audio-api', () => {
  const node = () => ({ connect: jest.fn(), gain: { value: 1, setTargetAtTime: jest.fn() } });
  return {
    AudioContext: jest.fn(() => ({
      currentTime: 0,
      destination: {},
      createGain: node,
      createBufferSource: () => ({ ...node(), start: jest.fn(), stop: jest.fn() }),
      decodeAudioData: (name: string) => mockDecode(name),
      resume: () => Promise.resolve(),
      suspend: () => Promise.resolve(),
      close: () => mockClose(),
    })),
    AudioManager: {
      setSystemOptions: jest.fn(),
      setAudioSessionActivity: jest.fn(() => Promise.resolve(true)),
    },
  };
});

beforeEach(() => {
  mockDecode.mockImplementation(decodeEveryFile);
});

describe('AudioEngine.load', () => {
  it('names every decoded sound by its file', async () => {
    const engine = await AudioEngine.load();
    expect(engine.durations['war-horn']).toBe('war-horn'.length);
    expect(engine.durations['crew-murmur']).toBe('crew-murmur'.length);
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('closes its audio context and rethrows when a sound fails to decode', async () => {
    mockDecode.mockImplementation((name: string) =>
      name === 'sea-calm'
        ? Promise.reject(new Error('sea-calm is corrupt'))
        : Promise.resolve({ duration: 1 }),
    );
    await expect(AudioEngine.load()).rejects.toThrow('sea-calm is corrupt');
    expect(AudioContext).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('waits for the other decodes to finish before closing the context', async () => {
    let finishSea: (buffer: { duration: number }) => void = () => {};
    mockDecode.mockImplementation((name: string) =>
      name === 'war-horn'
        ? Promise.reject(new Error('war-horn is corrupt'))
        : name === 'sea-calm'
          ? new Promise((resolve) => {
              finishSea = resolve;
            })
          : Promise.resolve({ duration: 1 }),
    );
    const loading = AudioEngine.load();
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockClose).not.toHaveBeenCalled();
    finishSea({ duration: 1 });
    await expect(loading).rejects.toThrow('war-horn is corrupt');
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('names both failures when the context fails to close as well', async () => {
    mockDecode.mockImplementation(() => Promise.reject(new Error('sea-calm is corrupt')));
    mockClose.mockRejectedValueOnce(new Error('close failed'));
    await expect(AudioEngine.load()).rejects.toThrow(
      'sea-calm is corrupt; closing the audio context also failed: close failed',
    );
  });
});

describe('AudioEngine.stop', () => {
  it('gives the audio session back even when the context fails to close, and still rejects', async () => {
    const engine = await AudioEngine.load();
    await engine.start(0, []);
    mockClose.mockRejectedValueOnce(new Error('close failed'));
    await expect(engine.stop()).rejects.toThrow('close failed');
    expect(AudioManager.setAudioSessionActivity).toHaveBeenLastCalledWith(false);
  });

  it('names both failures when giving the session back fails too', async () => {
    const engine = await AudioEngine.load();
    mockClose.mockRejectedValueOnce(new Error('close failed'));
    jest
      .mocked(AudioManager.setAudioSessionActivity)
      .mockRejectedValueOnce(new Error('session busy'));
    await expect(engine.stop()).rejects.toThrow(
      'close failed; giving the audio session back also failed: session busy',
    );
  });
});
