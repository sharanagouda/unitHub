import { Component, type ReactNode } from 'react';
import { DevSettings, StyleSheet, View } from 'react-native';
import { reportError } from '@lib/crashReporting';
import { ThemedButton } from './ThemedButton';
import { ThemedText } from './ThemedText';
import { useT } from '@i18n';

interface State {
  failed: boolean;
}

/**
 * Last line of defence at the app root: a render error anywhere below
 * shows a friendly screen (and is reported to Crashlytics) instead of a
 * blank white one. "Try again" re-renders from scratch; Firestore's cache
 * means the data comes straight back.
 */
/** The fallback's words, in the chosen language (a class can't call hooks). */
function ErrorText({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <>
      <ThemedText variant="title" style={styles.text}>
        {t('error.title')}
      </ThemedText>
      <ThemedText variant="muted" style={styles.muted}>
        {t('error.body')}
      </ThemedText>
      <ThemedButton title={t('error.retry')} onPress={onRetry} />
    </>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error) {
    reportError(error, 'render');
  }

  private retry = () => {
    if (__DEV__) DevSettings.reload();
    else this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    // Sits inside ThemeProvider (the themed text/button need it), but the
    // container's own colours are fixed in case theming is what broke.
    return (
      <View style={styles.container} accessibilityRole="alert">
        <ErrorText onRetry={this.retry} />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 32, backgroundColor: '#F7FAF9' },
  text: { textAlign: 'center' },
  muted: { textAlign: 'center', marginTop: 8, marginBottom: 24 },
});
