import { useMemo } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { asUserId } from '@domain/ids';
import { formatCalendarDate, periodKeyLabel, todayIST, type CalendarDate, type PeriodKey } from '@domain/dates';
import { collectiblePeriods, collectingPeriodKey, effectiveDueDate, tenancyCollection } from '@domain/rent/collection';
import { computeLedger } from '@domain/rent/ledger';
import { dueMonthsFromLedger, formatRentRecordText, onTimeRecord, type OnTimeRecord } from '@domain/rent/onTime';
import { withGeneratedPeriods } from '@domain/rent/reminders';
import { formatMoney, ZERO, type Paise } from '@domain/money';
import { tenancyRentRow } from '@domain/rent/status';
import { tenantOwed } from '@domain/rent/monthSummary';
import type { PeriodLedgerRow } from '@domain/types';
import {
  floorDocRef,
  rentPaymentsByTenant,
  rentPeriodsByTenant,
  repairsByTenant,
  tenanciesByTenant,
  unitDocRef,
  userDocRef,
} from '@data/refs';
import type { RepairDoc } from '@data/schemas/repair';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { formatIndianPhone } from '@lib/authErrors';
import { promptCallOrShare } from '@lib/phoneActions';
import { openUpiPay } from '@lib/upiPay';
import { useRentWidget } from '@lib/rentWidget';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { QuickActionTile } from '@ui/components/QuickActionTile';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { Badge, type BadgeTone } from '@ui/components/Badge';
import { NoticesCard } from './NoticesCard';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { useT, type StringKey, onTimeText } from '@i18n';

const STATUS_TONE: Record<'paid' | 'partial' | 'pending', BadgeTone> = {
  paid: 'success',
  partial: 'warning',
  pending: 'danger',
};
const STATUS_LABEL: Record<'paid' | 'partial' | 'pending', StringKey> = {
  paid: 'tenantHome.paid',
  partial: 'tenantHome.partial',
  pending: 'tenantHome.pending',
};

// Loose on purpose, same precedent as OwnerHomeScreen's DashboardNav: this
// screen's own stack has no Issues route, so "Report New Issue" crosses
// into the sibling Issues tab — React Navigation resolves a route name it
// can't find locally by asking the parent navigator automatically.
type TenantHomeNav = {
  navigate: {
    (screen: 'Ledger', params: { tenancyId: string }): void;
    (screen: 'Issues', params: { screen: 'ReportIssue'; params: { tenancyId: string } }): void;
    (screen: 'RedeemCode'): void;
    (screen: 'TenantDocuments', params: { tenancyId: string; ownerId: string }): void;
  };
};

interface Props {
  navigation: TenantHomeNav;
  uid: string;
}

/** One tenancy at a glance: who, where (floor + BHK), how much, since when,
 *  this month's Paid/Partial/Pending status (computed live via
 *  `tenancyRentRow` so this can never drift from what the Ledger itself
 *  shows — see @domain/rent/status.ts's own doc comment), the pending
 *  amount and next due date if any, when it was last paid, quick entry
 *  points into the Ledger (Receipts / Rent History both open the same
 *  screen — there's one place that already holds both), and a Maintenance
 *  section for the tenancy's most recent reported issue. Reporting a new
 *  issue is offered only on an active tenancy, matching IssueListScreen's
 *  own rule. */
function TenancySummaryCard({
  tenancy,
  row,
  owed,
  lastPaid,
  latestRepair,
  record,
  onViewRent,
  onViewDocuments,
  onReportIssue,
}: {
  tenancy: TenancyDoc;
  row: PeriodLedgerRow | undefined;
  /** All rent due and unpaid so far, with the latest such month — for "Pay by UPI". */
  owed: { amountPaise: Paise; monthKey: PeriodKey } | undefined;
  lastPaid: CalendarDate | undefined;
  latestRepair: RepairDoc | undefined;
  record: OnTimeRecord;
  onViewRent: () => void;
  onViewDocuments: () => void;
  onReportIssue: () => void;
}) {
  const theme = useTheme();
  const t = useT();
  const currentRent = tenancy.rentRevisions.at(-1)?.rentPaise;

  const { data: unit } = useDoc(useMemo(() => unitDocRef(tenancy.unitId), [tenancy.unitId]));
  const { data: floor } = useDoc(useMemo(() => (unit?.floorId ? floorDocRef(unit.floorId) : null), [unit?.floorId]));
  const floorBhkLine = [floor?.label, unit?.bhkType].filter((s): s is string => s !== undefined).join(' • ');

  // Additive-only, same precedent as LedgerScreen's own ownerUser fetch:
  // lets a tenant call/share their landlord's number right from this
  // summary card, without having to drill into Rent History first.
  const { data: ownerUser } = useDoc(useMemo(() => userDocRef(tenancy.ownerId), [tenancy.ownerId]));
  // A tenant can't read the owner's user doc, so the tenancy's copy is what
  // actually shows (DECISIONS #30); the user doc only for a dual-role
  // account looking at its own tenancy.
  const ownerPhone = ownerUser?.phone ?? (tenancy.ownerPhone || undefined);
  const ownerName = ownerUser?.name ?? (tenancy.ownerName || undefined);
  const upiId = tenancy.ownerUpiId || undefined;

  // On-time record (@domain/rent/onTime), shareable as a rent reference for
  // a future landlord — the payments were recorded by this landlord.
  const recordLine = onTimeText(t, record);
  function shareRecord() {
    const message = formatRentRecordText({
      tenantName: tenancy.tenantName,
      ...(ownerName ? { ownerName } : {}),
      moveInDate: tenancy.moveInDate,
      moveOutDate: tenancy.moveOutDate,
      rentPaise: currentRent ?? ZERO,
      record,
      generatedOn: todayIST(),
    });
    Share.share({ message }).catch(() => {});
  }

  return (
    <Card>
      <View style={styles.headerRow}>
        <ThemedText variant="subtitle">{tenancy.tenantName}</ThemedText>
        <View style={styles.badges}>
          {row ? <Badge label={t(STATUS_LABEL[row.status])} tone={STATUS_TONE[row.status]} /> : null}
          {tenancy.status === 'ended' ? <Badge label={t('tenantHome.ended')} tone="neutral" /> : null}
        </View>
      </View>
      {floorBhkLine ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {floorBhkLine}
        </ThemedText>
      ) : null}
      {currentRent !== undefined ? (
        <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
          {t('tenantHome.perMonth', { amount: formatMoney(currentRent) })}
        </ThemedText>
      ) : null}
      <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
        {t('tenantHome.movedIn', { date: formatCalendarDate(tenancy.moveInDate) })}
      </ThemedText>
      {ownerPhone !== undefined ? (
        <View style={{ marginTop: theme.spacing.xs }}>
          <ThemedText variant="muted">{tenancy.status === 'ended' ? t('tenantHome.previousOwner') : t('tenantHome.owner')}</ThemedText>
          <Pressable onPress={() => promptCallOrShare(ownerPhone, ownerName)} hitSlop={8}>
            <ThemedText variant="body" style={{ color: theme.colors.primary }}>
              {`${ownerName || t('tenantHome.owner')} · ${ownerPhone}`}
            </ThemedText>
          </Pressable>
        </View>
      ) : null}
      {row && row.pendingPaise > ZERO ? (
        <>
          <ThemedText variant="body" style={{ marginTop: theme.spacing.xs, color: theme.colors.danger }}>
            {t('tenantHome.pendingAmount', { amount: formatMoney(row.pendingPaise) })}
          </ThemedText>
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {t('tenantHome.nextDue', {
              date: formatCalendarDate(effectiveDueDate(row.period.dueDate, tenancyCollection(tenancy))),
            })}
          </ThemedText>
        </>
      ) : null}
      {/* Everything owed, not just this month — only when the owner has added a UPI ID (More → UPI ID). */}
      {upiId && owed && tenancy.status === 'active' ? (
        <View style={{ marginTop: theme.spacing.sm }}>
          <ThemedButton
            title={t('upi.pay', { amount: formatMoney(owed.amountPaise) })}
            onPress={() =>
              openUpiPay({
                upiId,
                ...(ownerName ? { payeeName: ownerName } : {}),
                amountPaise: owed.amountPaise,
                note: t('upi.note', { month: periodKeyLabel(owed.monthKey) }),
              }, ownerPhone ? formatIndianPhone(ownerPhone) : undefined)
            }
          />
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {t('upi.hint')}
          </ThemedText>
        </View>
      ) : null}
      {lastPaid ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {t('tenantHome.lastPaid', { date: formatCalendarDate(lastPaid) })}
        </ThemedText>
      ) : null}
      {recordLine ? (
        <View style={[styles.recordRow, { marginTop: theme.spacing.sm }]}>
          <ThemedText variant="body" style={styles.recordText}>
            {`${record.streak >= 3 ? '🔥 ' : ''}${recordLine}`}
          </ThemedText>
          <Pressable onPress={shareRecord} hitSlop={8} accessibilityRole="button">
            <ThemedText variant="label" style={{ color: theme.colors.primary }}>
              {t('common.share')}
            </ThemedText>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.quickRow, { gap: theme.spacing.sm, marginTop: theme.spacing.md }]}>
        {/* Documents are deleted at move-out, so only an active tenancy has
            any. Receipts live in Rent History, the screen this used to open. */}
        {tenancy.status === 'active' ? (
          <View style={styles.quickCol}>
            <QuickActionTile label={t('docs.title')} onPress={onViewDocuments} />
          </View>
        ) : null}
        <View style={styles.quickCol}>
          <QuickActionTile label={t('tenantHome.rentHistory')} onPress={onViewRent} />
        </View>
      </View>

      {tenancy.status === 'active' ? (
        <>
          <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
            {t('tenantHome.maintenance')}
          </ThemedText>
          {latestRepair ? (
            <View style={[styles.headerRow, { marginBottom: theme.spacing.sm }]}>
              <ThemedText variant="body">{latestRepair.title}</ThemedText>
              <Badge
                label={latestRepair.status === 'open' ? t('tenantHome.open') : t('tenantHome.completed')}
                tone={latestRepair.status === 'open' ? 'warning' : 'success'}
              />
            </View>
          ) : null}
          <QuickActionTile label={t('tenantHome.reportIssue')} onPress={onReportIssue} />
        </>
      ) : null}
    </Card>
  );
}

/**
 * A slim summary of the tenant's tenancy/ies — docs/tenant-claim.md's "one
 * phone, two units" case shows up here as one card per tenancy. Sign out /
 * switch role / theme live on More.
 */
export function TenantHomeScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const tenantId = useMemo(() => asUserId(uid), [uid]);
  const query = useMemo(() => tenanciesByTenant(tenantId), [tenantId]);
  const { data: tenancies, loading, error, fromCache } = useCollection(query);
  const { data: periods } = useCollection(useMemo(() => rentPeriodsByTenant(tenantId), [tenantId]));
  const { data: payments } = useCollection(useMemo(() => rentPaymentsByTenant(tenantId), [tenantId]));
  const { data: repairs } = useCollection(useMemo(() => repairsByTenant(tenantId), [tenantId]));

  // The home-screen widget: what's owed on the current rental, same total as
  // "Pay by UPI" (DECISIONS #30). Waits for the first snapshot.
  const current = tenancies.find(tn => tn.status === 'active');
  const currentKey = current ? collectingPeriodKey(todayIST(), tenancyCollection(current)) : undefined;
  const currentOwed = current ? tenantOwed(current, periods, payments, todayIST(), tenancyCollection(current)) : undefined;
  useRentWidget(
    current && currentKey && !loading
      ? {
          title: t('widget.tenantTitle', { month: periodKeyLabel(currentKey) }),
          line1: currentOwed ? t('widget.due', { amount: formatMoney(currentOwed.amountPaise) }) : t('widget.paid'),
          // "Since 5 Nov": when the oldest unpaid rent fell due.
          line2: currentOwed ? t('widget.dueSince', { date: formatCalendarDate(currentOwed.oldestDueDate) }) : '',
        }
      : null,
  );

  if (loading && tenancies.length === 0) {
    return <CenteredMessage text={t('tenantHome.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('tenantHome.loadError', { error: error.message })} />;
  }
  if (tenancies.length === 0) {
    return (
      <Screen>
        <View style={styles.emptyCenter}>
          <ThemedText variant="body" style={{ ...styles.textCenter, marginBottom: theme.spacing.md }}>
            {t('tenantHome.noRental')}
          </ThemedText>
          <ThemedButton title={t('tenantHome.haveCode')} onPress={() => navigation.navigate('RedeemCode')} />
        </View>
      </Screen>
    );
  }

  function goToRent(tenancyId: string) {
    navigation.navigate('Ledger', { tenancyId });
  }

  function reportIssue(tenancyId: string) {
    navigation.navigate('Issues', { screen: 'ReportIssue', params: { tenancyId } });
  }

  // The owner's collection setting is copied onto each tenancy (tenants
  // can't read the owner's user doc) — see @domain/rent/collection.
  const monthKeyFor = (tn: TenancyDoc) => collectingPeriodKey(todayIST(), tenancyCollection(tn));

  // Most recent paidOn across a tenancy's payments — same "Last paid"
  // phrasing/logic as the owner's RentListScreen.
  function lastPaidOn(tenancyId: string): CalendarDate | undefined {
    let latest: CalendarDate | undefined;
    for (const p of payments) {
      if (p.tenancyId === tenancyId && (!latest || p.paidOn > latest)) latest = p.paidOn;
    }
    return latest;
  }

  function latestRepairFor(tenancyId: string): RepairDoc | undefined {
    return [...repairs]
      .filter(r => r.tenancyId === tenancyId)
      .sort((a, b) => b.reportedAt.toDate().getTime() - a.reportedAt.toDate().getTime())[0];
  }

  // Due dates follow the tenancy's collection setting, like monthKeyFor
  // above. Periods the owner hasn't written yet are filled in memory.
  function ledgerFor(tenancy: TenancyDoc) {
    const today = todayIST();
    const own = collectiblePeriods(
      withGeneratedPeriods(tenancy, periods, today),
      today,
      tenancyCollection(tenancy),
      tenancy.status === 'ended',
    );
    const tenancyPayments = payments.filter(p => p.tenancyId === tenancy.id);
    return { ledger: computeLedger(own, tenancyPayments), tenancyPayments, today };
  }

  function recordFor(tenancy: TenancyDoc): OnTimeRecord {
    const { ledger, tenancyPayments, today } = ledgerFor(tenancy);
    return onTimeRecord(dueMonthsFromLedger(ledger.rows, tenancyPayments), today);
  }

  // Rent fallen due and not paid, for "Pay by UPI" (DECISIONS #30).
  function owedFor(tenancy: TenancyDoc): { amountPaise: Paise; monthKey: PeriodKey } | undefined {
    const owed = tenantOwed(tenancy, periods, payments, todayIST(), tenancyCollection(tenancy));
    return owed ? { amountPaise: owed.amountPaise, monthKey: owed.latestKey } : undefined;
  }

  // Active first, ended last — same precedent as the owner's
  // TenancyListView; a plain equality query has no guaranteed order.
  const sorted = [...tenancies].sort((a, b) => Number(a.status === 'ended') - Number(b.status === 'ended'));

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />

      <ScreenScrollView showsVerticalScrollIndicator={false}>
        {sorted.some(tn => tn.status === 'active') ? <NoticesCard uid={uid} /> : null}
        {sorted.map(tenancy => (
          <TenancySummaryCard
            key={tenancy.id}
            tenancy={tenancy}
            row={tenancyRentRow(tenancy.id, monthKeyFor(tenancy), periods, payments)}
            lastPaid={lastPaidOn(tenancy.id)}
            latestRepair={latestRepairFor(tenancy.id)}
            record={recordFor(tenancy)}
            owed={owedFor(tenancy)}
            onViewRent={() => goToRent(tenancy.id)}
            onViewDocuments={() => navigation.navigate('TenantDocuments', { tenancyId: tenancy.id, ownerId: tenancy.ownerId })}
            onReportIssue={() => reportIssue(tenancy.id)}
          />
        ))}
        {/* One current rental at a time (a tenant can't be the active
            tenant of two owners). Once it has ended — they moved — a new
            owner's code links the next one. */}
        {sorted.some(tn => tn.status === 'active') ? null : (
          <ThemedButton title={t('tenantHome.linkNewRental')} onPress={() => navigation.navigate('RedeemCode')} variant="secondary" />
        )}
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  textCenter: { textAlign: 'center' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quickRow: { flexDirection: 'row' },
  quickCol: { flex: 1 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recordText: { flex: 1 },
  emptyCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
