import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { User } from '@react-native-firebase/auth';
import { createMMKV } from 'react-native-mmkv';
import { ACTIVE_VIEW_KEY } from '@lib/activeView';
import { installFakeFirestore } from '../../features/testUtils/fakeFirestore';
import { fakeUser } from '../../features/testUtils/fixtures';
import { TestProviders } from '../../features/testUtils/providers';
import { AppNavigator } from '../AppNavigator';

jest.mock('../OwnerTabs', () => {
  const { Text: T, Pressable } = require('react-native');
  return {
    OwnerTabs: ({ onSwitchRole }: { onSwitchRole: () => void }) => (
      <Pressable testID="switch" onPress={onSwitchRole}>
        <T>owner tabs</T>
      </Pressable>
    ),
  };
});
jest.mock('../TenantTabs', () => {
  const { Text: T } = require('react-native');
  return { TenantTabs: () => <T>tenant tabs</T> };
});
jest.mock('../BackExitHandler', () => ({ BackExitHandler: () => null }));

const storage = createMMKV();

function render(): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <AppNavigator user={{ uid: 'owner1' } as User} />
      </TestProviders>,
    );
  });
  return r;
}
const shown = (r: ReactTestRenderer) => r.root.findAllByType(Text).map(t => t.props.children).join(' ');

describe('AppNavigator — owner and tenant on one account', () => {
  beforeEach(() => {
    storage.remove(ACTIVE_VIEW_KEY);
    installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner', 'tenant'] })] });
  });

  it('opens the owner view by default', () => {
    expect(shown(render())).toContain('owner tabs');
  });

  it('reopens the view used last, so the tenant default tab applies after a relaunch', () => {
    const first = render();
    act(() => first.root.findAll(n => n.props.testID === 'switch')[0]!.props.onPress());
    expect(shown(first)).toContain('tenant tabs');
    first.unmount();

    expect(shown(render())).toContain('tenant tabs');
  });

  it('ignores a remembered view the account no longer has', () => {
    storage.set(ACTIVE_VIEW_KEY, 'tenant');
    installFakeFirestore({ users: [fakeUser({ id: 'owner1', roles: ['owner'] })] });
    expect(shown(render())).toContain('owner tabs');
  });
});
