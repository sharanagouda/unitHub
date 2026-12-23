import { useMemo } from 'react';
import { asUserId } from '@domain/ids';
import { tenanciesByOwner, userDocRef } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { tabIcon, useTabBarOptions } from './tabBar';
import { View } from 'react-native';
import { FREE_PLAN_MODE } from '@lib/plan';
import { SetRecoveryScreen } from '@features/auth/SetRecoveryScreen';
import { ShareVacancyScreen } from '@features/units/ShareVacancyScreen';
import { EmailAccountScreen } from '@features/auth/EmailAccountScreen';
import { updateDoc } from '@react-native-firebase/firestore';
import { authInstance } from '@lib/auth';
import { AddExpenseScreen } from '@features/expenses/AddExpenseScreen';
import { ExpenseListScreen } from '@features/expenses/ExpenseListScreen';
import { OwnerHomeScreen } from '@features/owner/OwnerHomeScreen';
import { RecordPaymentScreen } from '@features/owner/RecordPaymentScreen';
import { RentListScreen } from '@features/owner/RentListScreen';
import { ExportRentScreen } from '@features/owner/ExportRentScreen';
import { MoreScreen } from '@features/more/MoreScreen';
import { AddMyRentalScreen } from '@features/myRent/AddMyRentalScreen';
import { MyRentalScreen } from '@features/myRent/MyRentalScreen';
import { MyRentalsScreen } from '@features/myRent/MyRentalsScreen';
import { RecordMyRentPaymentScreen } from '@features/myRent/RecordMyRentPaymentScreen';
import { RedeemCodeScreen } from '@features/tenant/RedeemCodeScreen';
import { AddFloorScreen } from '@features/units/AddFloorScreen';
import { AddPropertyScreen } from '@features/units/AddPropertyScreen';
import { AddTenantScreen } from '@features/units/AddTenantScreen';
import { AddUnitScreen } from '@features/units/AddUnitScreen';
import { RepairDetailScreen } from '@features/repairs/RepairDetailScreen';
import { NoticesScreen } from '@features/owner/NoticesScreen';
import { AddRentChangeScreen } from '@features/tenancy/AddRentChangeScreen';
import { ChargesScreen } from '@features/tenancy/ChargesScreen';
import { LedgerView } from '@features/tenancy/LedgerScreen';
import { MoveOutScreen } from '@features/tenancy/MoveOutScreen';
import { TenantLinksScreen } from '@features/tenancy/TenantLinksScreen';
import { VoidPaymentScreen } from '@features/tenancy/VoidPaymentScreen';
import { EditTenantScreen } from '@features/units/EditTenantScreen';
import { useTheme } from '@ui/ThemeProvider';
import { ThemedButton } from '@ui/components/ThemedButton';
import type {
  OwnerExpensesStackParamList,
  OwnerHomeStackParamList,
  OwnerMoreStackParamList,
  OwnerRentStackParamList,
  OwnerTabParamList,
} from './types';
import { useT } from '@i18n';

// Built once per icon at module scope, not inline in options — a fresh
// arrow function there on every render trips
// react/no-unstable-nested-components.
const HOME_ICON = tabIcon('home');
const RENT_ICON = tabIcon('rent');
const EXPENSES_ICON = tabIcon('expenses');
const MORE_ICON = tabIcon('more');

const Tab = createBottomTabNavigator<OwnerTabParamList>();
const HomeStack = createNativeStackNavigator<OwnerHomeStackParamList>();
const RentStack = createNativeStackNavigator<OwnerRentStackParamList>();
const ExpensesStack = createNativeStackNavigator<OwnerExpensesStackParamList>();
const MoreStack = createNativeStackNavigator<OwnerMoreStackParamList>();

// Home and Units are one tab/stack now — the Dashboard itself handles
// zero/one/many-property branching (see OwnerHomeScreen), so every route
// the old, now-deleted Units tab had lives here too.
/** LedgerView's actions that go through a callable (endTenancy,
 *  voidPayment) — shared by both stacks that host a Ledger. */
function ledgerCallableActions(
  navigation: { navigate: (screen: 'MoveOut' | 'VoidPayment', params: { tenancyId: string } | { paymentId: string }) => void },
  tenancyId: string,
) {
  return {
    onMoveOut: () => navigation.navigate('MoveOut', { tenancyId }),
    onVoidPayment: (paymentId: string) => navigation.navigate('VoidPayment', { paymentId }),
  };
}

function HomeStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <HomeStack.Navigator>
      <HomeStack.Screen name="Dashboard" options={{ title: t('header.dashboard'), headerShown: false }}>
        {props => <OwnerHomeScreen {...props} uid={uid} />}
      </HomeStack.Screen>
      <HomeStack.Screen name="RepairDetail" options={{ title: t('header.issue') }}>
        {props => <RepairDetailScreen {...props} uid={uid} />}
      </HomeStack.Screen>
      <HomeStack.Screen name="AddProperty" component={AddPropertyScreen} options={{ title: t('header.addProperty') }} />
      <HomeStack.Screen name="AddFloor" component={AddFloorScreen} options={{ title: t('header.addFloor') }} />
      <HomeStack.Screen name="AddUnit" component={AddUnitScreen} options={{ title: t('header.addUnit') }} />
      <HomeStack.Screen name="AddTenant" component={AddTenantScreen} options={{ title: t('header.addTenant') }} />
      <HomeStack.Screen name="ShareVacancy" options={{ title: t('header.shareVacancy') }}>
        {props => <ShareVacancyScreen route={props.route} uid={uid} />}
      </HomeStack.Screen>
      <HomeStack.Screen name="Ledger" options={{ title: t('header.ledger') }}>
        {props => (
          <LedgerView
            tenancyId={props.route.params.tenancyId}
            onRecordPayment={() => props.navigation.navigate('RecordPayment', { tenancyId: props.route.params.tenancyId })}
            // Move-out and voiding: callables, or direct writes on the free plan (lib/freePlanActions).
            {...ledgerCallableActions(props.navigation, props.route.params.tenancyId)}
            onEditTenant={() => props.navigation.navigate('EditTenant', { tenancyId: props.route.params.tenancyId })}
            onAddRentChange={() => props.navigation.navigate('AddRentChange', { tenancyId: props.route.params.tenancyId })}
            onEditCharges={monthKey =>
              props.navigation.navigate('TenancyCharges', {
                tenancyId: props.route.params.tenancyId,
                ...(monthKey ? { monthKey } : {}),
              })
            }
          />
        )}
      </HomeStack.Screen>
      <HomeStack.Screen name="RecordPayment" component={RecordPaymentScreen} options={{ title: t('header.recordPayment') }} />
      <HomeStack.Screen name="MoveOut" component={MoveOutScreen} options={{ title: t('header.moveOut') }} />
      <HomeStack.Screen name="EditTenant" component={EditTenantScreen} options={{ title: t('header.editTenant') }} />
      <HomeStack.Screen name="AddRentChange" component={AddRentChangeScreen} options={{ title: t('header.changeRent') }} />
      <HomeStack.Screen name="TenancyCharges" component={ChargesScreen} options={{ title: t('header.charges') }} />
      <HomeStack.Screen name="VoidPayment" component={VoidPaymentScreen} options={{ title: t('header.voidPayment') }} />
      {/* Also registered on the Expenses tab — reached from here too via
          the Dashboard's "Add Repair" quick action, same precedent as
          Ledger/RecordPayment/MoveOut already living on more than one
          stack. */}
      <HomeStack.Screen name="AddExpense" component={AddExpenseScreen} options={{ title: t('header.addExpense') }} />
      <HomeStack.Screen name="Notices" options={{ title: t('notices.title') }}>
        {props => <NoticesScreen route={props.route} uid={uid} />}
      </HomeStack.Screen>
    </HomeStack.Navigator>
  );
}

function RentStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <RentStack.Navigator>
      <RentStack.Screen name="RentList" options={{ title: t('header.rent') }}>
        {props => <RentListScreen {...props} uid={uid} />}
      </RentStack.Screen>
      <RentStack.Screen name="ExportRent" options={{ title: t('header.export') }}>
        {() => <ExportRentScreen uid={uid} />}
      </RentStack.Screen>
      <RentStack.Screen name="Ledger" options={{ title: t('header.ledger') }}>
        {props => (
          <LedgerView
            tenancyId={props.route.params.tenancyId}
            onRecordPayment={() => props.navigation.navigate('RecordPayment', { tenancyId: props.route.params.tenancyId })}
            // Move-out and voiding: callables, or direct writes on the free plan (lib/freePlanActions).
            {...ledgerCallableActions(props.navigation, props.route.params.tenancyId)}
            onEditTenant={() => props.navigation.navigate('EditTenant', { tenancyId: props.route.params.tenancyId })}
            onAddRentChange={() => props.navigation.navigate('AddRentChange', { tenancyId: props.route.params.tenancyId })}
            onEditCharges={monthKey =>
              props.navigation.navigate('TenancyCharges', {
                tenancyId: props.route.params.tenancyId,
                ...(monthKey ? { monthKey } : {}),
              })
            }
          />
        )}
      </RentStack.Screen>
      <RentStack.Screen name="RecordPayment" component={RecordPaymentScreen} options={{ title: t('header.recordPayment') }} />
      <RentStack.Screen name="MoveOut" component={MoveOutScreen} options={{ title: t('header.moveOut') }} />
      <RentStack.Screen name="EditTenant" component={EditTenantScreen} options={{ title: t('header.editTenant') }} />
      <RentStack.Screen name="AddRentChange" component={AddRentChangeScreen} options={{ title: t('header.changeRent') }} />
      <RentStack.Screen name="TenancyCharges" component={ChargesScreen} options={{ title: t('header.charges') }} />
      <RentStack.Screen name="VoidPayment" component={VoidPaymentScreen} options={{ title: t('header.voidPayment') }} />
    </RentStack.Navigator>
  );
}

function ExpensesStackNavigator({ uid }: { uid: string }) {
  const t = useT();
  return (
    <ExpensesStack.Navigator>
      <ExpensesStack.Screen name="ExpenseList" options={{ title: t('header.expenses'), headerShown: false }}>
        {props => <ExpenseListScreen {...props} uid={uid} />}
      </ExpensesStack.Screen>
      <ExpensesStack.Screen name="AddExpense" component={AddExpenseScreen} options={{ title: t('header.addExpense') }} />
      <ExpensesStack.Screen name="RepairDetail" options={{ title: t('header.issue') }}>
        {props => <RepairDetailScreen {...props} uid={uid} />}
      </ExpensesStack.Screen>
    </ExpensesStack.Navigator>
  );
}

function MoreStackNavigator({ uid, canSwitch, onSwitchRole }: { uid: string; canSwitch: boolean; onSwitchRole: () => void }) {
  const t = useT();
  const theme = useTheme();
  return (
    <MoreStack.Navigator>
      <MoreStack.Screen name="MoreHome" options={{ title: t('header.more'), headerShown: false }}>
        {props => (
          <MoreScreen
            currentView="owner"
            canSwitchRole={canSwitch}
            onSwitchRole={onSwitchRole}
            extraSettingsRow={
              <View style={{ gap: theme.spacing.sm }}>
                {/* Works on the free plan — private records, no callable. */}
                <ThemedButton
                  title={t('header.rentIPay')}
                  onPress={() => props.navigation.navigate('MyRentals')}
                  variant="secondary"
                />
                {/* Invite codes work on both plans (DECISIONS #24). */}
                <ThemedButton
                  title={t('header.inviteCodes')}
                  onPress={() => props.navigation.navigate('TenantLinks')}
                  variant="secondary"
                />
                {canSwitch ? null : (
                  <ThemedButton
                    title={t('header.alsoTenant')}
                    onPress={() => props.navigation.navigate('RedeemCode')}
                    variant="secondary"
                  />
                )}
                {/* PIN recovery is a callable; free-plan owners already
                    sign in with email — nothing to show there. */}
                {FREE_PLAN_MODE ? null : (
                  <>
                    <ThemedButton
                      title={t('header.recovery')}
                      onPress={() => props.navigation.navigate('ChangeRecovery')}
                      variant="secondary"
                    />
                    {/* Email is the second way back in (Recover → "Use email
                        instead"); offered until one is attached. */}
                    {authInstance().currentUser?.email ? null : (
                      <ThemedButton
                        title={t('header.addEmail')}
                        onPress={() => props.navigation.navigate('AddSignInEmail')}
                        variant="secondary"
                      />
                    )}
                  </>
                )}
              </View>
            }
          />
        )}
      </MoreStack.Screen>
      <MoreStack.Screen name="TenantLinks" options={{ title: t('header.inviteCodes') }}>
        {() => <TenantLinksScreen uid={uid} />}
      </MoreStack.Screen>
      <MoreStack.Screen name="ChangeRecovery" component={SetRecoveryScreen} options={{ title: t('header.recovery') }} />
      <MoreStack.Screen name="AddSignInEmail" options={{ headerShown: false }}>
        {props => (
          <EmailAccountScreen
            mode="secure"
            onBack={() => props.navigation.goBack()}
            onAttached={async email => {
              await updateDoc(userDocRef(asUserId(uid)), { email });
              props.navigation.goBack();
            }}
          />
        )}
      </MoreStack.Screen>
      <MoreStack.Screen name="RedeemCode" component={RedeemCodeScreen} options={{ title: t('header.linkProperty') }} />
      <MoreStack.Screen name="MyRentals" options={{ title: t('header.rentIPay') }}>
        {props => <MyRentalsScreen uid={uid} navigation={props.navigation} />}
      </MoreStack.Screen>
      <MoreStack.Screen name="MyRental" options={{ title: t('header.myRental') }}>
        {props => <MyRentalScreen uid={uid} rentalId={props.route.params.rentalId} navigation={props.navigation} />}
      </MoreStack.Screen>
      <MoreStack.Screen
        name="AddMyRental"
        options={({ route }) => ({ title: route.params?.rentalId ? t('header.editRental') : t('header.addRental') })}
      >
        {props => (
          <AddMyRentalScreen
            uid={uid}
            navigation={{ goBack: props.navigation.goBack, popToTop: () => props.navigation.popTo('MyRentals') }}
            {...(props.route.params?.rentalId ? { rentalId: props.route.params.rentalId } : {})}
          />
        )}
      </MoreStack.Screen>
      <MoreStack.Screen name="RecordMyRentPayment" options={{ title: t('header.recordPayment') }}>
        {props => <RecordMyRentPaymentScreen uid={uid} rentalId={props.route.params.rentalId} navigation={props.navigation} />}
      </MoreStack.Screen>
    </MoreStack.Navigator>
  );
}

interface Props {
  uid: string;
  canSwitch: boolean;
  onSwitchRole: () => void;
}

export function OwnerTabs({ uid, canSwitch, onSwitchRole }: Props) {
  // backBehavior="initialRoute": the Android hardware back button always
  // returns to Home first from any other tab, then exits on a second
  // press — the default "history" behavior instead jumps to whichever tab
  // was last visited, which reads as random rather than "back".
  const tabBarOptions = useTabBarOptions();
  const t = useT();
  // The Rent tab is pointless with no tenants — it appears with the first
  // tenancy (ended ones count: their rent history still lives there).
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByOwner(asUserId(uid)), [uid]));
  const hasTenancies = tenancies.length > 0;
  return (
    <Tab.Navigator screenOptions={tabBarOptions} backBehavior="initialRoute">
      <Tab.Screen name="Home" options={{ title: t('tabs.home'), tabBarIcon: HOME_ICON }}>
        {() => <HomeStackNavigator uid={uid} />}
      </Tab.Screen>
      {hasTenancies ? (
        <Tab.Screen name="Rent" options={{ title: t('tabs.rent'), tabBarIcon: RENT_ICON }}>
          {() => <RentStackNavigator uid={uid} />}
        </Tab.Screen>
      ) : null}
      <Tab.Screen name="Expenses" options={{ title: t('tabs.expenses'), tabBarIcon: EXPENSES_ICON }}>
        {() => <ExpensesStackNavigator uid={uid} />}
      </Tab.Screen>
      <Tab.Screen name="More" options={{ title: t('tabs.more'), tabBarIcon: MORE_ICON }}>
        {() => <MoreStackNavigator uid={uid} canSwitch={canSwitch} onSwitchRole={onSwitchRole} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
