import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useT } from '@i18n';
import { TestProviders } from '../../../features/testUtils/providers';
import { LanguagePicker } from '../LanguagePicker';
import { ThemedText } from '../ThemedText';

function HomeLabel() {
  const t = useT();
  return <ThemedText>{t('tabs.home')}</ThemedText>;
}

const texts = (r: ReactTestRenderer) => r.root.findAllByType(ThemedText).map(n => String(n.props.children));

it('switches the app text to the chosen language, and back', () => {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <HomeLabel />
        <LanguagePicker />
      </TestProviders>,
    );
  });
  expect(texts(r)).toEqual(['Home', 'English', 'हिन्दी', 'ಕನ್ನಡ', 'తెలుగు', 'தமிழ்', 'മലയാളം', 'मराठी', 'বাংলা', 'ગુજરાતી', 'ਪੰਜਾਬੀ', 'ଓଡ଼ିଆ', 'اردو', 'Español', 'Français', 'Português', 'Deutsch', 'Русский', 'Bahasa Indonesia', '简体中文', '日本語', 'العربية']);

  const choose = (name: string) =>
    act(() =>
      r.root
        .findAll(n => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function')
        .find(n => n.findAllByType(ThemedText)[0]?.props.children === name)!
        .props.onPress(),
    );

  choose('ಕನ್ನಡ');
  expect(texts(r)[0]).toBe('ಮುಖಪುಟ');
  choose('தமிழ்');
  expect(texts(r)[0]).toBe('முகப்பு');
  choose('English');
  expect(texts(r)[0]).toBe('Home');
});
