import { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Holds Reduce Motion on (or off) for everything inside it, whatever iOS says: the dev screenshots'
 * capture mode sets it so the scene and glow hold still (G7c), since the simulator has no supported
 * command for the setting.
 */
export const ReducedMotionOverride = createContext<boolean | null>(null);

/**
 * Whether iOS Reduce Motion is on, kept current as the setting changes; null until it is known, so
 * an animation can wait rather than start and then stop (R25). A `ReducedMotionOverride` above wins.
 */
export function useReducedMotion(): boolean | null {
  const override = useContext(ReducedMotionOverride);
  const [isReduced, setIsReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let hasChangeArrived = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (isEnabled) => {
      hasChangeArrived = true;
      setIsReduced(isEnabled);
    });
    AccessibilityInfo.isReduceMotionEnabled()
      .then((isEnabled) => {
        // A change event that beat the first read is newer, so it wins.
        if (!hasChangeArrived) {
          setIsReduced(isEnabled);
        }
      })
      .catch((error: unknown) => {
        console.error('Reading Reduce Motion failed; animating anyway', error);
        setIsReduced(false);
      });
    return () => subscription.remove();
  }, []);
  return override ?? isReduced;
}
