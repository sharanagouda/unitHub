import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { getAuth, signOut } from '@react-native-firebase/auth';
import { updateDoc } from '@react-native-firebase/firestore';
import { Icon } from '@ui/components/Icon';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { TextField } from '@ui/components/TextField';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeUser } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { MoreScreen } from '../MoreScreen';

const Stack = createNativeStackNavigator();

function renderMoreScreen(opts: { canSwitchRole?: boolean; onSwitchRole?: () => void } = {}) {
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
                  canSwitchRole={opts.canSwitchRole ?? false}
                  switchRoleLabel="Switch to tenant view"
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

function pressIcon(renderer: ReactTestRenderer, iconName: string) {
  const node = renderer.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Icon).some(i => i.props.name === iconName),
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
      expect(text).toContain('+91 98765 43210');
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
      pressIcon(renderer, 'edit');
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
      pressIcon(renderer, 'edit');

      const field = renderer.root.findByType(TextField);
      act(() => {
        field.props.onChangeText('  New Name  ');
      });

      await act(async () => {
        pressIcon(renderer, 'check');
        await Promise.resolve();
      });

      expect(updateDoc).toHaveBeenCalledWith(expect.anything(), { name: 'New Name' });
      expect(renderer.root.findAllByType(TextField)).toHaveLength(0);
      expect(allText(renderer)).toContain('New Name');
    });

    it('shows an error message when saving the name fails, and stays in edit mode', async () => {
      installFakeFirestore({ users: [fakeUser({ id: 'owner1', name: 'Old Name' })] });
      jest.mocked(updateDoc).mockRejectedValueOnce(new Error('Network error'));
      const { renderer } = renderMoreScreen();
      pressIcon(renderer, 'edit');

      const field = renderer.root.findByType(TextField);
      act(() => {
        field.props.onChangeText('New Name');
      });
      await act(async () => {
        pressIcon(renderer, 'check');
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

  it('only shows the switch-role button when canSwitchRole is true', () => {
    const { renderer: without } = renderMoreScreen({ canSwitchRole: false });
    expect(allText(without)).not.toContain('Switch to tenant view');

    const { renderer: withSwitch } = renderMoreScreen({ canSwitchRole: true });
    expect(allText(withSwitch)).toContain('Switch to tenant view');
  });

  it('calls onSwitchRole when the switch-role button is pressed', () => {
    const { renderer, onSwitchRole } = renderMoreScreen({ canSwitchRole: true });
    const button = renderer.root.findAllByType(ThemedButton).find(b => b.props.title === 'Switch to tenant view');
    act(() => {
      (button?.props as { onPress: () => void }).onPress();
    });
    expect(onSwitchRole).toHaveBeenCalled();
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
});
