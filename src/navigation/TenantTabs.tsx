import { FREE_PLAN_MODE } from '@lib/plan';
import { useMMKVString } from 'react-native-mmkv';
import { ACTIVE_VIEW_KEY } from '@lib/activeView';
import { useMemo, useState } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { tabIcon, useTabBarOptions } from './tabBar';
import { Alert, StyleSheet, View } from 'react-native';
import { SetRecoveryScreen } from '@features/auth/SetRecoveryScreen';
import { TenantHomeScreen } from '@features/tenant/TenantHomeScreen';
import { AddPersonalExpenseScreen } from '@features/tenant/AddPersonalExpenseScreen';
import { PersonalExpenseListScreen } from '@features/tenant/PersonalExpenseListScreen';
import { RedeemCodeScreen } from '@features/tenant/RedeemCodeScreen';
import { MoreScreen } from '@features/more/MoreScreen';
import { IssueListScreen } from '@features/repairs/IssueListScreen';
import { ReportIssueScreen } from '@features/repairs/ReportIssueScreen';
import { RepairDetailScreen } from '@features/repairs/RepairDetailScreen';
import { LedgerScreen } from '@features/tenancy/LedgerScreen';
import { asUserId } from '@domain/ids';
import { arrayUnion, updateDoc } from '@react-native-firebase/firestore';
import { tenanciesByTenant, userDocRef } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { becomeOwner } from '@lib/functions';
import { useTheme } from '@ui/ThemeProvider';
import { DefaultTabToggle, useTenantDefaultTab } from '@ui/components/DefaultTabToggle';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import type {
  TenantExpensesStackParamList,
  TenantHomeStackParamList,
  TenantIssuesStackParamList,
  TenantMoreStackParamList,
  TenantTabParamList,
} from './types';

// Built once per icon at module scope, not inline in options — a fresh
// arrow function there on every render trips
// react/no-unstable-nested-components.
const HOME_ICON = tabIcon('home');
const ISSUES_ICON = tabIcon('issues');
const EXPENSES_ICON = tabIcon('expenses');
const MORE_ICON = tabIcon('more');

const Tab = createBottomTabNavigator<TenantTabParamList>();
const HomeStack = createNativeStackNavigator<TenantHomeStackParamList>();
const IssuesStack = createNativeStackNavigator<TenantIssuesStackParamList>();
const ExpensesStack = createNativeStackNavigator<TenantExpensesStackParamList>();
const MoreStack = createNativeStackNavigator<TenantMoreStackParamList>();

function HomeStackNavigator({ uid }: { uid: string }) {
  return (
    <HomeStack.Navigator>
      <HomeStack.Screen name="TenantHome" options={{ title: 'Home' }}>
        {props => <TenantHomeScreen {...props} uid={uid} />}
      </HomeStack.Screen>
      <HomeStack.Screen name="Ledger" component={LedgerScreen} options={{ title: 'Rent ledger' }} />
      <HomeStack.Screen name="RedeemCode" component={RedeemCodeScreen} options={{ title: 'Link a property' }} />
    </HomeStack.Navigator>
  );
}

function IssuesStackNavigator({ uid }: { uid: string }) {
  return (
    <IssuesStack.Navigator>
      <IssuesStack.Screen name="IssueList" options={{ title: 'Issues' }}>
        {props => <IssueListScreen {...props} uid={uid} />}
      </IssuesStack.Screen>
      <IssuesStack.Screen name="ReportIssue" component={ReportIssueScreen} options={{ title: 'Report an issue' }} />
      <IssuesStack.Screen name="RepairDetail" options={{ title: 'Issue' }}>
        {props => <RepairDetailScreen {...props} uid={uid} />}
      </IssuesStack.Screen>
    </IssuesStack.Navigator>
  );
}

function ExpensesStackNavigator({ uid }: { uid: string }) {
  return (
    <ExpensesStack.Navigator>
      <ExpensesStack.Screen name="ExpenseList" options={{ title: 'Expenses' }}>
        {props => <PersonalExpenseListScreen {...props} uid={uid} />}
      </ExpensesStack.Screen>
      <ExpensesStack.Screen name="AddExpense" component={AddPersonalExpenseScreen} options={{ title: 'Add expense' }} />
    </ExpensesStack.Navigator>
  );
}

function DefaultTabSettingRow() {
  const theme = useTheme();
  return (
    <View style={[styles.settingRow, { paddingVertical: theme.spacing.md }]}>
      <ThemedText variant="body">Default tab</ThemedText>
      <DefaultTabToggle />
    </View>
  );
}

/** The symmetric counterpart to a dual-role owner's "Switch to tenant view"
 *  — a tenant who also owns a place to rent out (e.g. they rent where they
 *  live, but just bought a second property) grants themselves the owner
 *  role here. Shown only while they don't already have it (`!canSwitch`) —
 *  once it lands, `canSwitch` flips true on its own via the live user-doc
 *  listener in AppNavigator, and MoreScreen's own "Switch to owner view"
 *  button (passed in below) takes over as the way back and forth.
 *
 *  Owner recovery (phone+PIN) is mandatory for every owner. A tenant
 *  without one yet goes to the `BecomeOwner` screen, which grants the role
 *  in the same write as the PIN — so they can back out of it freely, with
 *  nothing saved. A tenant who already set one (optional for tenants)
 *  needs no form, just a confirm before the one-line `becomeOwner` grant. */
function BecomeOwnerRow({ uid, onSetUpRecovery }: { uid: string; onSetUpRecovery: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userRef = useMemo(() => userDocRef(asUserId(uid)), [uid]);
  const { data: userDoc } = useDoc(userRef);
  const hasRecovery = userDoc?.recoveryPhone !== undefined;

  async function doBecomeOwner() {
    setSaving(true);
    setError(null);
    try {
      await becomeOwner();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not do that. Try again.');
      setSaving(false);
    }
    // No `finally`: on success, `canSwitch` flips and this row unmounts.
  }

  function handlePress() {
    if (!hasRecovery) {
      onSetUpRecovery();
      return;
    }
    Alert.alert('Become an owner too?', 'You can switch between owner and tenant views from More afterwards.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: doBecomeOwner },
    ]);
  }

  return (
    <View>
      <ThemedButton
        title={saving ? 'Setting up…' : 'Become an owner too'}
        onPress={handlePress}
        variant="secondary"
        disabled={saving}
      />
      {error ? <ThemedText variant="error">{error}</ThemedText> : null}
    </View>
  );
}

/** Free-plan "Become an owner too": adds the owner role to this account,
 *  then the app opens the owner tabs (AppNavigator defaults to owner). */
function AlsoOwnerRow({ uid }: { uid: string }) {
  const [, setLastView] = useMMKVString(ACTIVE_VIEW_KEY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function addOwnerRole() {
    setSaving(true);
    setError(null);
    try {
      await updateDoc(userDocRef(asUserId(uid)), { roles: arrayUnion('owner') });
      // Open the owner tabs now, so they can add the property.
      setLastView('owner');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not do that. Try again.');
      setSaving(false);
    }
    // No `finally`: on success the owner tabs replace this screen.
  }

  return (
    <View>
      <ThemedButton
        title={saving ? 'Setting up…' : 'I also rent out a property'}
        onPress={() =>
          Alert.alert(
            'Rent out a property too?',
            'Your account will also get owner tabs to add your property and collect rent. Switch between Owner and Tenant from More anytime.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Continue', onPress: addOwnerRole },
            ],
          )
        }
        variant="secondary"
        disabled={saving}
      />
      {error ? <ThemedText variant="error">{error}</ThemedText> : null}
    </View>
  );
}

function MoreStackNavigator({
  uid,
  canSwitch,
  onSwitchRole,
}: {
  uid: string;
  canSwitch: boolean;
  onSwitchRole: () => void;
}) {
  const theme = useTheme();
  return (
    <MoreStack.Navigator>
      <MoreStack.Screen name="MoreHome" options={{ title: 'More' }}>
        {props => (
          <MoreScreen
            currentView="tenant"
            canSwitchRole={canSwitch}
            onSwitchRole={onSwitchRole}
            extraSettingsRow={
              <View style={{ gap: theme.spacing.sm }}>
                <DefaultTabSettingRow />
                {/* Free plan: a tenant who also rents out a place adds the
                    owner role themselves (DECISIONS #24) — they already sign
                    in with email. PIN recovery stays a callable. */}
                {FREE_PLAN_MODE ? (
                  canSwitch ? null : <AlsoOwnerRow uid={uid} />
                ) : (
                  <>
                    <ThemedButton
                      title="Account recovery"
                      onPress={() => props.navigation.navigate('ChangeRecovery')}
                      variant="secondary"
                    />
                    {canSwitch ? null : (
                      <BecomeOwnerRow uid={uid} onSetUpRecovery={() => props.navigation.navigate('BecomeOwner')} />
                    )}
                  </>
                )}
              </View>
            }
          />
        )}
      </MoreStack.Screen>
      <MoreStack.Screen name="ChangeRecovery" component={SetRecoveryScreen} options={{ title: 'Account recovery' }} />
      <MoreStack.Screen name="BecomeOwner" options={{ title: 'Become an owner' }}>
        {props => <SetRecoveryScreen navigation={props.navigation} becomeOwner />}
      </MoreStack.Screen>
    </MoreStack.Navigator>
  );
}

interface Props {
  uid: string;
  canSwitch: boolean;
  onSwitchRole: () => void;
}

export function TenantTabs({ uid, canSwitch, onSwitchRole }: Props) {
  const defaultTab = useTenantDefaultTab();
  // backBehavior="initialRoute": the Android hardware back button always
  // returns to this tenant's default tab first (see useTenantDefaultTab),
  // then exits on a second press — the default "history" behavior instead
  // jumps to whichever tab was last visited, which reads as random rather
  // than "back".
  const tabBarOptions = useTabBarOptions();
  // Issues are reported against a tenancy — no tab until the tenant has
  // linked one with an invite code (ended ones count: past issues stay
  // viewable). The default tab is only ever Home or Expenses, so hiding
  // this one never strands initialRouteName.
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByTenant(asUserId(uid)), [uid]));
  const hasTenancy = tenancies.length > 0;
  return (
    <Tab.Navigator screenOptions={tabBarOptions} initialRouteName={defaultTab} backBehavior="initialRoute">
      <Tab.Screen name="Home" options={{ title: 'Home', tabBarIcon: HOME_ICON }}>
        {() => <HomeStackNavigator uid={uid} />}
      </Tab.Screen>
      {hasTenancy ? (
        <Tab.Screen name="Issues" options={{ title: 'Issues', tabBarIcon: ISSUES_ICON }}>
          {() => <IssuesStackNavigator uid={uid} />}
        </Tab.Screen>
      ) : null}
      <Tab.Screen name="Expenses" options={{ title: 'Expenses', tabBarIcon: EXPENSES_ICON }}>
        {() => <ExpensesStackNavigator uid={uid} />}
      </Tab.Screen>
      <Tab.Screen name="More" options={{ title: 'More', tabBarIcon: MORE_ICON }}>
        {() => <MoreStackNavigator uid={uid} canSwitch={canSwitch} onSwitchRole={onSwitchRole} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
