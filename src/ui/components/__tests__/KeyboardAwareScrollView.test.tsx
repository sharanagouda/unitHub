import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Keyboard, Platform, ScrollView, TextInput, type KeyboardEvent } from 'react-native';
import { TestProviders } from '../../../features/testUtils/providers';
import { KeyboardAwareScrollView } from '../KeyboardAwareScrollView';
import { TextField } from '../TextField';

type Listener = (e: KeyboardEvent) => void;

function setup() {
  const listeners: Record<string, Listener> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, cb: Listener) => {
    listeners[event] = cb;
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(cb => {
    cb(0);
    return 0;
  });

  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <KeyboardAwareScrollView>
          <TextField label="Security deposit" value="" onChangeText={jest.fn()} />
        </KeyboardAwareScrollView>
      </TestProviders>,
    );
  });
  const scroll = r.root.findByType(ScrollView);
  const scrollTo = jest.fn();
  // The component scrolls through its ref to this ScrollView instance.
  jest.spyOn(scroll.instance as { scrollTo: (o: unknown) => void }, 'scrollTo').mockImplementation(scrollTo);
  return { r, listeners, scroll, scrollTo };
}

/** A fake focused input whose bottom edge sits at y + h in window coordinates. */
function fakeInput(y: number, h: number) {
  return { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, y, 300, h) };
}

const keyboard = (screenY: number, height: number) => ({ endCoordinates: { screenY, height, screenX: 0, width: 400 } }) as KeyboardEvent;

describe('KeyboardAwareScrollView', () => {
  afterEach(() => jest.restoreAllMocks());

  it('scrolls a field hidden under the opening keyboard just above it', () => {
    const { listeners, scrollTo } = setup();
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(fakeInput(600, 40) as never);
    act(() => listeners.keyboardDidShow!(keyboard(500, 300)));
    // bottom 640 + 24 margin − keyboard top 500 = 164
    expect(scrollTo).toHaveBeenCalledWith({ y: 164, animated: true });
  });

  it('does not scroll when the focused field is already above the keyboard', () => {
    const { listeners, scrollTo } = setup();
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(fakeInput(100, 40) as never);
    act(() => listeners.keyboardDidShow!(keyboard(500, 300)));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('on Android, pads the content by the keyboard height while it is open, and removes it after', () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    try {
      const { listeners, scroll } = setup();
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(null as never);
      act(() => listeners.keyboardDidShow!(keyboard(500, 300)));
      expect(JSON.stringify(scroll.props.contentContainerStyle)).toContain('"paddingBottom":300');
      act(() => (listeners.keyboardDidHide as unknown as () => void)());
      expect(JSON.stringify(scroll.props.contentContainerStyle)).not.toContain('"paddingBottom":300');
    } finally {
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
    }
  });

  it('a field focused while the keyboard is already open scrolls itself into view', () => {
    const { r, listeners, scrollTo } = setup();
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(null as never);
    act(() => listeners.keyboardDidShow!(keyboard(500, 300)));
    const input = r.root.findByType(TextInput);
    // The TextField hands its own ref to reveal(); stub its measurement.
    Object.assign(input.instance ?? {}, fakeInput(700, 40));
    act(() => input.props.onFocus?.({} as never));
    expect(scrollTo).toHaveBeenCalledWith({ y: 264, animated: true });
  });
});
