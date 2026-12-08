import { StyleSheet, View } from 'react-native';
import { useTheme } from '@ui/ThemeProvider';
import { Screen } from '@ui/components/Screen';
import { ThemedText } from '@ui/components/ThemedText';

/** Sign out / switch role now live on the always-reachable More tab, so a
 *  screen stuck loading or erroring no longer needs its own footer to keep
 *  those actions reachable (see MoreScreen). */
export function CenteredMessage({ text }: { text: string }) {
  const theme = useTheme();
  const textStyle = { textAlign: 'center' as const, color: theme.colors.textMuted };
  return (
    <Screen topInset>
      <View style={styles.center}>
        <ThemedText variant="body" style={textStyle}>
          {text}
        </ThemedText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
