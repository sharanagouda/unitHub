import { darkColors, lightColors, type ColorTokens } from './tokens/colors';
import { sizes } from './tokens/sizes';
import { spacing } from './tokens/spacing';
import { fontSize, fontWeight } from './tokens/typography';

export type ThemeMode = 'light' | 'dark';
/** What's persisted: an explicit choice, or "follow the system". */
export type ThemeOverride = ThemeMode | 'system';

export interface Theme {
  mode: ThemeMode;
  colors: ColorTokens;
  spacing: typeof spacing;
  sizes: typeof sizes;
  fontSize: typeof fontSize;
  fontWeight: typeof fontWeight;
  /** Unset until a custom font (e.g. Inter) is actually bundled and linked —
   *  ThemedText falls back to the platform system font when this is
   *  undefined. Exists now so that future change only touches ThemedText. */
  fontFamily?: string;
}

/** Pure — the resolution of override+system scheme into a mode happens in
 *  ThemeProvider; this just builds the token set for a known mode. */
export function resolveTheme(mode: ThemeMode): Theme {
  return {
    mode,
    colors: mode === 'dark' ? darkColors : lightColors,
    spacing,
    sizes,
    fontSize,
    fontWeight,
  };
}
