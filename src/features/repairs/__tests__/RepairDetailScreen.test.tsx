import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Image, TextInput } from 'react-native';
import { onSnapshot, updateDoc, writeBatch } from '@react-native-firebase/firestore';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeRepair } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { RepairDetailScreen } from '../RepairDetailScreen';

function fakeBatch() {
  return {
    set: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    commit: jest.fn(() => Promise.resolve()),
  };
}

function renderScreen(uid = 'owner1', repairId = 'repair1') {
  const navigation = { goBack: jest.fn() };
  const route = { params: { repairId } };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <RepairDetailScreen route={route} navigation={navigation} uid={uid} />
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

function completeButton(renderer: ReactTestRenderer): ReactTestInstance {
  const button = renderer.root.findAllByType(ThemedButton)[0];
  if (!button) throw new Error('Mark completed button not found');
  return button;
}

describe('RepairDetailScreen', () => {
  beforeEach(() => {
    jest.mocked(writeBatch).mockReturnValue(fakeBatch() as unknown as ReturnType<typeof writeBatch>);
  });

  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('Loading issue');
  });

  it('owner marking completed with no cost does a plain update, no expense', async () => {
    installFakeFirestore({ repairs: [fakeRepair({ id: 'repair1', ownerId: 'owner1', status: 'open' })] });
    const { renderer, navigation } = renderScreen('owner1');

    await act(async () => {
      await completeButton(renderer).props.onPress();
    });

    expect(updateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'completed', completedBy: 'owner' }),
    );
    expect(writeBatch).not.toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('owner marking completed with a cost logs an expense and links it, in one batch', async () => {
    installFakeFirestore({
      repairs: [fakeRepair({ id: 'repair1', ownerId: 'owner1', status: 'open', title: 'Leaking bathroom tap' })],
    });
    const batch = fakeBatch();
    jest.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>);
    const { renderer, navigation } = renderScreen('owner1');

    const costInput = renderer.root.findAllByType(TextInput)[0];
    if (!costInput) throw new Error('Cost field not found');
    act(() => costInput.props.onChangeText('500'));

    await act(async () => {
      await completeButton(renderer).props.onPress();
    });

    expect(batch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ category: 'repairs', amountPaise: 50_000, note: 'Leaking bathroom tap' }),
    );
    expect(batch.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'completed', completedBy: 'owner', expenseId: expect.any(String) }),
    );
    expect(batch.commit).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('tenant marking completed does a plain update with completedBy: tenant, no cost field shown', async () => {
    installFakeFirestore({ repairs: [fakeRepair({ id: 'repair1', ownerId: 'owner1', status: 'open' })] });
    const { renderer, navigation } = renderScreen('tenant1');

    expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);

    await act(async () => {
      await completeButton(renderer).props.onPress();
    });

    expect(updateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'completed', completedBy: 'tenant' }),
    );
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('shows no "Mark completed" action for an already-completed repair', () => {
    installFakeFirestore({
      repairs: [fakeRepair({ id: 'repair1', ownerId: 'owner1', status: 'completed', completedBy: 'owner' })],
    });
    const { renderer } = renderScreen('owner1');
    expect(renderer.root.findAllByType(ThemedButton)).toHaveLength(0);
    expect(allText(renderer)).toContain('Completed by owner');
  });

  it("shows a thumbnail per photo and opens the zoom viewer at the tapped index", () => {
    installFakeFirestore({
      repairs: [
        fakeRepair({
          id: 'repair1',
          ownerId: 'owner1',
          status: 'open',
          photoUrls: ['https://x.test/a.jpg', 'https://x.test/b.jpg'],
        }),
      ],
    });
    const { renderer } = renderScreen('owner1');

    expect(
      renderer.root.findAllByType(Image).filter(img => (img.props as { source?: { uri: string } }).source?.uri?.startsWith('https://x.test/')),
    ).toHaveLength(2);

    const secondThumb = renderer.root
      .findAll(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' &&
          n.findAllByType(Image).some(img => (img.props as { source: { uri: string } }).source.uri === 'https://x.test/b.jpg'),
      )
      .reduce((best, m) => (m.findAll(() => true).length < best.findAll(() => true).length ? m : best));
    act(() => {
      (secondThumb.props as { onPress: () => void }).onPress();
    });

    expect(allText(renderer)).toContain('2 / 2');
  });

  it('renders no photo thumbnails when the repair has none', () => {
    installFakeFirestore({ repairs: [fakeRepair({ id: 'repair1', ownerId: 'owner1', status: 'open', photoUrls: [] })] });
    const { renderer } = renderScreen('owner1');
    expect(renderer.root.findAllByType(Image)).toHaveLength(0);
  });
});
