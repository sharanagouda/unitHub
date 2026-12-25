import { Pressable, StyleSheet, View } from 'react-native';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { formatMoney, ZERO } from '@domain/money';
import type { PeriodLedgerRow } from '@domain/types';
import { useTheme } from '@ui/ThemeProvider';
import { Badge, type BadgeTone } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { ListRow } from '@ui/components/ListRow';
import { ThemedText } from '@ui/components/ThemedText';
import { ScreenFlatList } from '@ui/components/ScreenScrollView';
import { useT, type StringKey } from '@i18n';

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
  /** A "Remind" button on the row (WhatsApp/SMS) — RentListScreen passes it
   *  for tenancies with rent overdue or due today; undefined hides it. */
  onRemind?: (tenancyId: string) => (() => void) | undefined;
}

const STATUS_TONE: Record<'paid' | 'partial' | 'pending', BadgeTone> = {
  paid: 'success',
  partial: 'warning',
  pending: 'danger',
};
const STATUS_LABEL: Record<'paid' | 'partial' | 'pending', StringKey> = {
  paid: 'status.paid',
  partial: 'status.partial',
  pending: 'status.pending',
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
  onRemind,
}: Props) {
  const t = useT();
  const theme = useTheme();
  if (tenancies.length === 0) {
    return <EmptyState title={emptyTitle} {...(emptyMessage !== undefined ? { message: emptyMessage } : {})} />;
  }

  // Active first, ended last — a plain equality query has no guaranteed
  // order, so without this an ended tenancy could render anywhere in the
  // middle of the active ones. Stable sort: within each group, order is
  // whatever the query returned.
  const sorted = [...tenancies].sort((a, b) => Number(a.status === 'ended') - Number(b.status === 'ended'));

  return (
    <ScreenFlatList
      bleedTop={false}
      data={sorted}
      keyExtractor={tn => tn.id}
      renderItem={({ item: tn }) => {
        const base = tn.status === 'ended' ? t('status.endedTenancy') : t('status.active');
        const extra = subtitleExtra?.(tn.id);
        const location = locationLabel?.(tn.id);
        const row = statusRow?.(tn.id);
        const statusBadge = row ? <Badge label={t(STATUS_LABEL[row.status])} tone={STATUS_TONE[row.status]} /> : undefined;
        const endedBadge = tn.status === 'ended' ? <Badge label={t('status.ended')} tone="neutral" /> : undefined;
        const badges =
          statusBadge || endedBadge ? (
            <View style={styles.badges}>
              {statusBadge}
              {endedBadge}
            </View>
          ) : undefined;
        const pendingLabel =
          row && row.pendingPaise > ZERO ? t('common.amountPending', { amount: formatMoney(row.pendingPaise) }) : undefined;
        const remind = onRemind?.(tn.id);
        const trailing =
          badges || pendingLabel || remind ? (
            <View style={styles.trailing}>
              {badges}
              {pendingLabel ? <ThemedText variant="muted">{pendingLabel}</ThemedText> : null}
              {remind ? (
                <Pressable
                  onPress={remind}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('rentDue.remindName', { name: tn.tenantName })}
                  style={({ pressed }) => [styles.remind, { borderColor: theme.colors.danger, opacity: pressed ? 0.7 : 1 }]}
                >
                  <ThemedText variant="label" style={{ color: theme.colors.danger }}>
                    {t('rentDue.remind')}
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : undefined;
        const statusLine = extra ? `${base} · ${extra}` : base;
        const subtitle = location ? `${location}\n${statusLine}` : statusLine;
        return <ListRow title={tn.tenantName} subtitle={subtitle} trailing={trailing} onPress={() => onSelect(tn.id)} />;
      }}
    />
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trailing: { alignItems: 'flex-end', gap: 4 },
  remind: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 },
});
