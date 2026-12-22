import { forwardRef, useContext, type ComponentRef } from 'react';
import { ScrollView, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { ScreenPaddingContext } from './Screen';

/**
 * Styles that let a vertical scroll view run edge to edge inside a Screen:
 * the view itself extends over the Screen's top/bottom padding (negative
 * margins), and its content gets that padding back — so the first and last
 * items rest where they did, but scrolled content reaches the header or
 * bottom bar instead of disappearing a margin's width before it.
 *
 * `bleedTop: false` for a scroll view that sits below other content (filter
 * chips, a caption) rather than directly under the header.
 */
export function useScreenBleed(bleedTop = true): { style: StyleProp<ViewStyle>; contentStyle: ViewStyle } {
  const { top, bottom } = useContext(ScreenPaddingContext);
  const t = bleedTop ? top : 0;
  return {
    style: { marginTop: -t, marginBottom: -bottom },
    contentStyle: { paddingTop: t, paddingBottom: bottom },
  };
}

/** A vertical ScrollView for use directly inside a Screen — see useScreenBleed. */
export const ScreenScrollView = forwardRef<ComponentRef<typeof ScrollView>, ScrollViewProps & { bleedTop?: boolean }>(
  function ScreenScrollView({ bleedTop = true, style, contentContainerStyle, ...rest }, ref) {
    const bleed = useScreenBleed(bleedTop);
    return <ScrollView ref={ref} {...rest} style={[bleed.style, style]} contentContainerStyle={[bleed.contentStyle, contentContainerStyle]} />;
  },
);
