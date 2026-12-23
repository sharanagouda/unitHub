import { Alert, Pressable, StyleSheet } from 'react-native';
import { canRestartApp, restartApp } from '@lib/appRestart';
import { LANGUAGES, syncLayoutDirection, translate, useChooseLanguage, useLanguage, type LanguageCode } from '@i18n';
import { useTheme } from '../ThemeProvider';
import { ChipRows } from './ChipRows';
import { ThemedText } from './ThemedText';

/** Each language in its own script, so anyone can find theirs. Scrolls sideways in 2 rows. */
export function LanguagePicker() {
  const theme = useTheme();
  const [code] = useLanguage();
  const setCode = useChooseLanguage();
  function choose(next: LanguageCode) {
    setCode(next);
    // Urdu and Arabic mirror the layout, which only takes effect after a restart
    // (Cancel: it switches the next time UnitHub starts).
    if (!syncLayoutDirection(next)) return;
    if (canRestartApp()) {
      Alert.alert(translate(next, 'rtl.restartTitle'), translate(next, 'rtl.restartNowBody'), [
        { text: translate(next, 'common.cancel'), style: 'cancel' },
        { text: translate(next, 'rtl.restartNow'), onPress: restartApp },
      ]);
    } else {
      Alert.alert(translate(next, 'rtl.restartTitle'), translate(next, 'rtl.restartBody'));
    }
  }
  return (
    <ChipRows
      items={LANGUAGES}
      rows={2}
      renderItem={lang => {
        const active = lang.code === code;
        return (
          <Pressable
            key={lang.code}
            onPress={() => choose(lang.code)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            hitSlop={4}
            style={[
              styles.chip,
              { borderColor: active ? theme.colors.primary : theme.colors.border },
              active && { backgroundColor: theme.colors.primary },
            ]}
          >
            <ThemedText variant="body" style={{ color: active ? theme.colors.onPrimary : theme.colors.text }}>
              {lang.name}
            </ThemedText>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: 16, paddingVertical: 4, paddingHorizontal: 12 },
});
