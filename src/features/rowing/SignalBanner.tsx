import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { MaxFontScale, Text } from '../../design/components/Text';
import { colors, radius, space } from '../../design/tokens';
import type { Banner } from './banners';

// At the largest text size the banner shares its height with the labels, and in portrait with the band:
// at its default 56 pt "Pickup coming" and "Hold this effort" take two lines that just fit. The next
// step, 1.118×, cuts one to a single line in each orientation ("Pickup co" in portrait, "Hold this
// effo" in landscape), so the banner doesn't grow with the text size.
export const BANNER_MAX_FONT_SCALE = 1;

/**
 * A signal's banner, readable at 1 m (R40, board 3.3). VoiceOver speaks it as it appears: iOS has no
 * live regions, so the banner announces itself.
 */
export function SignalBanner({ banner }: { banner: Banner }) {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(banner.text);
  }, [banner.text]);

  return (
    <View accessible accessibilityRole="alert" accessibilityLabel={banner.text} style={styles.card}>
      <View style={styles.accent} />
      <MaxFontScale.Provider value={BANNER_MAX_FONT_SCALE}>
        <Text variant="headlineStrong" style={styles.text}>
          {banner.text}
        </Text>
      </MaxFontScale.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  accent: { alignSelf: 'stretch', width: 6, backgroundColor: colors.push },
  text: {
    flexShrink: 1,
    fontSize: 56,
    lineHeight: 64,
    paddingVertical: space.lg,
    paddingHorizontal: space.xl,
  },
});
