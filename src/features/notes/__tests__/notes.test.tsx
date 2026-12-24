import { Alert, Switch, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { deleteDoc, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { TestProviders } from '../../testUtils/providers';
import { EditNoteScreen } from '../EditNoteScreen';
import { NotesScreen } from '../NotesScreen';

const ts = (iso: string) => ({ toDate: () => new Date(iso) });
const note = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  userId: 'tenant1',
  text: '',
  items: [],
  pinned: false,
  createdAt: ts('2026-12-01T00:00:00Z'),
  updatedAt: ts('2026-12-01T00:00:00Z'),
  ...over,
});

const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join(' | ');
const button = (r: ReactTestRenderer, title: string) => r.root.findAllByType(ThemedButton).find(b => b.props.title === title);
const pressText = (r: ReactTestRenderer, label: string) =>
  act(() =>
    r.root
      .findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === label))[0]!
      .props.onPress(),
  );

function renderEdit(noteId?: string) {
  const navigation = { goBack: jest.fn() };
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <EditNoteScreen route={{ params: noteId ? { noteId } : {} }} navigation={navigation} uid="tenant1" />
      </TestProviders>,
    );
  });
  return { r, navigation };
}

describe('EditNoteScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('saves a new note with text and a checklist, pinned, and goes back at once', () => {
    installFakeFirestore({ notes: [] });
    const { r, navigation } = renderEdit();
    act(() => r.root.findAllByType(TextInput)[0]!.props.onChangeText('Before Diwali'));
    pressText(r, '+ Add checklist item');
    act(() => r.root.findAllByType(TextInput)[1]!.props.onChangeText('  Paint the door '));
    pressText(r, '+ Add checklist item'); // left blank: dropped on save
    act(() => r.root.findByType(Switch).props.onValueChange(true));
    act(() => button(r, 'Save')!.props.onPress());

    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: expect.stringMatching(/^notes\//) }),
      expect.objectContaining({
        userId: 'tenant1',
        text: 'Before Diwali',
        items: [{ text: 'Paint the door', done: false }],
        pinned: true,
      }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it("won't save an empty note", () => {
    installFakeFirestore({ notes: [] });
    const { r, navigation } = renderEdit();
    act(() => button(r, 'Save')!.props.onPress());
    expect(setDoc).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(texts(r)).toContain('Write something first.');
  });

  it('edits an existing note in place, and deletes it after confirming', () => {
    installFakeFirestore({ notes: [note('n1', { text: 'Gas booked', items: [{ text: 'Milk', done: false }] })] });
    const { r } = renderEdit('n1');
    expect(r.root.findAllByType(TextInput)[0]!.props.value).toBe('Gas booked');
    act(() => r.root.findAllByType(TextInput)[0]!.props.onChangeText('Gas delivered'));
    act(() => button(r, 'Save')!.props.onPress());
    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'notes/n1' }),
      expect.objectContaining({ text: 'Gas delivered', items: [{ text: 'Milk', done: false }] }),
    );

    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Delete')?.onPress?.();
    });
    act(() => button(r, 'Delete')!.props.onPress());
    expect(deleteDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'notes/n1' }));
  });
});

describe('NotesScreen (the Notes side of the Expenses tab)', () => {
  it('lists only this user’s notes, pinned first, and ticks a checklist row in place', () => {
    installFakeFirestore({
      notes: [
        note('plain', { text: 'Not pinned', updatedAt: ts('2026-12-20T00:00:00Z') }),
        note('pinned', { pinned: true, items: [{ text: 'Milk', done: false }, { text: 'Bread', done: true }] }),
        note('other', { userId: 'someoneElse', text: 'Not mine' }),
      ],
    });
    const navigation = { navigate: jest.fn() };
    let r!: ReactTestRenderer;
    act(() => {
      r = create(
        <TestProviders>
          <NotesScreen navigation={navigation} uid="tenant1" />
        </TestProviders>,
      );
    });
    const all = texts(r);
    expect(all).not.toContain('Not mine');
    expect(all.indexOf('Milk')).toBeLessThan(all.indexOf('Not pinned'));

    const milk = r.root.find(
      n => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel === 'Milk' && typeof n.props.onPress === 'function',
    );
    act(() => milk.props.onPress());
    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'notes/pinned' }),
      expect.objectContaining({ items: [{ text: 'Milk', done: true }, { text: 'Bread', done: true }] }),
    );

    pressText(r, 'Not pinned');
    expect(navigation.navigate).toHaveBeenCalledWith('EditNote', { noteId: 'plain' });
  });

  it('has a pen to edit and a bin to delete (after confirming) on every note', () => {
    installFakeFirestore({ notes: [note('n1', { text: 'Gas booked' })] });
    const navigation = { navigate: jest.fn() };
    let r!: ReactTestRenderer;
    act(() => {
      r = create(
        <TestProviders>
          <NotesScreen navigation={navigation} uid="tenant1" />
        </TestProviders>,
      );
    });
    const byLabel = (label: string) =>
      r.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
    act(() => byLabel('Edit').props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('EditNote', { noteId: 'n1' });

    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Delete')?.onPress?.();
    });
    act(() => byLabel('Delete').props.onPress());
    expect(deleteDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'notes/n1' }));
  });
});
