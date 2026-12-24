import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { NotesScreen } from '@features/notes/NotesScreen';
import type { TenantExpensesStackParamList } from '@navigation/types';
import { useTheme } from '@ui/ThemeProvider';
import { SwipeTabBar } from '@ui/components/SwipeTabBar';
import { useSwipeTabs } from '@ui/hooks/useSwipeTabs';
import { useT, type StringKey } from '@i18n';
import { PersonalExpenseListScreen } from './PersonalExpenseListScreen';

type Props = NativeStackScreenProps<TenantExpensesStackParamList, 'ExpenseList'> & { uid: string };

type Section = 'expenses' | 'notes';
const SECTIONS: readonly Section[] = ['expenses', 'notes'];
const SECTION_LABEL: Record<Section, StringKey> = { expenses: 'tabs.expenses', notes: 'notes.title' };

/**
 * The tenant's Expenses tab: "Expenses | Notes", swipeable, the same way the
 * owner's tab holds "Expenses | Issues" (DECISIONS #29). Home's "See all"
 * on the Notes card opens it on Notes.
 */
export function TenantExpensesScreen(props: Props) {
  const { navigation, route, uid } = props;
  const theme = useTheme();
  const t = useT();
  const { activeTab, switchTab, pagerProps, pagerRef } = useSwipeTabs(SECTIONS, route.params?.section ?? 'expenses');

  // Each navigation brings new params, so "See all" works again after swiping back.
  const params = route.params;
  useEffect(() => {
    if (params?.section) switchTab(params.section);
  }, [params, switchTab]);

  return (
    <View style={[styles.page, { backgroundColor: theme.colors.background }]}>
      <SwipeTabBar tabs={SECTIONS} active={activeTab} label={s => t(SECTION_LABEL[s])} onSelect={switchTab} />
      <PagerView ref={pagerRef} {...pagerProps}>
        <View key="expenses" style={styles.page}>
          <PersonalExpenseListScreen {...props} />
        </View>
        <View key="notes" style={styles.page}>
          <NotesScreen navigation={navigation} uid={uid} />
        </View>
      </PagerView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
});
