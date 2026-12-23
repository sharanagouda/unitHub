import { useMemo } from 'react';
import { View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asUserId } from '@domain/ids';
import { repairsByTenant, tenanciesByTenant } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import type { TenantIssuesStackParamList } from '@navigation/types';
import { useTheme } from '@ui/ThemeProvider';
import { EmptyState } from '@ui/components/EmptyState';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { Screen } from '@ui/components/Screen';
import { RepairsListView } from './RepairsListView';
import { useT } from '@i18n';

type Props = NativeStackScreenProps<TenantIssuesStackParamList, 'IssueList'> & {
  uid: string;
};

/** The tenant's own reported issues, plus a direct "Report an issue" entry
 *  point for their current tenancy — the claim flow caps a tenant at one
 *  *active* tenancy at a time (any others are ended), so there's never more
 *  than one to pick between here, unlike Home's per-tenancy cards. */
export function IssueListScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const tenantUserId = useMemo(() => asUserId(uid), [uid]);
  const { data: repairs, loading, error, fromCache } = useCollection(
    useMemo(() => repairsByTenant(tenantUserId), [tenantUserId]),
  );
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByTenant(tenantUserId), [tenantUserId]));
  const activeTenancy = tenancies.find(tn => tn.status === 'active');

  const reportTile = activeTenancy ? (
    <View style={{ marginBottom: theme.spacing.md }}>
      <QuickActionTile label={t('issues.report')} onPress={() => navigation.navigate('ReportIssue', { tenancyId: activeTenancy.id })} />
    </View>
  ) : null;

  if (loading && repairs.length === 0) {
    return <CenteredMessage text={t('issues.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('issues.loadError', { error: error.message })} />;
  }

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />
      {repairs.length === 0 ? (
        <>
          {reportTile}
          <EmptyState
            title={t('issues.noneReported')}
            message={activeTenancy ? t('issues.noneHintActive') : t('issues.noneHintInactive')}
          />
        </>
      ) : (
        <RepairsListView
          repairs={repairs}
          viewer="tenant"
          header={reportTile}
          onOpen={repairId => navigation.navigate('RepairDetail', { repairId })}
        />
      )}
    </Screen>
  );
}
