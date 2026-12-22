import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Image } from 'react-native';
import { onSnapshot } from '@react-native-firebase/firestore';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TenantIssuesStackParamList } from '@navigation/types';
import { Badge } from '@ui/components/Badge';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeRepair, fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { IssueListScreen } from '../IssueListScreen';

type Props = NativeStackScreenProps<TenantIssuesStackParamList, 'IssueList'>;

function renderScreen(uid = 'tenant1') {
  const navigation = { navigate: jest.fn() } as unknown as Props['navigation'];
  const route = { key: 'IssueList', name: 'IssueList' as const, params: undefined };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <IssueListScreen navigation={navigation} route={route} uid={uid} />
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

function badgeLabels(renderer: ReactTestRenderer): string[] {
  return renderer.root.findAllByType(Badge).map(b => b.props.label as string);
}

function pressByText(renderer: ReactTestRenderer, text: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

describe('IssueListScreen', () => {
  it('shows a loading state before any snapshot arrives', () => {
    jest.mocked(onSnapshot).mockImplementation(() => () => {});
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('Loading issues');
  });

  it('shows an empty state with no issues', () => {
    installFakeFirestore({ repairs: [] });
    const { renderer } = renderScreen();
    expect(allText(renderer)).toContain('No issues reported');
  });

  it('lists the tenant’s own issues with status badges', () => {
    installFakeFirestore({
      repairs: [
        fakeRepair({ id: 'r1', tenantUserId: 'tenant1', title: 'Leaking tap', status: 'open' }),
        fakeRepair({ id: 'r2', tenantUserId: 'tenant1', title: 'Broken fan', status: 'completed' }),
      ],
    });
    const { renderer } = renderScreen('tenant1');
    // Open first; completed ones are kept under their own tab, not dropped.
    expect(allText(renderer)).toContain('Leaking tap');
    expect(allText(renderer)).not.toContain('Broken fan');
    pressByText(renderer, 'Completed (1)');
    expect(allText(renderer)).toContain('Broken fan');
    expect(badgeLabels(renderer)).toEqual(['Completed']);
  });

  it('the Completed tab totals what the tenant paid for repairs', () => {
    installFakeFirestore({
      repairs: [
        fakeRepair({ id: 'r1', tenantUserId: 'tenant1', title: 'Tap', status: 'completed', tenantCostPaise: 50_000 }),
        fakeRepair({ id: 'r2', tenantUserId: 'tenant1', title: 'Fan', status: 'completed', costPaise: 90_000 }),
      ],
    });
    const { renderer } = renderScreen('tenant1');
    pressByText(renderer, 'Completed (2)');
    // Only the tenant's own spend — the owner's ₹900 isn't theirs.
    expect(allText(renderer)).toContain('₹500');
    expect(allText(renderer)).not.toContain('₹900');
  });

  it('navigates to RepairDetail when a row is tapped', () => {
    installFakeFirestore({ repairs: [fakeRepair({ id: 'r1', tenantUserId: 'tenant1', title: 'Leaking tap' })] });
    const { renderer, navigation } = renderScreen('tenant1');
    pressByText(renderer, 'Leaking tap');
    expect(navigation.navigate).toHaveBeenCalledWith('RepairDetail', { repairId: 'r1' });
  });

  it('offers a direct "Report an issue" action for the tenant\'s active tenancy', () => {
    installFakeFirestore({
      repairs: [],
      tenancies: [fakeTenancy({ id: 't-active', tenantUserId: 'tenant1', status: 'active' })],
    });
    const { renderer, navigation } = renderScreen('tenant1');
    pressByText(renderer, 'Report an issue');
    expect(navigation.navigate).toHaveBeenCalledWith('ReportIssue', { tenancyId: 't-active' });
  });

  it('hides the "Report an issue" action when the tenant has no active tenancy', () => {
    installFakeFirestore({
      repairs: [],
      tenancies: [fakeTenancy({ id: 't-old', tenantUserId: 'tenant1', status: 'ended' })],
    });
    const { renderer } = renderScreen('tenant1');
    expect(allText(renderer)).not.toContain('Report an issue');
    expect(allText(renderer)).toContain('You need an active tenancy to report an issue.');
  });

  it("shows a thumbnail of the issue's first photo and opens the zoom viewer on tap", () => {
    installFakeFirestore({
      repairs: [
        fakeRepair({
          id: 'r1',
          tenantUserId: 'tenant1',
          title: 'Leaking tap',
          photoUrls: ['https://x.test/a.jpg', 'https://x.test/b.jpg'],
        }),
      ],
    });
    const { renderer } = renderScreen('tenant1');

    const thumb = renderer.root
      .findAll(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' &&
          n.findAllByType(Image).some(img => (img.props as { source: { uri: string } }).source.uri === 'https://x.test/a.jpg'),
      )
      .reduce((best, m) => (m.findAll(() => true).length < best.findAll(() => true).length ? m : best));
    act(() => {
      (thumb.props as { onPress: () => void }).onPress();
    });

    expect(allText(renderer)).toContain('✕ Close');
    expect(allText(renderer)).toContain('1 / 2');
  });
});
