import { TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { setDoc } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ensureNotificationPermission, scheduleReminder, cancelReminder } from '@lib/localReminders';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { EditNoteScreen } from '../EditNoteScreen';

jest.mock('@lib/localReminders', () => ({
  ensureNotificationPermission: jest.fn(() => Promise.resolve(true)),
  scheduleReminder: jest.fn(),
  cancelReminder: jest.fn(),
}));

const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join(' | ');
const pressText = async (r: ReactTestRenderer, label: string) =>
  act(async () => {
    await r.root
      .findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === label))[0]!
      .props.onPress();
  });

function renderEdit() {
  const navigation = { goBack: jest.fn() };
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <EditNoteScreen route={{ params: {} }} navigation={navigation} uid="tenant1" />
      </TestProviders>,
    );
  });
  return { r, navigation };
}

describe('note reminders (DECISIONS #30)', () => {
  it('"Tomorrow" asks for notification permission, shows the day, and Save sets a 9 AM reminder under the new note’s id', async () => {
    installFakeFirestore({ notes: [] });
    const { r } = renderEdit();
    act(() => r.root.findAllByType(TextInput)[0]!.props.onChangeText('Book gas cylinder\nCall 1906'));
    await pressText(r, 'Tomorrow');
    expect(ensureNotificationPermission).toHaveBeenCalled();
    expect(texts(r)).toMatch(/Reminds you on .+ at 9 AM/);
    act(() => r.root.findAllByType(ThemedButton).find(b => b.props.title === 'Save')!.props.onPress());

    const notePath = (jest.mocked(setDoc).mock.calls.at(-1)![0] as { path: string }).path;
    const noteId = notePath.replace('notes/', '');
    const [id, at, title, body] = jest.mocked(scheduleReminder).mock.calls.at(-1)!;
    expect(id).toBe(`note-${noteId}`);
    expect(at.getHours()).toBe(9);
    expect(at.getTime()).toBeGreaterThan(Date.now());
    expect(title).toBe('UnitHub note');
    expect(body).toBe('Book gas cylinder');
  });

  it('does not set a reminder when notifications are refused', async () => {
    jest.mocked(ensureNotificationPermission).mockResolvedValueOnce(false);
    jest.mocked(scheduleReminder).mockClear();
    const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => {});
    installFakeFirestore({ notes: [] });
    const { r } = renderEdit();
    act(() => r.root.findAllByType(TextInput)[0]!.props.onChangeText('x'));
    await pressText(r, 'Next week');
    expect(alert).toHaveBeenCalledWith('Notifications are off', expect.any(String));
    act(() => r.root.findAllByType(ThemedButton).find(b => b.props.title === 'Save')!.props.onPress());
    expect(scheduleReminder).not.toHaveBeenCalled();
    expect(cancelReminder).not.toHaveBeenCalled();
  });
});
