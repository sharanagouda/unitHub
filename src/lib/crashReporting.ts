import { getCrashlytics, log, recordError, setCrashlyticsCollectionEnabled, setUserId } from '@react-native-firebase/crashlytics';

/**
 * Firebase Crashlytics (free on the Spark plan). Release builds only —
 * firebase.json's `crashlytics_debug_enabled: false` already keeps debug
 * builds from sending, and the `__DEV__` checks here keep dev logs local.
 *
 * Native crashes and uncaught JS errors are captured automatically. Use
 * `reportError` for errors the app *handles* (shows a message, skips a
 * record) but that still point at a bug worth knowing about.
 *
 * Privacy: reports carry the Firebase uid (a random id) so one user's
 * crashes can be grouped — never a name, email, phone or PAN. Messages
 * passed to `reportError`/`breadcrumb` must not contain personal data.
 */

export function initCrashReporting(): void {
  if (__DEV__) return;
  setCrashlyticsCollectionEnabled(getCrashlytics(), true).catch(() => {});
}

/** A handled-but-unexpected error, as a non-fatal report. */
export function reportError(error: unknown, context: string): void {
  const err = error instanceof Error ? error : new Error(String(error));
  if (__DEV__) {
    console.warn(`[${context}]`, err);
    return;
  }
  try {
    const crashlytics = getCrashlytics();
    log(crashlytics, context);
    recordError(crashlytics, err, context);
  } catch {
    // Reporting must never be the thing that breaks the app.
  }
}

/** A short trail of what the user did before a crash (no personal data). */
export function breadcrumb(message: string): void {
  if (__DEV__) return;
  try {
    log(getCrashlytics(), message);
  } catch {
    // ignore
  }
}

/** Groups reports by account. The uid is a random Firebase id. */
export function setCrashUser(uid: string | null): void {
  if (__DEV__) return;
  setUserId(getCrashlytics(), uid ?? '').catch(() => {});
}
