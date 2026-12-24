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
import { RedeemCodeScreen } from '@features/tenant/RedeemCodeScreen';
import { TenantDocumentsScreen } from '@features/tenant/TenantDocumentsScreen';
import { EditNoteScreen } from '@features/notes/EditNoteScreen';
import { TenantExpensesScreen } from '@features/tenant/TenantExpensesScreen';
import { MoreScreen } from '@features/more/MoreScreen';
import { IssueListScreen } from '@features/repairs/IssueListScreen';
import { ReportIssueScreen } from '@features/repairs/ReportIssueScreen';
import { RepairDetailScreen } from '@features/repairs/RepairDetailScreen';
import { LedgerScreen } from '@features/tenancy/LedgerScreen';
import { FindHomeDetailScreen } from '@features/findHome/FindHomeDetailScreen';
import { FindHomeScreen } from '@features/findHome/FindHomeScreen';
import { asUserId } from '@domain/ids';
import { arrayUnion, updateDoc } from '@react-native-firebase/firestore';
import { liveVacancyListings, tenanciesByTenant, userDocRef } from '@data/refs';
import { todayIST } from '@domain/dates';
import { visibleListings } from '@domain/vacancyListing';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { becomeOwner } from '@lib/functions';
import { useTheme } from '@ui/ThemeProvider';
import { DefaultTabToggle, useTenantDefaultTab } from '@ui/components/DefaultTabToggle';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import type {
  TenantExpensesStackParamList,
  TenantFindHomeStackParamList,
  TenantHomeStackParamList,
  TenantIssuesStackParamList,
  TenantMoreStackParamList,
  TenantTabParamList,
} from './types';
import { useT } from '@i18n';

// Built once per icon at module scope, not inline in options — a fresh
// arrow function there on every render trips
// react/no-unstable-nested-components.
const HOME_ICON = tabIcon('home');
const ISSUES_ICON = tabIcon('issues');
const EXPENSES_ICON = tabIcon('expenses');
const MORE_ICON = tabIcon('more');
const FIND_HOME_ICON = tabIcon('findHome');

const Tab = createBottomTabNavigator<TenantTabParamList>();
const HomeStack = createNativeStackNavigator<TenantHomeStackParamList>();
const IssuesStack = createNativeStackNavigator<TenantIssuesStackParamList>();
const ExpensesStack = createNativeStackNavigator<TenantExpensesStackParamList>();
const MoreStack = createNativeStackNavigator<TenantMoreStackParamList>();
const FindHomeStack = createNativeStackNavigator<TenantFindHomeStackParamList>();

function FindHomeStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <FindHomeStack.Navigator>
      <FindHomeStack.Screen name="FindHomeList" options={{ title: t('header.findHome') }}>
        {props => (
          <FindHomeScreen
            uid={uid}
            onOpen={l => props.navigation.navigate('FindHomeDetail', { listingId: l.id, title: l.title })}
          />
        )}
      </FindHomeStack.Screen>
      <FindHomeStack.Screen name="FindHomeDetail" options={({ route }) => ({ title: route.params.title })}>
        {props => (
          <FindHomeDetailScreen uid={uid} listingId={props.route.params.listingId} onDone={() => props.navigation.goBack()} />
        )}
      </FindHomeStack.Screen>
    </FindHomeStack.Navigator>
  );
}

function HomeStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <HomeStack.Navigator>
      <HomeStack.Screen name="TenantHome" options={{ title: t('header.home') }}>
        {props => <TenantHomeScreen {...props} uid={uid} />}
      </HomeStack.Screen>
      <HomeStack.Screen name="Ledger" component={LedgerScreen} options={{ title: t('header.ledger') }} />
      <HomeStack.Screen name="RedeemCode" component={RedeemCodeScreen} options={{ title: t('header.linkProperty') }} />
      <HomeStack.Screen name="TenantDocuments" component={TenantDocumentsScreen} options={{ title: t('docs.title') }} />
    </HomeStack.Navigator>
  );
}

function IssuesStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <IssuesStack.Navigator>
      <IssuesStack.Screen name="IssueList" options={{ title: t('header.issues') }}>
        {props => <IssueListScreen {...props} uid={uid} />}
      </IssuesStack.Screen>
      <IssuesStack.Screen name="ReportIssue" component={ReportIssueScreen} options={{ title: t('header.reportIssue') }} />
      <IssuesStack.Screen name="RepairDetail" options={{ title: t('header.issue') }}>
        {props => <RepairDetailScreen {...props} uid={uid} />}
      </IssuesStack.Screen>
    </IssuesStack.Navigator>
  );
}

function ExpensesStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <ExpensesStack.Navigator>
      <ExpensesStack.Screen name="ExpenseList" options={{ title: t('header.expenses'), headerShown: false }}>
        {props => <TenantExpensesScreen {...props} uid={uid} />}
      </ExpensesStack.Screen>
      <ExpensesStack.Screen name="AddExpense" component={AddPersonalExpenseScreen} options={{ title: t('header.addExpense') }} />
      <ExpensesStack.Screen
        name="EditNote"
        options={({ route }) => ({ title: route.params.noteId ? t('notes.editTitle') : t('notes.newTitle') })}
      >
        {props => <EditNoteScreen {...props} uid={uid} />}
      </ExpensesStack.Screen>
    </ExpensesStack.Navigator>
  );
}

function DefaultTabSettingRow() {
  const theme = useTheme();
  const t = useT();
  return (
    <View style={[styles.settingRow, { paddingVertical: theme.spacing.md }]}>
      <ThemedText variant="body">{t('more.defaultTab')}</ThemedText>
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
  const t = useT();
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
      setError(err instanceof Error ? err.message : t('more.doError'));
      setSaving(false);
    }
    // No `finally`: on success, `canSwitch` flips and this row unmounts.
  }

  function handlePress() {
    if (!hasRecovery) {
      onSetUpRecovery();
      return;
    }
    Alert.alert(t('more.becomeOwnerTitle'), t('more.becomeOwnerBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.continue'), onPress: doBecomeOwner },
    ]);
  }

  return (
    <View>
      <ThemedButton
        title={saving ? t('auth.settingUp') : t('more.becomeOwner')}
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
  const t = useT();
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
      setError(err instanceof Error ? err.message : t('more.doError'));
      setSaving(false);
    }
    // No `finally`: on success the owner tabs replace this screen.
  }

  return (
    <View>
      <ThemedButton
        title={saving ? t('auth.settingUp') : t('more.alsoOwner')}
        onPress={() =>
          Alert.alert(
            t('more.alsoOwnerTitle'),
            t('more.alsoOwnerBody'),
            [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('common.continue'), onPress: addOwnerRole },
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
  const t = useT();
  return (
    <MoreStack.Navigator>
      <MoreStack.Screen name="MoreHome" options={{ title: t('header.more'), headerShown: false }}>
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
                      title={t('header.recovery')}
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
      <MoreStack.Screen name="ChangeRecovery" component={SetRecoveryScreen} options={{ title: t('header.recovery') }} />
      <MoreStack.Screen name="BecomeOwner" options={{ title: t('header.becomeOwner') }}>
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
  const t = useT();
  // Issues are reported against a tenancy — no tab until the tenant has
  // linked one with an invite code (ended ones count: past issues stay
  // viewable). The default tab is only ever Home or Expenses, so hiding
  // this one never strands initialRouteName.
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByTenant(asUserId(uid)), [uid]));
  const hasTenancy = tenancies.length > 0;
  // Find a home only while there's a house to show this tenant — the same
  // query and filter as FindHomeScreen, so Firestore shares one listener.
  // Never the default tab (Home or Expenses), so hiding it strands nothing.
  const today = todayIST();
  const { data: listings } = useCollection(useMemo(() => liveVacancyListings(today), [today]));
  const hasListings = useMemo(() => visibleListings(listings, { today, viewerId: uid }).length > 0, [listings, today, uid]);
  return (
    <Tab.Navigator screenOptions={tabBarOptions} initialRouteName={defaultTab} backBehavior="initialRoute">
      <Tab.Screen name="Home" options={{ title: t('tabs.home'), tabBarIcon: HOME_ICON }}>
        {() => <HomeStackNavigator uid={uid} />}
      </Tab.Screen>
      {hasTenancy ? (
        <Tab.Screen name="Issues" options={{ title: t('tabs.issues'), tabBarIcon: ISSUES_ICON }}>
          {() => <IssuesStackNavigator uid={uid} />}
        </Tab.Screen>
      ) : null}
      <Tab.Screen name="Expenses" options={{ title: t('tabs.expenses'), tabBarIcon: EXPENSES_ICON }}>
        {() => <ExpensesStackNavigator uid={uid} />}
      </Tab.Screen>
      {hasListings ? (
        <Tab.Screen name="FindHome" options={{ title: t('tabs.findHome'), tabBarIcon: FIND_HOME_ICON }}>
          {() => <FindHomeStackNavigator uid={uid} />}
        </Tab.Screen>
      ) : null}
      <Tab.Screen name="More" options={{ title: t('tabs.more'), tabBarIcon: MORE_ICON }}>
        {() => <MoreStackNavigator uid={uid} canSwitch={canSwitch} onSwitchRole={onSwitchRole} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
