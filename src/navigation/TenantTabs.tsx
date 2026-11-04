import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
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
import { useTheme } from '@ui/ThemeProvider';
import { DefaultTabToggle, useTenantDefaultTab } from '@ui/components/DefaultTabToggle';
import { Icon, type IconName } from '@ui/components/Icon';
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
function tabIcon(name: IconName) {
  return ({ color, size }: { color: string; size: number }) => <Icon name={name} size={size} color={color} />;
}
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

function MoreStackNavigator({ canSwitch, onSwitchRole }: { canSwitch: boolean; onSwitchRole: () => void }) {
  const theme = useTheme();
  return (
    <MoreStack.Navigator>
      <MoreStack.Screen name="More" options={{ title: 'More' }}>
        {props => (
          <MoreScreen
            canSwitchRole={canSwitch}
            switchRoleLabel="Switch to owner view"
            onSwitchRole={onSwitchRole}
            extraSettingsRow={
              <View style={{ gap: theme.spacing.sm }}>
                <DefaultTabSettingRow />
                <ThemedButton
                  title="Account recovery"
                  onPress={() => props.navigation.navigate('ChangeRecovery')}
                  variant="secondary"
                />
              </View>
            }
          />
        )}
      </MoreStack.Screen>
      <MoreStack.Screen name="ChangeRecovery" component={SetRecoveryScreen} options={{ title: 'Account recovery' }} />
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
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }} initialRouteName={defaultTab} backBehavior="initialRoute">
      <Tab.Screen name="Home" options={{ title: 'Home', tabBarIcon: HOME_ICON }}>
        {() => <HomeStackNavigator uid={uid} />}
      </Tab.Screen>
      <Tab.Screen name="Issues" options={{ title: 'Issues', tabBarIcon: ISSUES_ICON }}>
        {() => <IssuesStackNavigator uid={uid} />}
      </Tab.Screen>
      <Tab.Screen name="Expenses" options={{ title: 'Expenses', tabBarIcon: EXPENSES_ICON }}>
        {() => <ExpensesStackNavigator uid={uid} />}
      </Tab.Screen>
      <Tab.Screen name="More" options={{ title: 'More', tabBarIcon: MORE_ICON }}>
        {() => <MoreStackNavigator canSwitch={canSwitch} onSwitchRole={onSwitchRole} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
