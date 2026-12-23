import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { Icon } from './Icon';
import { ThemedText } from './ThemedText';
import { useT } from '@i18n';

interface Props {
  title: string;
  onBack: () => void;
  /** e.g. while a save is in flight. */
  disabled?: boolean;
}

/**
 * A top bar with a back arrow, for the screens RootNavigator renders with no
 * native-stack header above them (the sign-in / recovery flows) — so going
 * back looks the same as everywhere else in the app instead of a "Back"
 * button at the bottom of the form.
 */
export function NavBar({ title, onBack, disabled = false }: Props) {
  const theme = useTheme();
  const t = useT();
  return (
    <View style={[styles.bar, { marginBottom: theme.spacing.md }]}>
      <Pressable
        onPress={onBack}
        disabled={disabled}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t('nav.back')}
        style={({ pressed }) => [styles.back, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
      >
        <Icon name="back" size={24} color={theme.colors.text} />
      </Pressable>
      <ThemedText variant="subtitle" numberOfLines={1} style={styles.title}>
        {title}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  back: { marginRight: 12, paddingVertical: 8, paddingRight: 4 },
  title: { flex: 1 },
});
