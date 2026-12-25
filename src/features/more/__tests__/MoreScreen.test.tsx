import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Alert } from 'react-native';
import { getAuth, signOut } from '@react-native-firebase/auth';
import { httpsCallable } from '@react-native-firebase/functions';
import { getDocs, updateDoc, writeBatch } from '@react-native-firebase/firestore';
import { Icon } from '@ui/components/Icon';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { ThemedText } from '@ui/components/ThemedText';
import { TextField } from '@ui/components/TextField';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { MoreScreen } from '../MoreScreen';

const Stack = createNativeStackNavigator();

function renderMoreScreen(opts: { canSwitchRole?: boolean; onSwitchRole?: () => void; currentView?: 'owner' | 'tenant' } = {}) {
  const onSwitchRole = opts.onSwitchRole ?? jest.fn();
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="More">
              {() => (
                <MoreScreen
                  currentView={opts.currentView ?? 'owner'}
                  canSwitchRole={opts.canSwitchRole ?? false}
                  onSwitchRole={onSwitchRole}
                />
              )}
            </Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </TestProviders>,
    );
  });
  return { renderer, onSwitchRole };
}

/** Presses an EditableField's pencil/check by its accessibility label,
 *  e.g. "Edit display name" / "Save phone number". */
function pressLabeled(renderer: ReactTestRenderer, label: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === label,
  );
  act(() => {
    (node.props as { onPress: () => void }).onPress();
  });
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => {
      const children = n.props.children;
      // "Role"/"Roles" renders as JSX children ["Role", "s" | ""] — an
      // array, not a plain string — so flatten it rather than dropping it.
      if (Array.isArray(children)) return children.filter((c): c is string => typeof c === 'string').join('');
      return typeof children === 'string' ? children : '';
    })
    .join(' | ');
}

// One shared object: authInstance() caches the first getAuth() result, same
// convention LedgerScreen.test.tsx uses — tests switch the signed-in user by
// mutating it rather than re-mocking.
const fakeAuth = { currentUser: { uid: 'owner1', phoneNumber: '+919876543210' } as { uid: string; phoneNumber: string } | null };
jest.mocked(getAuth).mockReturnValue(fakeAuth as unknown as ReturnType<typeof getAuth>);

describe('MoreScreen', () => {
  beforeEach(() => {
    fakeAuth.currentUser = { uid: 'owner1', phoneNumber: '+919876543210' };
  });

  describe('profile fields (folded in from the old separate Profile screen)', () => {
    it("shows the signed-in user's phone number and role(s)", () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      const text = allText(renderer);
      // The user doc's contact phone (fixture: +919000000000) wins over the
      // sign-in phone — it's the number tenants are shown.
      expect(text).toContain('+91 90000 00000');
      expect(text).toContain('Owner');
    });

    it('pluralizes "Roles" for a dual-role user', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner', 'tenant'] })] });
      const { renderer } = renderMoreScreen();
      const text = allText(renderer);
      expect(text).toContain('Roles');
      expect(text).toContain('Owner, Tenant');
    });

    it('shows an already-saved name as plain text, with an edit icon, not an open field', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar' })] });
      const { renderer } = renderMoreScreen();
      expect(allText(renderer)).toContain('Suresh Kumar');
      expect(renderer.root.findAllByType(TextField)).toHaveLength(0);
    });

    it('opens the field, prefilled with the saved name, once the edit icon is pressed', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'Suresh Kumar' })] });
      const { renderer } = renderMoreScreen();
      pressLabeled(renderer, 'Edit display name');
      const field = renderer.root.findByType(TextField);
      expect(field.props.value).toBe('Suresh Kumar');
    });

    it('opens straight into the editable field when there’s no saved name yet — nothing to display', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: '' })] });
      const { renderer } = renderMoreScreen();
      expect(renderer.root.findAllByType(TextField)).toHaveLength(1);
    });

    it('saves a trimmed name via the check icon and returns to plain-text display', async () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'Old Name' })] });
      const { renderer } = renderMoreScreen();
      pressLabeled(renderer, 'Edit display name');

      const field = renderer.root.findByType(TextField);
      act(() => {
        field.props.onChangeText('  New Name  ');
      });

      await act(async () => {
        pressLabeled(renderer, 'Save display name');
        await Promise.resolve();
      });

      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { name: 'New Name' });
      // Back to display mode. (Showing the new value relies on Firestore's
      // local-write snapshot, which the fake doesn't emit.)
      expect(renderer.root.findAllByType(TextField)).toHaveLength(0);
    });

    it('shows an error message when saving the name fails, and stays in edit mode', async () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'Old Name' })] });
      jest.mocked(updateDoc).mockRejectedValueOnce(new Error('Network error'));
      const { renderer } = renderMoreScreen();
      pressLabeled(renderer, 'Edit display name');

      const field = renderer.root.findByType(TextField);
      act(() => {
        field.props.onChangeText('New Name');
      });
      await act(async () => {
        pressLabeled(renderer, 'Save display name');
        await Promise.resolve();
      });

      expect(allText(renderer)).toContain('Network error');
      expect(renderer.root.findAllByType(TextField)).toHaveLength(1);
    });

    it('disables the check icon until a non-blank name is entered', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: '' })] });
      const { renderer } = renderMoreScreen();
      const check = renderer.root.find(
        (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Icon).some(i => i.props.name === 'check'),
      );
      expect(check.props.disabled).toBe(true);
    });
  });

  describe('phone number (editable contact number)', () => {
    it('shows a saved contact phone from the user doc, formatted', () => {
      fakeAuth.currentUser = { uid: 'owner1', phoneNumber: '' };
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'A', phone: '+919900011122' })] });
      const { renderer } = renderMoreScreen();
      expect(allText(renderer)).toContain('+91 99000 11122');
    });

    it('invites adding one when none is saved, instead of a dead "Not available"', () => {
      fakeAuth.currentUser = { uid: 'owner1', phoneNumber: '' };
      const noPhone = fakeUser({ id: 'owner1', name: 'A' });
      delete (noPhone as { phone?: string }).phone;
      installFakeFirestore({ users: [noPhone] });
      const { renderer } = renderMoreScreen();
      expect(allText(renderer)).toContain('Not added — tap the pencil to add');
      expect(allText(renderer)).not.toContain('Not available');
    });

    it('saves exactly 10 digits as +91…, ignoring non-digits, and only enables save at 10', async () => {
      fakeAuth.currentUser = { uid: 'owner1', phoneNumber: '' };
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'A' })] });
      const { renderer } = renderMoreScreen();
      pressLabeled(renderer, 'Edit phone number');

      const field = renderer.root.findAllByType(TextField).find(f => f.props.label === 'Phone number')!;
      act(() => field.props.onChangeText('98765-4321'));
      const save = () =>
        renderer.root.find((n: ReactTestInstance) => n.props.accessibilityLabel === 'Save phone number' && typeof n.props.onPress === 'function');
      expect(save().props.disabled).toBe(true); // 9 digits

      act(() => renderer.root.findAllByType(TextField).find(f => f.props.label === 'Phone number')!.props.onChangeText('98765 43210'));
      expect(save().props.disabled).toBe(false);
      await act(async () => {
        pressLabeled(renderer, 'Save phone number');
        await Promise.resolve();
      });
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { phone: '+919876543210' });
    });

    it('shows the sign-in email read-only for an email account', () => {
      fakeAuth.currentUser = { uid: 'owner1', phoneNumber: '', email: 'me@example.com' } as typeof fakeAuth.currentUser;
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'A' })] });
      const { renderer } = renderMoreScreen();
      expect(allText(renderer)).toContain('me@example.com');
      expect(renderer.root.findAll((n: ReactTestInstance) => n.props.accessibilityLabel === 'Edit email')).toHaveLength(0);
    });
  });

  it('shows the Owner/Tenant "View as" switch only for an account with both roles', () => {
    const { renderer: without } = renderMoreScreen({ canSwitchRole: false });
    expect(allText(without)).not.toContain('View as');

    const { renderer: withSwitch } = renderMoreScreen({ canSwitchRole: true });
    expect(allText(withSwitch)).toContain('View as');
  });

  it('switches view when the other side is picked, and not when the current one is', () => {
    const { renderer, onSwitchRole } = renderMoreScreen({ canSwitchRole: true, currentView: 'owner' });
    const view = renderer.root.findAllByType(SegmentedControl).find(c => c.props.value === 'owner')!;
    act(() => view.props.onChange('owner'));
    expect(onSwitchRole).not.toHaveBeenCalled();
    act(() => view.props.onChange('tenant'));
    expect(onSwitchRole).toHaveBeenCalled();
  });

  it('owner-only settings follow the view: a dual-role account in tenant view sees no PAN or rent setting', () => {
    installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner', 'tenant'] })] });
    const { renderer } = renderMoreScreen({ canSwitchRole: true, currentView: 'tenant' });
    expect(allText(renderer)).not.toContain('Rent collected');
    expect(renderer.root.findAll(n => n.props.label === 'PAN (optional)')).toHaveLength(0);
  });

  it('signs out when "Sign out" is pressed', () => {
    const { renderer } = renderMoreScreen();
    const signOutButton = renderer.root.findAllByProps({ title: 'Sign out' })[0];
    act(() => {
      (signOutButton?.props as { onPress: () => void }).onPress();
    });
    expect(signOut).toHaveBeenCalled();
  });

  it('shows the app version from package.json', () => {
    const { renderer } = renderMoreScreen();
    const { version } = require('../../../../package.json') as { version: string };
    expect(allText(renderer)).toContain(`v${version}`);
  });

  describe('delete account', () => {
    function pressDelete(renderer: ReactTestRenderer) {
      const node = renderer.root.find(
        (n: ReactTestInstance) =>
          typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Delete account'),
      );
      act(() => {
        (node.props as { onPress: () => void }).onPress();
      });
    }

    /** Alert.alert's buttons: [Cancel, Delete]. */
    function alertButton(text: string) {
      const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
      const b = buttons.find(x => x.text === text);
      if (!b?.onPress) throw new Error(`No "${text}" alert button`);
      return b.onPress;
    }

    beforeEach(() => {
      jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    });

    it('warns an owner that their properties and tenants\' history go too', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      pressDelete(renderer);
      expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[1]).toContain('all your properties');
    });

    it('tells a tenant their landlord keeps their own records', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['tenant'] })] });
      const { renderer } = renderMoreScreen();
      pressDelete(renderer);
      expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[1]).toContain('landlord keeps');
    });

    it('does nothing until "Delete" is confirmed', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      pressDelete(renderer);
      expect(httpsCallable).not.toHaveBeenCalledWith(expect.anything(), 'deleteAccount');
      expect(signOut).not.toHaveBeenCalled();
    });

    it('calls deleteAccount then signs out when confirmed', async () => {
      const mockCallable = jest.fn(() => Promise.resolve({ data: { uid: 'owner1' } }));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      pressDelete(renderer);
      await act(async () => {
        await alertButton('Delete')();
      });
      expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), 'deleteAccount');
      expect(mockCallable).toHaveBeenCalled();
      expect(signOut).toHaveBeenCalled();
    });

    it('shows the error and stays signed in when deletion fails', async () => {
      const mockCallable = jest.fn(() => Promise.reject(new Error('internal')));
      jest.mocked(httpsCallable).mockReturnValue(mockCallable as unknown as ReturnType<typeof httpsCallable>);
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      pressDelete(renderer);
      await act(async () => {
        await alertButton('Delete')();
      });
      expect(allText(renderer)).toContain('internal');
      expect(signOut).not.toHaveBeenCalled();
    });
  });

  describe('rent collected setting', () => {
    it('shows "After month" selected by default for an owner, and saves "In advance"', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      const control = renderer.root.findByType(SegmentedControl);
      expect(control.props.value).toBe('arrears');
      act(() => control.props.onChange('advance'));
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { rentCollection: 'advance' });
    });

    it('reflects a saved in-advance choice', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'], rentCollection: 'advance' })] });
      const { renderer } = renderMoreScreen();
      expect(renderer.root.findByType(SegmentedControl).props.value).toBe('advance');
    });

    it('is hidden for a tenant-only account', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['tenant'] })] });
      const { renderer } = renderMoreScreen({ currentView: 'tenant' });
      expect(renderer.root.findAllByType(SegmentedControl)).toHaveLength(0);
    });
  });

  describe('PAN', () => {
    function panField(renderer: ReturnType<typeof renderMoreScreen>['renderer']) {
      return renderer.root.findAll(n => n.props.label === 'PAN (optional)' && typeof n.props.onSave === 'function')[0];
    }

    it('lets an owner save a valid PAN, uppercased', async () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
      const { renderer } = renderMoreScreen();
      const field = panField(renderer);
      expect(field).toBeDefined();
      expect(field?.props.sanitize('abcde1234f')).toBe('ABCDE1234F');
      expect(field?.props.isValid('ABCDE1234F')).toBe(true);
      expect(field?.props.isValid('ABC')).toBe(false);
      expect(field?.props.isValid('')).toBe(true); // clearing is allowed
      await act(async () => {
        await field?.props.onSave('ABCDE1234F');
      });
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { pan: 'ABCDE1234F' });
    });

    it('is not shown to a tenant-only account', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['tenant'] })] });
      const { renderer } = renderMoreScreen({ currentView: 'tenant' });
      expect(panField(renderer)).toBeUndefined();
    });
  });

  describe('UPI ID (DECISIONS #30)', () => {
    function upiField(renderer: ReturnType<typeof renderMoreScreen>['renderer']) {
      return renderer.root.findAll(n => n.props.label === 'UPI ID' && typeof n.props.onSave === 'function')[0];
    }

    it('lets an owner save a valid UPI ID, and copies it onto their tenancies for the tenants', async () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'], name: 'Suresh', pan: 'ABCDE1234F' })] });
      const tenancyRef = { path: 'tenancies/t1' };
      jest.mocked(getDocs).mockResolvedValueOnce({ docs: [{ ref: tenancyRef, data: () => ({ ownerName: 'Suresh' }) }] } as never);
      const { renderer } = renderMoreScreen();
      const field = upiField(renderer);
      expect(field?.props.sanitize(' Suresh@YBL ')).toBe('suresh@ybl');
      expect(field?.props.isValid('suresh@ybl')).toBe(true);
      expect(field?.props.isValid('suresh')).toBe(false);
      expect(field?.props.isValid('')).toBe(true);
      await act(async () => {
        await field?.props.onSave('suresh@ybl');
      });
      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { upiId: 'suresh@ybl' });
      const batch = jest.mocked(writeBatch).mock.results.at(-1)!.value as { update: jest.Mock };
      expect(batch.update).toHaveBeenCalledWith(tenancyRef, expect.objectContaining({ ownerName: 'Suresh', ownerPan: 'ABCDE1234F', ownerUpiId: 'suresh@ybl' }));
    });

    it('is not shown in tenant view', () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner', 'tenant'] })] });
      const { renderer } = renderMoreScreen({ currentView: 'tenant' });
      expect(upiField(renderer)).toBeUndefined();
    });
  });
});
