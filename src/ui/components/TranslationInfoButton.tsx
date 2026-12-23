import { Alert, Linking, Pressable } from 'react-native';
import { LANGUAGES, useLanguage, useT } from '@i18n';
import { SUPPORT_EMAIL, translationFeedbackUrl } from '@lib/support';
import { useTheme } from '../ThemeProvider';
import { Icon } from './Icon';

/** ⓘ next to Language: says the text was translated automatically and lets the user email a correction. */
export function TranslationInfoButton() {
  const theme = useTheme();
  const t = useT();
  const [code] = useLanguage();
  const name = LANGUAGES.find(l => l.code === code)?.name ?? code;

  function suggest() {
    Linking.openURL(translationFeedbackUrl(name)).catch(() =>
      Alert.alert(t('translation.suggest'), t('translation.noEmail', { email: SUPPORT_EMAIL })),
    );
  }

  return (
    <Pressable
      onPress={() =>
        Alert.alert(t('translation.title'), t('translation.body', { language: name }), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('translation.suggest'), onPress: suggest },
        ])
      }
      accessibilityRole="button"
      accessibilityLabel={t('translation.title')}
      hitSlop={10}
    >
      <Icon name="info" size={20} color={theme.colors.textMuted} />
    </Pressable>
  );
}
