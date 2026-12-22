import { StyleSheet, View } from 'react-native';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { formatINR, ZERO } from '@domain/money';
import type { PeriodLedgerRow } from '@domain/types';
import { Badge, type BadgeTone } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { ThemedText } from '@ui/components/ThemedText';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';

interface Props {
  tenancies: readonly TenancyDoc[];
  onSelect: (tenancyId: string) => void;
  emptyTitle: string;
  emptyMessage?: string;
  /** Appended after the Active/Ended subtitle, e.g. "Last paid 5 Oct 2026" —
   *  only RentListScreen supplies this today (it has payments fetched
   *  already); every other caller is unaffected by omitting it. */
  subtitleExtra?: (tenancyId: string) => string | undefined;
  /** "Shanti Residency · Ground Floor · Unit 12 · 2 BHK" — a dedicated first
   *  subtitle line identifying *where* this tenancy is, so two rows with the
   *  same tenant name (a different unit, or a different property entirely)
   *  never read as the same row. Only RentListScreen supplies this today —
   *  it's the only caller spanning every property at once; every other
   *  caller already scopes to one tenancy or one property's own view. */
  locationLabel?: (tenancyId: string) => string | undefined;
  /** This month's ledger row for a tenancy — status (for the colored
   *  Badge) and pendingPaise (so a Pending/Partial row shows the amount
   *  still owed right on the list, instead of making the viewer open the
   *  tenancy to find out). Only RentListScreen supplies this — it already
   *  computes this for its own filter chips; TenantHomeScreen's call has
   *  no "current month, across tenancies" concept to pass. */
  statusRow?: (tenancyId: string) => PeriodLedgerRow | undefined;
}

const STATUS_TONE: Record<'paid' | 'partial' | 'pending', BadgeTone> = {
  paid: 'success',
  partial: 'warning',
  pending: 'danger',
};
const STATUS_LABEL: Record<'paid' | 'partial' | 'pending', string> = {
  paid: 'Paid',
  partial: 'Partial',
  pending: 'Pending',
};

/**
 * Presentational — no Firestore awareness. Shared by the owner's tenancy
 * list and the tenant's 2+ tenancy switcher (docs/tenant-claim.md's "one
 * phone, two units" case). Shows active *and* ended tenancies — the
 * ~12-month HRA retention (docs/DECISIONS.md #10) means an ended one is
 * still worth seeing, just tagged.
 */
export function TenancyListView({
  tenancies,
  onSelect,
  emptyTitle,
  emptyMessage,
  subtitleExtra,
  locationLabel,
  statusRow,
}: Props) {
  if (tenancies.length === 0) {
    return <EmptyState title={emptyTitle} {...(emptyMessage !== undefined ? { message: emptyMessage } : {})} />;
  }

  // Active first, ended last — a plain equality query has no guaranteed
  // order, so without this an ended tenancy could render anywhere in the
  // middle of the active ones. Stable sort: within each group, order is
  // whatever the query returned.
  const sorted = [...tenancies].sort((a, b) => Number(a.status === 'ended') - Number(b.status === 'ended'));

  return (
    <ScreenScrollView bleedTop={false}>
      {sorted.map(t => {
        const base = t.status === 'ended' ? 'Ended tenancy' : 'Active';
        const extra = subtitleExtra?.(t.id);
        const location = locationLabel?.(t.id);
        const row = statusRow?.(t.id);
        const statusBadge = row ? <Badge label={STATUS_LABEL[row.status]} tone={STATUS_TONE[row.status]} /> : undefined;
        const endedBadge = t.status === 'ended' ? <Badge label="Ended" tone="neutral" /> : undefined;
        const badges =
          statusBadge || endedBadge ? (
            <View style={styles.badges}>
              {statusBadge}
              {endedBadge}
            </View>
          ) : undefined;
        const pendingLabel = row && row.pendingPaise > ZERO ? `${formatINR(row.pendingPaise)} pending` : undefined;
        const trailing =
          badges || pendingLabel ? (
            <View style={styles.trailing}>
              {badges}
              {pendingLabel ? <ThemedText variant="muted">{pendingLabel}</ThemedText> : null}
            </View>
          ) : undefined;
        const statusLine = extra ? `${base} · ${extra}` : base;
        const subtitle = location ? `${location}\n${statusLine}` : statusLine;
        return (
          <ListRow
            key={t.id}
            title={t.tenantName}
            subtitle={subtitle}
            trailing={trailing}
            onPress={() => onSelect(t.id)}
          />
        );
      })}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trailing: { alignItems: 'flex-end', gap: 4 },
});
