import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import { ReducedMotionOverride, useReducedMotion } from '../useReducedMotion';

describe('useReducedMotion', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('follows iOS when nothing overrides it', async () => {
    const { result } = await renderHook(() => useReducedMotion());
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('holds still under an override even when iOS says to animate, so screenshots stay still (G7c)', async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ReducedMotionOverride.Provider value>{children}</ReducedMotionOverride.Provider>
    );
    const { result } = await renderHook(() => useReducedMotion(), { wrapper });
    expect(result.current).toBe(true);
    await waitFor(() => expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalled());
    expect(result.current).toBe(true);
  });
});
