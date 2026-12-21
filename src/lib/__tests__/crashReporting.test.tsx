import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { getCrashlytics, recordError, setUserId } from '@react-native-firebase/crashlytics';
import { reportError, setCrashUser } from '@lib/crashReporting';
import { ErrorBoundary } from '@ui/components/ErrorBoundary';
import { ThemedText } from '@ui/components/ThemedText';
import { TestProviders } from '../../features/testUtils/providers';

declare const global: { __DEV__: boolean };

describe('crashReporting', () => {
  afterEach(() => {
    global.__DEV__ = true;
  });

  it('only logs locally in dev builds', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    reportError(new Error('boom'), 'ctx');
    expect(recordError).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('records a non-fatal in release builds, and never throws itself', () => {
    global.__DEV__ = false;
    reportError('plain string', 'excel export');
    expect(recordError).toHaveBeenCalledWith(expect.anything(), expect.any(Error), 'excel export');
    jest.mocked(getCrashlytics).mockImplementationOnce(() => {
      throw new Error('native module missing');
    });
    expect(() => reportError(new Error('x'), 'ctx')).not.toThrow();
  });

  it('tags reports with the uid only (release)', () => {
    global.__DEV__ = false;
    setCrashUser('uid123');
    expect(setUserId).toHaveBeenCalledWith(expect.anything(), 'uid123');
  });
});

describe('ErrorBoundary', () => {
  function Boom(): never {
    throw new Error('render failed');
  }

  it('shows a recovery screen instead of a blank one, and reports the error', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    let r!: ReactTestRenderer;
    act(() => {
      r = create(
        <TestProviders>
          <ErrorBoundary>
            <Boom />
          </ErrorBoundary>
        </TestProviders>,
      );
    });
    const text = r.root.findAllByType(ThemedText).map(t => t.props.children).join(' ');
    expect(text).toContain('Something went wrong');
    expect(warn).toHaveBeenCalledWith('[render]', expect.any(Error)); // dev: reportError logs locally
    err.mockRestore();
    warn.mockRestore();
  });
});
