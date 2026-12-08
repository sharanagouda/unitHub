import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { httpsCallable } from '@react-native-firebase/functions';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeTenancy, fakeUnit } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { TenantLinksScreen } from '../TenantLinksScreen';

function renderScreen(uid = 'owner1') {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <TenantLinksScreen uid={uid} />
      </TestProviders>,
    );
  });
  return renderer;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

function buttonByTitle(renderer: ReactTestRenderer, title: string): ReactTestInstance {
  const b = renderer.root.findAllByType(ThemedButton).find(x => x.props.title === title);
  if (!b) throw new Error(`Button "${title}" not found`);
  return b;
}

describe('TenantLinksScreen', () => {
  it('shows an empty state when there are no active tenancies at all', () => {
    installFakeFirestore({ tenancies: [] });
    const renderer = renderScreen();
    expect(allText(renderer)).toContain('No active tenants yet');
  });

  it('lists an already-linked tenancy as "Linked", offering "Re-link (lost access?)"', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', tenantUserId: 'tenant1', status: 'active', tenantName: 'Rahul' })],
    });
    const renderer = renderScreen();
    const text = allText(renderer);
    expect(text).toContain('Rahul');
    expect(text).toContain('Linked');
    expect(buttonByTitle(renderer, 'Re-link (lost access?)')).toBeDefined();
  });

  it('lists an unclaimed tenancy with its unit label, offering "Generate code"', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', tenantUserId: null, tenantName: 'Rahul', unitId: 'unit1' })],
      units: [fakeUnit({ id: 'unit1', label: '101', bhkType: '2 BHK' })],
    });
    const renderer = renderScreen();
    const text = allText(renderer);
    expect(text).toContain('Rahul');
    expect(text).toContain('Unit 101 · 2 BHK');
    expect(text).toContain('Not linked yet');
    expect(buttonByTitle(renderer, 'Generate code')).toBeDefined();
  });

  it('excludes an ended tenancy entirely', () => {
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', tenantUserId: null, tenantName: 'Rahul', status: 'ended' })],
    });
    const renderer = renderScreen();
    expect(allText(renderer)).toContain('No active tenants yet');
    expect(allText(renderer)).not.toContain('Rahul');
  });

  it('calls createLinkCode when "Re-link" is pressed on an already-linked tenancy', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { tenancyId: 't1', code: 'B7K2P9', expiresAtMillis: 0 } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', tenantUserId: 'tenant1' })],
    });
    const renderer = renderScreen();

    await act(async () => {
      await buttonByTitle(renderer, 'Re-link (lost access?)').props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'createLinkCode');
    expect(mockCallable).toHaveBeenCalledWith({ tenancyId: 't1' });
  });

  it('calls createLinkCode when "Generate code" is pressed', async () => {
    const mockCallable = jest.fn(() => Promise.resolve({ data: { tenancyId: 't1', code: 'A3F9K2', expiresAtMillis: 0 } }));
    jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
    installFakeFirestore({
      tenancies: [fakeTenancy({ id: 't1', ownerId: 'owner1', tenantUserId: null })],
    });
    const renderer = renderScreen();

    await act(async () => {
      await buttonByTitle(renderer, 'Generate code').props.onPress();
    });

    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'createLinkCode');
    expect(mockCallable).toHaveBeenCalledWith({ tenancyId: 't1' });
  });

  it('shows the code, expiry and a Share action once one is already present and not expired', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    installFakeFirestore({
      tenancies: [
        fakeTenancy({
          id: 't1',
          ownerId: 'owner1',
          tenantUserId: null,
          linkCode: 'A3F9K2',
          linkCodeExpiresAt: { toDate: () => future },
        }),
      ],
    });
    const renderer = renderScreen();
    expect(allText(renderer)).toContain('A3F9K2');
    expect(buttonByTitle(renderer, 'Copy')).toBeDefined();
    expect(buttonByTitle(renderer, 'Share')).toBeDefined();
    expect(buttonByTitle(renderer, 'Generate new code')).toBeDefined();
  });

  it('falls back to "Generate code" (not the share view) once the existing code has expired', () => {
    const past = new Date(Date.now() - 60 * 60 * 1000);
    installFakeFirestore({
      tenancies: [
        fakeTenancy({
          id: 't1',
          ownerId: 'owner1',
          tenantUserId: null,
          linkCode: 'A3F9K2',
          linkCodeExpiresAt: { toDate: () => past },
        }),
      ],
    });
    const renderer = renderScreen();
    expect(allText(renderer)).not.toContain('A3F9K2');
    expect(buttonByTitle(renderer, 'Generate code')).toBeDefined();
  });

  it('shares the code via the OS share sheet when "Share" is pressed', () => {
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const future = new Date(Date.now() + 60 * 60 * 1000);
    installFakeFirestore({
      tenancies: [
        fakeTenancy({
          id: 't1',
          ownerId: 'owner1',
          tenantUserId: null,
          linkCode: 'A3F9K2',
          linkCodeExpiresAt: { toDate: () => future },
        }),
      ],
    });
    const renderer = renderScreen();

    act(() => {
      buttonByTitle(renderer, 'Share').props.onPress();
    });
    expect(shareSpy).toHaveBeenCalledWith({ message: 'A3F9K2' });
  });

  it('copies the code to the clipboard and shows "Copied!" when "Copy" is pressed', () => {
    jest.useFakeTimers();
    const future = new Date(Date.now() + 60 * 60 * 1000);
    installFakeFirestore({
      tenancies: [
        fakeTenancy({
          id: 't1',
          ownerId: 'owner1',
          tenantUserId: null,
          linkCode: 'A3F9K2',
          linkCodeExpiresAt: { toDate: () => future },
        }),
      ],
    });
    const renderer = renderScreen();

    act(() => {
      buttonByTitle(renderer, 'Copy').props.onPress();
    });
    expect(Clipboard.setString).toHaveBeenCalledWith('A3F9K2');
    expect(buttonByTitle(renderer, 'Copied!')).toBeDefined();

    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(buttonByTitle(renderer, 'Copy')).toBeDefined();
    jest.useRealTimers();
  });
});
