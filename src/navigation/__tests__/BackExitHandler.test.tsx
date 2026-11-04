import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, BackHandler, Platform } from 'react-native';
import { TestProviders } from '../../features/testUtils/providers';
import { BackExitHandler } from '../BackExitHandler';
import { navigationRef } from '../RootNavigator';

jest.mock('../RootNavigator', () => ({
  navigationRef: { isReady: jest.fn(), getRootState: jest.fn() },
}));

type RootState = { index: number; routes: { name: string; state?: { index?: number } }[] };
type BackHandlerFn = (event: { type: string; timeStamp: number }) => boolean | null | undefined;

let capturedHandler: BackHandlerFn | undefined;

function render(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <BackExitHandler />
      </TestProviders>,
    );
  });
  return renderer;
}

function pressBack(): boolean {
  if (!capturedHandler) throw new Error('hardwareBackPress listener was never registered');
  return !!capturedHandler({ type: 'test', timeStamp: Date.now() });
}

describe('BackExitHandler', () => {
  const originalOS = Platform.OS;
  let addEventListenerSpy: jest.SpyInstance;

  beforeEach(() => {
    Platform.OS = 'android';
    capturedHandler = undefined;
    addEventListenerSpy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      capturedHandler = handler as BackHandlerFn;
      return { remove: jest.fn() };
    });
    jest.mocked(navigationRef.isReady).mockReturnValue(true);
  });

  afterEach(() => {
    Platform.OS = originalOS;
    addEventListenerSpy.mockRestore();
  });

  it('registers nothing at all on iOS — there is no hardware back button to intercept', () => {
    Platform.OS = 'ios';
    addEventListenerSpy.mockClear();
    render();
    expect(addEventListenerSpy).not.toHaveBeenCalled();
  });

  it('lets React Navigation handle it (returns false) when not on the Home tab', () => {
    const state: RootState = { index: 1, routes: [{ name: 'Home' }, { name: 'Rent' }] };
    jest.mocked(navigationRef.getRootState).mockReturnValue(state as never);
    render();
    expect(pressBack()).toBe(false);
  });

  it('lets React Navigation handle it when on Home but with a screen pushed in its own stack', () => {
    const state: RootState = { index: 0, routes: [{ name: 'Home', state: { index: 1 } }] };
    jest.mocked(navigationRef.getRootState).mockReturnValue(state as never);
    render();
    expect(pressBack()).toBe(false);
  });

  it('shows a confirm-exit Alert and consumes the event (returns true) at the Home tab\'s own root', () => {
    const state: RootState = { index: 0, routes: [{ name: 'Home', state: { index: 0 } }] };
    jest.mocked(navigationRef.getRootState).mockReturnValue(state as never);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render();

    expect(pressBack()).toBe(true);
    expect(alertSpy).toHaveBeenCalledWith(
      'Exit app?',
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: 'Cancel' }), expect.objectContaining({ text: 'Exit' })]),
    );
  });

  it('exits the app when "Exit" is pressed on the confirm Alert', () => {
    const state: RootState = { index: 0, routes: [{ name: 'Home', state: { index: 0 } }] };
    jest.mocked(navigationRef.getRootState).mockReturnValue(state as never);
    const exitSpy = jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => {});
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      buttons?.find(b => b.text === 'Exit')?.onPress?.();
    });
    render();

    pressBack();
    expect(exitSpy).toHaveBeenCalled();
  });

  it('treats an unmounted tab stack (no inner state yet) as being at its own root', () => {
    const state: RootState = { index: 0, routes: [{ name: 'Home' }] }; // no `state` at all
    jest.mocked(navigationRef.getRootState).mockReturnValue(state as never);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render();

    expect(pressBack()).toBe(true);
    expect(alertSpy).toHaveBeenCalled();
  });

  it('returns false (does nothing) when navigation is not ready yet', () => {
    jest.mocked(navigationRef.isReady).mockReturnValue(false);
    render();
    expect(pressBack()).toBe(false);
  });
});
