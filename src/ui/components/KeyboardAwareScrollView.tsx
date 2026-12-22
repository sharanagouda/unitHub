import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useScreenBleed } from './ScreenScrollView';

/** Gap kept between the focused field's bottom edge and the keyboard's top. */
const MARGIN_ABOVE_KEYBOARD = 24;

type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };

/** Lets a field inside the scroll view ask to be scrolled above the keyboard on focus. */
const KeyboardAwareContext = createContext<{ reveal: (node: Measurable | null) => void } | null>(null);

/** TextField calls this on focus; a no-op outside a KeyboardAwareScrollView. */
export function useRevealOnFocus(): (node: Measurable | null) => void {
  const ctx = useContext(KeyboardAwareContext);
  return ctx?.reveal ?? noop;
}
function noop() {}

/**
 * A ScrollView for forms that keeps the focused field visible above the
 * keyboard — on every form screen, not just ones that happen to be short.
 *
 * Why this is needed: the app is edge-to-edge on Android
 * (gradle.properties `edgeToEdgeEnabled`), where the OS no longer resizes
 * the window for the keyboard (`adjustResize` has no effect), so a field
 * near the bottom — e.g. "Security deposit" on Add tenant — sat under the
 * keyboard. React Native's own scroll-to-keyboard helper assumes the scroll
 * view starts at the top of the screen, which is off by the header height.
 *
 * What it does:
 *  - Android: while the keyboard is up, pads the content's bottom by the
 *    keyboard height, so even the last field can scroll above it. (iOS
 *    already shrinks the screen via Screen's KeyboardAvoidingView.)
 *  - Both: when the keyboard opens, and whenever a field is focused while
 *    it's open, measures that field in window coordinates against the
 *    keyboard's real top edge and scrolls just enough to clear it.
 */
export function KeyboardAwareScrollView({
  children,
  contentContainerStyle,
  onScroll,
  style,
  bleedTop = true,
  ...rest
}: ScrollViewProps & { children: ReactNode; bleedTop?: boolean }) {
  const bleed = useScreenBleed(bleedTop);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsetY = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const reveal = useCallback((node: Measurable | null) => {
    const top = keyboardTop.current;
    if (!node || top === null) return;
    node.measureInWindow((_x, y, _w, h) => {
      const overlap = y + h + MARGIN_ABOVE_KEYBOARD - top;
      if (overlap > 0) scrollRef.current?.scrollTo({ y: offsetY.current + overlap, animated: true });
    });
  }, []);

  useEffect(() => {
    const onShow = (e: KeyboardEvent) => {
      keyboardTop.current = e.endCoordinates.screenY;
      setKeyboardHeight(e.endCoordinates.height);
      // After the bottom padding has laid out, so there's room to scroll into.
      requestAnimationFrame(() => reveal(TextInput.State.currentlyFocusedInput() as unknown as Measurable | null));
    };
    const onHide = () => {
      keyboardTop.current = null;
      setKeyboardHeight(0);
    };
    const subs = [Keyboard.addListener('keyboardDidShow', onShow), Keyboard.addListener('keyboardDidHide', onHide)];
    return () => subs.forEach(s => s.remove());
  }, [reveal]);

  const ctx = useMemo(() => ({ reveal }), [reveal]);
  const padStyle: StyleProp<ViewStyle> =
    Platform.OS === 'android' && keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null;
  // Edge to edge inside a Screen — see useScreenBleed.

  return (
    <KeyboardAwareContext.Provider value={ctx}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        {...rest}
        style={[bleed.style, style]}
        contentContainerStyle={[bleed.contentStyle, contentContainerStyle, padStyle]}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          offsetY.current = e.nativeEvent.contentOffset.y;
          onScroll?.(e);
        }}
      >
        {children}
      </ScrollView>
    </KeyboardAwareContext.Provider>
  );
}
