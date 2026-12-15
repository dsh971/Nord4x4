import { createContext, useContext } from 'react';
import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';

import { colors, type TextColorRole } from '../tokens';
import { typography, type TypographyVariant } from '../typography';

export type TextProps = NativeTextProps & {
  variant?: TypographyVariant;
  color?: TextColorRole;
};

/**
 * The largest text size, as a multiple of the default, for every `Text` inside it that sets none of its
 * own: a fixed-size panel provides it so its text can't outgrow it. Null leaves text free to scale.
 */
export const MaxFontScale = createContext<number | null>(null);

/** Text in one of the app's type styles and text colours; defaults to body in charcoal ink. */
export function Text({
  variant = 'body',
  color = 'textPrimary',
  style,
  maxFontSizeMultiplier,
  ...props
}: TextProps) {
  const maxFontScale = useContext(MaxFontScale);
  return (
    <NativeText
      style={[typography[variant], { color: colors[color] }, style]}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? maxFontScale ?? undefined}
      {...props}
    />
  );
}
