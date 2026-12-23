import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createMMKV } from 'react-native-mmkv';
import { CURRENCY_CHOSEN_KEY, CURRENCY_KEY, LANGUAGE_KEY, useT } from '@i18n';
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

describe('currency follows an Indian language until the person picks one', () => {
  const storage = createMMKV();
  afterEach(() => [LANGUAGE_KEY, CURRENCY_KEY, CURRENCY_CHOSEN_KEY].forEach(k => storage.remove(k)));

  function pick(name: string) {
    let r!: ReactTestRenderer;
    act(() => {
      r = create(
        <TestProviders>
          <LanguagePicker />
        </TestProviders>,
      );
    });
    act(() =>
      r.root
        .findAll(n => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function')
        .find(n => n.findAllByType(ThemedText)[0]?.props.children === name)!
        .props.onPress(),
    );
  }

  it('sets ₹ when Hindi is picked over a phone-default $', () => {
    storage.set(CURRENCY_KEY, 'USD');
    pick('हिन्दी');
    expect(storage.getString(CURRENCY_KEY)).toBe('INR');
  });

  it('keeps a currency the person picked themselves', () => {
    storage.set(CURRENCY_KEY, 'USD');
    storage.set(CURRENCY_CHOSEN_KEY, true);
    pick('हिन्दी');
    expect(storage.getString(CURRENCY_KEY)).toBe('USD');
  });
});
