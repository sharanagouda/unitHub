import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Alert, TextInput } from 'react-native';
import { getAuth } from '@react-native-firebase/auth';
import { onSnapshot, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { putFile } from '@react-native-firebase/storage';
import { launchImageLibrary } from 'react-native-image-picker';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { ReportIssueScreen } from '../ReportIssueScreen';

const fakeAuth = { currentUser: { uid: 'tenant1' } as { uid: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

function renderScreen(tenancyId = 't1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { tenancyId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <ReportIssueScreen route={route} navigation={navigation} />
      </TestProviders>,
    );
  });
  return { renderer, navigation };
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

function titleInput(renderer: ReactTestRenderer): ReactTestInstance {
  const input = renderer.root.findAllByType(TextInput)[0];
  if (!input) throw new Error('Title field not found');
  return input;
}

function saveButton(renderer: ReactTestRenderer): ReactTestInstance {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Save button not found');
  return button;
}

function pressAddPhoto(renderer: ReactTestRenderer) {
  const tile = renderer.root.find(
    (n: ReactTestInstance) =>
      typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Add photo'),
  );
  act(() => {
    (tile.props as { onPress: () => void }).onPress();
  });
}

function chooseFromGallery() {
  const call = jest.mocked(Alert.alert).mock.calls.at(-1);
  const buttons = call?.[2] as Array<{ text?: string; onPress?: () => void }> | undefined;
  const button = buttons?.find(b => b.text === 'Choose from gallery');
  act(() => {
    button?.onPress?.();
  });
}

describe('ReportIssueScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'tenant1' };
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('shows a loading state before the tenancy loads', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('Loading your tenancy');
  });

  it('disables "Report issue" until a title is entered', () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })] });
    const { renderer } = renderScreen('t1');
    expect(saveButton(renderer).props.disabled).toBe(true);
  });

  it('creates a repair sourced from the tenancy’s own ownerId/unitId, and navigates back', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', unitId: 'unit1', tenantUserId: 'tenant1' })],
    });
    const { renderer, navigation } = renderScreen('t1');

    act(() => titleInput(renderer).props.onChangeText('Leaking bathroom tap'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerId: 'owner1',
        tenancyId: 't1',
        unitId: 'unit1',
        tenantUserId: 'tenant1',
        reportedByUid: 'tenant1',
        title: 'Leaking bathroom tap',
        photoUrls: [],
        status: 'open',
        completedAt: null,
        completedBy: null,
        expenseId: null,
      }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows an error and stays on the form when the write fails', async () => {
    installFakeFirestore({ tenancies: [fakeTenancy({ id: 't1' })] });
    jest.mocked(setDoc).mockRejectedValueOnce(new Error('offline'));
    const { renderer, navigation } = renderScreen('t1');

    act(() => titleInput(renderer).props.onChangeText('Leaking bathroom tap'));

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('uploads picked photos and attaches their URLs after the repair is created', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', unitId: 'unit1', tenantUserId: 'tenant1' })],
    });
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///photo1.jpg', type: 'image/jpeg' }],
    });
    const { renderer, navigation } = renderScreen('t1');

    act(() => titleInput(renderer).props.onChangeText('Leaking bathroom tap'));
    pressAddPhoto(renderer);
    await act(async () => {
      chooseFromGallery();
      await Promise.resolve();
    });

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(putFile).toHaveBeenCalledWith(expect.anything(), 'file:///photo1.jpg', { contentType: 'image/jpeg' });
    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { photoUrls: [expect.stringContaining('https://')] });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('still reports the issue but stays on screen with a "Done" action when photo upload fails', async () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', unitId: 'unit1', tenantUserId: 'tenant1' })],
    });
    jest.mocked(launchImageLibrary).mockResolvedValueOnce({
      assets: [{ uri: 'file:///photo1.jpg', type: 'image/jpeg' }],
    });
    // putFile's real return type is Task, not Promise — same precedent as
    // RepairDetailScreen.test.tsx's fakeBatch() cast via `as unknown as
    // ReturnType<typeof X>` for a thenable that isn't typed as a Promise.
    jest
      .mocked(putFile)
      .mockImplementationOnce(() => Promise.reject(new Error('upload failed')) as unknown as ReturnType<typeof putFile>);
    const { renderer, navigation } = renderScreen('t1');

    act(() => titleInput(renderer).props.onChangeText('Leaking bathroom tap'));
    pressAddPhoto(renderer);
    await act(async () => {
      chooseFromGallery();
      await Promise.resolve();
    });

    await act(async () => {
      await saveButton(renderer).props.onPress();
    });

    expect(setDoc).toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(allText(renderer)).toContain('Issue reported, but photos failed to upload. You can report the issue again with photos later.');
    expect(saveButton(renderer).props.title).toBe('Done');

    act(() => {
      (saveButton(renderer).props as { onPress: () => void }).onPress();
    });
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
