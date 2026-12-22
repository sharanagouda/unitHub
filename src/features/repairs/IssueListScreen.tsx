import { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { asUserId } from '@domain/ids';
import type { RepairDoc } from '@data/schemas/repair';
import { repairsByTenant, tenanciesByTenant } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import type { TenantIssuesStackParamList } from '@navigation/types';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { PhotoThumbnail } from '@ui/components/PhotoThumbnail';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { Screen } from '@ui/components/Screen';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';

type Props = NativeStackScreenProps<TenantIssuesStackParamList, 'IssueList'> & {
  uid: string;
};

/** The tenant's own reported issues, plus a direct "Report an issue" entry
 *  point for their current tenancy — the claim flow caps a tenant at one
 *  *active* tenancy at a time (any others are ended), so there's never more
 *  than one to pick between here, unlike Home's per-tenancy cards. */
export function IssueListScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const tenantUserId = useMemo(() => asUserId(uid), [uid]);
  const { data: repairs, loading, error, fromCache } = useCollection(
    useMemo(() => repairsByTenant(tenantUserId), [tenantUserId]),
  );
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByTenant(tenantUserId), [tenantUserId]));
  const activeTenancy = tenancies.find(t => t.status === 'active');
  const [viewerRepair, setViewerRepair] = useState<RepairDoc | null>(null);

  if (loading && repairs.length === 0) {
    return <CenteredMessage text="Loading issues…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load issues: ${error.message}`} />;
  }

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      {activeTenancy ? (
        <View style={{ marginBottom: theme.spacing.md }}>
          <QuickActionTile
            label="Report an issue"
            onPress={() => navigation.navigate('ReportIssue', { tenancyId: activeTenancy.id })}
          />
        </View>
      ) : null}

      {repairs.length === 0 ? (
        <EmptyState
          title="No issues reported"
          message={activeTenancy ? 'Report an issue above and track it here.' : 'You need an active tenancy to report an issue.'}
        />
      ) : (
        <ScreenScrollView bleedTop={false}>
          {repairs.map(r => (
            <ListRow
              key={r.id}
              title={r.title}
              {...(r.photoUrls[0]
                ? { leading: <PhotoThumbnail uri={r.photoUrls[0]} onPress={() => setViewerRepair(r)} /> }
                : {})}
              trailing={<Badge label={r.status === 'open' ? 'Open' : 'Completed'} tone={r.status === 'open' ? 'warning' : 'success'} />}
              onPress={() => navigation.navigate('RepairDetail', { repairId: r.id })}
            />
          ))}
        </ScreenScrollView>
      )}

      <ZoomableImageViewer
        uris={viewerRepair?.photoUrls ?? []}
        initialIndex={0}
        visible={viewerRepair !== null}
        onClose={() => setViewerRepair(null)}
      />
    </Screen>
  );
}
