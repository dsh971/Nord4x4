import { useWindowDimensions } from 'react-native';

/**
 * The rower's text size as a multiple of the default (1 at Large), kept current as it changes, for
 * layouts that must rearrange before text outgrows them.
 */
export function useFontScale(): number {
  return useWindowDimensions().fontScale;
}
