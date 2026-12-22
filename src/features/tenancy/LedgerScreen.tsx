import { useEffect, useMemo } from 'react';
import { updateDoc } from '@react-native-firebase/firestore';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { generatePDF } from 'react-native-html-to-pdf';
import RNShare from 'react-native-share';
import { asTenancyId, asUserId } from '@domain/ids';
import { addMonthsToKey, formatCalendarDate, todayIST, periodKeyLabel, toPeriodKey, type CalendarDate } from '@domain/dates';
import { formatINR, type Paise } from '@domain/money';
import { computeLedger } from '@domain/rent/ledger';
import { dueMonthsFromLedger, onTimeRecord, onTimeSummary } from '@domain/rent/onTime';
import { collectiblePeriods, DEFAULT_RENT_COLLECTION } from '@domain/rent/collection';
import { rentChangeLabel } from '@domain/rent/periods';
import { withoutLineItem } from '@domain/rent/splitBill';
import { chargeTerms, splitByCurrent } from '@domain/rent/charges';
import { formatLedgerCsv } from '@domain/export/csv';
import { formatRentReceiptHtml } from '@domain/export/invoice';
import { METHOD_LABEL } from '@domain/export/statement';
import type { Payment, PeriodLedgerRow, RentPeriodStatus } from '@domain/types';
import {
  meterDocRef,
  propertyDocRef,
  rentPaymentsByTenancy,
  rentPeriodDocRef,
  rentPeriodsByTenancy,
  tenancyDocRef,
  unitDocRef,
  userDocRef,
  type LedgerViewer,
} from '@data/refs';
import { ensureRentPeriods } from '@data/ensureRentPeriods';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { reportError } from '@lib/crashReporting';
import { authInstance } from '@lib/auth';
import { formatIndianPhone } from '@lib/authErrors';
import { promptCallOrShare } from '@lib/phoneActions';
import { shareCsv } from '@lib/shareCsv';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Badge, type BadgeTone } from '@ui/components/Badge';
import { Card } from '@ui/components/Card';
import { EmptyState } from '@ui/components/EmptyState';
import { Icon } from '@ui/components/Icon';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ElectricityCard } from './ElectricityCard';
import { TenancyDocumentsCard } from './TenancyDocumentsCard';

// Loose on purpose: LedgerScreen is registered in more than one tab's own
// stack (Owner Home, Tenant Home, and eventually both Rent tabs), each with
// a differently-named param list — only `route.params.tenancyId` is ever
// read, so there's no need to couple this to one specific stack's types.
interface Props {
  route: { params: { tenancyId: string } };
}

const STATUS_BADGE: Record<RentPeriodStatus, { label: string; tone: BadgeTone }> = {
  paid: { label: 'Paid', tone: 'success' },
  partial: { label: 'Partial', tone: 'warning' },
  pending: { label: 'Pending', tone: 'danger' },
};

/** "Cash", "UPI", "Cash + UPI" — a quick-glance hint of how a period was
 *  paid, without opening its statement. Empty when nothing's been paid yet.
 *
 * Sorted by `paidOn` before dedup: `rentPaymentsByTenancy` has no `orderBy`,
 * so Firestore's result order for a plain equality query isn't guaranteed —
 * without this, "Cash + UPI" could just as easily render "UPI + Cash" on a
 * different read of the same data. */
function methodSummary(row: PeriodLedgerRow, payments: readonly Payment[]): string | undefined {
  const methods = new Set(
    payments
      .filter(p => !p.voided && p.allocations.some(a => a.rentPeriodId === row.period.id))
      .slice()
      .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0))
      .map(p => p.method),
  );
  if (methods.size === 0) return undefined;
  return [...methods].map(m => METHOD_LABEL[m]).join(' + ');
}

/** "Paid 5 Oct 2026" — the most recent payment date allocated to this
 *  period, so a Paid/Partial row says *when* the tenant paid instead of
 *  just showing the amount. Same "latest paidOn across a period's
 *  payments" shape as RentListScreen's own `lastPaidLabel`, just scoped to
 *  one period's allocations instead of a whole tenancy. Undefined until
 *  the first payment lands. */
function paidOnLabel(row: PeriodLedgerRow, payments: readonly Payment[]): string | undefined {
  let latest: CalendarDate | undefined;
  for (const p of payments) {
    if (!p.voided && p.allocations.some(a => a.rentPeriodId === row.period.id) && (!latest || p.paidOn > latest)) latest = p.paidOn;
  }
  return latest ? `Paid ${formatCalendarDate(latest)}` : undefined;
}

/** Every payment (voided included) allocated to this period, oldest first —
 *  same sort precedent as methodSummary, so the payments picker lists them
 *  in a stable, predictable order. */
function periodPayments(row: PeriodLedgerRow, payments: readonly Payment[]): Payment[] {
  return payments
    .filter(p => p.allocations.some(a => a.rentPeriodId === row.period.id))
    .slice()
    .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0));
}

/** "₹8,000 · Cash · 5 Oct 2026", or "(Voided) …" for one already voided. */
function paymentPickerLabel(p: Payment): string {
  const base = `${formatINR(p.amountPaise)} · ${METHOD_LABEL[p.method]} · ${formatCalendarDate(p.paidOn)}`;
  return p.voided ? `(Voided) ${base}` : base;
}

/** "₹6,000 due · overdue since 5 Sep 2026" / "₹18,000 due by 5 Nov 2026" —
 *  what's still owed on an unpaid month, and whether it's late, so neither
 *  side has to work it out from "₹12,000 · Partial". Undefined once paid. */
export function dueSummary(row: PeriodLedgerRow, today: CalendarDate): string | undefined {
  if (row.pendingPaise <= 0) return undefined;
  const due = formatCalendarDate(row.period.dueDate);
  return row.period.dueDate < today
    ? `${formatINR(row.pendingPaise)} due · overdue since ${due}`
    : `${formatINR(row.pendingPaise)} due by ${due}`;
}

export function LedgerScreen({ route }: Props) {
  return <LedgerView tenancyId={route.params.tenancyId} />;
}

/**
 * The ledger itself, without a route — so TenantHomeScreen can show a
 * single-tenancy tenant their ledger inline instead of navigating to a
 * stack root. `onRecordPayment` is only ever passed by the owner's
 * Rent-stack registration (see OwnerTabs.tsx) — LedgerScreen itself is also
 * registered on stacks with no `RecordPayment` route (the owner's Home
 * stack, and the tenant's Rent stack, who must never see this action at
 * all), so the button can't be wired from inside LedgerScreen without
 * risking a navigate() to a route that doesn't exist there.
 */
export function LedgerView({
  tenancyId: rawTenancyId,
  onRecordPayment,
  onMoveOut,
  onEditTenant,
  onAddRentChange,
  onVoidPayment,
  onEditCharges,
}: {
  tenancyId: string;
  onRecordPayment?: () => void;
  onMoveOut?: () => void;
  onEditTenant?: () => void;
  onAddRentChange?: () => void;
  onVoidPayment?: (paymentId: string) => void;
  /** Opens the tenancy's charges; with a month, to add a charge for it. */
  onEditCharges?: (monthKey?: string) => void;
}) {
  const theme = useTheme();
  const tenancyId = useMemo(() => asTenancyId(rawTenancyId), [rawTenancyId]);

  const tenancyRef = useMemo(() => tenancyDocRef(tenancyId), [tenancyId]);
  const { data: tenancy, loading: tenancyLoading, error: tenancyError, fromCache: tenancyCached } = useDoc(tenancyRef);

  // The period/payment queries must carry the viewer's own ownerId or
  // tenantUserId (see LedgerViewer), so they wait for the tenancy doc to say
  // which one this user is — also right for an owner who is a tenant elsewhere.
  const uid = authInstance().currentUser?.uid;
  const viewerRole = !tenancy || !uid ? null : tenancy.ownerId === uid ? 'owner' : 'tenant';
  const viewer = useMemo<LedgerViewer | null>(
    () => (viewerRole && uid ? { role: viewerRole, uid: asUserId(uid) } : null),
    [viewerRole, uid],
  );
  const periodsQuery = useMemo(() => (viewer ? rentPeriodsByTenancy(tenancyId, viewer) : null), [tenancyId, viewer]);
  const paymentsQuery = useMemo(() => (viewer ? rentPaymentsByTenancy(tenancyId, viewer) : null), [tenancyId, viewer]);
  const { data: periods, loading: periodsLoading, error: periodsError, fromCache: periodsCached } =
    useCollection(periodsQuery);
  const { data: payments, error: paymentsError, fromCache: paymentsCached } = useCollection(paymentsQuery);

  // Additive to the info card only — never gate the screen's own
  // loading/error on these, since the ledger's core value (periods/
  // payments) doesn't depend on them. A unit with meterId: null simply
  // never fetches a meter, so the "Meter no." line falls out naturally.
  //
  // Keyed on the ids, not the docs: every snapshot of the tenancy/unit (even
  // a metadata-only one, e.g. cache → server) is a new object, and keying on
  // it tore these listeners down and back up — their data blinking to null,
  // so a receipt shared at that moment lost the owner's name and PAN.
  const unitId = tenancy?.unitId;
  const ownerId = tenancy?.ownerId;
  const { data: unit, fromCache: unitCached } = useDoc(useMemo(() => (unitId ? unitDocRef(unitId) : null), [unitId]));
  const meterId = unit?.meterId;
  const propertyId = unit?.propertyId;
  const { data: meter, fromCache: meterCached } = useDoc(
    useMemo(() => (meterId ? meterDocRef(meterId) : null), [meterId]),
  );
  // Also additive-only, for the PDF invoice's header — never gates loading,
  // same reasoning as unit/meter above.
  const { data: property } = useDoc(useMemo(() => (propertyId ? propertyDocRef(propertyId) : null), [propertyId]));
  const { data: ownerUser } = useDoc(useMemo(() => (ownerId ? userDocRef(ownerId) : null), [ownerId]));

  // Lazily materializes any missing rent periods for the owner's own view —
  // see ensureRentPeriods' own doc comment. Fire-and-forget: a failure here
  // shouldn't block viewing whatever periods already exist.
  useEffect(() => {
    if (viewerRole === 'owner' && tenancy) {
      ensureRentPeriods(tenancy, periods).catch(() => {});
    }
    // periods.length, not periods itself — a new array reference on every
    // snapshot would otherwise re-run this on every render once periods
    // exist, even though nothing's actually missing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerRole, tenancy, periods.length]);

  // payments only colors in paid/pending amounts within an already-rendered
  // period row below — gating the ledger itself behind it too would mean a
  // still-pending payments listener could leave "Loading ledger…" on screen
  // forever even after tenancy+periods had already resolved (the same bug
  // once in FloorsAccordion — see its own fix for the longer version). A
  // brand-new tenancy with genuinely zero periods yet, and a tenant opening
  // their own ledger for the first time, is exactly the case this protects.
  const loading = tenancyLoading || periodsLoading;
  const error = tenancyError ?? periodsError ?? paymentsError;
  const offline = tenancyCached || periodsCached || paymentsCached || unitCached || meterCached;

  if (loading && (!tenancy || periods.length === 0)) {
    return <CenteredMessage text="Loading ledger…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load this ledger: ${error.message}`} />;
  }
  if (!tenancy) {
    return <CenteredMessage text="This tenancy no longer exists." />;
  }

  const today = todayIST();
  // Only months that have come up for collection, under the owner's "Rent
  // collected" setting (More) — copied onto the tenancy so the tenant sees
  // the same; the owner's own doc covers tenancies that predate the copy.
  const rentCollection = tenancy.rentCollection ?? ownerUser?.rentCollection ?? DEFAULT_RENT_COLLECTION;
  const ledger = computeLedger(collectiblePeriods(periods, today, rentCollection, tenancy.status === 'ended'), payments);

  const currentCharges = splitByCurrent(tenancy.charges ?? [], toPeriodKey(today)).current;
  const onTimeLine = onTimeSummary(onTimeRecord(dueMonthsFromLedger(ledger.rows, payments), today));

  const tenantName = tenancy.tenantName;
  const ownerPhone = ownerUser?.phone;

  function handleExport() {
    const csv = formatLedgerCsv(ledger, { tenantName, generatedOn: todayIST() });
    shareCsv({ rows: csv.split('\n'), filename: `rent-history-${tenantName}`, title: `Rent history - ${tenantName}` });
  }

  async function handleShareStatement(row: PeriodLedgerRow) {
    if (row.paidPaise <= 0) {
      Alert.alert('No payment yet', `Record a payment for ${periodKeyLabel(row.period.key)} to share its rent receipt.`);
      return;
    }
    // Receipt No: the period's position in this tenancy — 1 for its first
    // month. Periods are keyed by month and never renumbered, so a
    // re-shared receipt always carries the same number (DECISIONS.md #19).
    const receiptNo = [...new Set(periods.map(p => p.key))].sort().indexOf(row.period.key) + 1;
    const html = formatRentReceiptHtml(row, payments, {
      tenantName,
      receiptNo,
      generatedOn: todayIST(),
      ...(unit?.label !== undefined ? { unitLabel: unit.label } : {}),
      ...(ownerUser?.name !== undefined ? { ownerName: ownerUser.name } : {}),
      ...(ownerUser?.pan ? { ownerPan: ownerUser.pan } : {}),
      ...(property ? { propertyAddress: `${property.addressLine}, ${property.city}` } : {}),
    });
    try {
      const { filePath } = await generatePDF({ html, fileName: `rent-receipt-${row.period.key}`, base64: false });
      await RNShare.open({ url: `file://${filePath}`, type: 'application/pdf', failOnCancel: false });
    } catch (err) {
      // failOnCancel: false — a cancelled share doesn't land here, so this
      // is a real failure (PDF generation or the share sheet itself).
      reportError(err, 'rent receipt pdf');
      Alert.alert('Could not create the receipt', 'Please try again.');
    }
  }

  /** Owner-only: take a charge (e.g. a share of a split bill) off a month,
   *  if it was added by mistake. The expense itself stays — expenses are
   *  immutable (firestore.rules). */
  function confirmRemoveCharge(row: PeriodLedgerRow, index: number) {
    const item = row.period.lineItems[index];
    if (!item) return;
    // A recurring charge is kept in step with the tenancy's charges, so it's
    // changed there, not taken off one month here.
    if (item.chargeId !== undefined) {
      Alert.alert(item.label, 'This is one of the tenancy’s charges. Change or stop it from Charges.', [
        { text: 'Cancel', style: 'cancel' },
        ...(onEditCharges ? [{ text: 'Open charges', onPress: () => onEditCharges() }] : []),
      ]);
      return;
    }
    Alert.alert(
      `Remove ${item.label}?`,
      `${formatINR(item.amountPaise)} will no longer be charged for ${periodKeyLabel(row.period.key)}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            const next = withoutLineItem(row.period, index);
            updateDoc(rentPeriodDocRef(row.period.id), {
              lineItems: next.lineItems,
              expectedPaise: next.expectedPaise,
            }).catch(() => Alert.alert('Could not remove the charge', 'Please try again.'));
          },
        },
      ],
    );
  }

  /** Lists a period's payments (voided ones shown, non-actionable) and lets
   *  the owner pick a not-yet-voided one to correct via VoidPaymentScreen. */
  function handleVoidPicker(row: PeriodLedgerRow) {
    const list = periodPayments(row, payments);
    Alert.alert('Payments', undefined, [
      ...list.map(p => ({
        text: paymentPickerLabel(p),
        ...(p.voided ? {} : { onPress: () => onVoidPayment?.(p.id) }),
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  return (
    <Screen>
      <OfflineBanner visible={offline} />
      {/* Everything scrolls together (the info card used to be pinned, which
          left little room on small screens), and a focused field — the
          document name — is scrolled above the keyboard. */}
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card style={{ marginBottom: 0 }}>
          <View style={styles.nameRow}>
            <ThemedText variant="subtitle">{tenancy.tenantName}</ThemedText>
            {viewerRole === 'owner' && onEditTenant ? (
              <Pressable onPress={onEditTenant} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Icon name="edit" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <InfoRow
            label="Phone"
            value={formatIndianPhone(tenancy.tenantPhone)}
            onPress={() => promptCallOrShare(tenancy.tenantPhone, tenancy.tenantName)}
          />
          <InfoRow label="Move-in" value={formatCalendarDate(tenancy.moveInDate)} />
          <InfoRow label="Deposit paid" value={formatINR(tenancy.depositPaise)} />
          {tenancy.agreementEndDate ? (
            <InfoRow label="Agreement ends" value={formatCalendarDate(tenancy.agreementEndDate)} />
          ) : null}
          {meter ? <InfoRow label="Meter no." value={meter.rrNumber} /> : null}

          <ThemedText variant="label" style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }}>
            Rent history
          </ThemedText>
          {[...tenancy.rentRevisions]
            .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0))
            .map((revision, i, sorted) => (
              <ThemedText key={revision.effectiveFrom} variant="body" style={{ marginTop: i > 0 ? 2 : 0 }}>
                {rentChangeLabel(revision, sorted[i - 1])}
              </ThemedText>
            ))}

          {/* Agreed charges on top of rent (@domain/rent/charges). */}
          {currentCharges.length > 0 || (viewerRole === 'owner' && onEditCharges) ? (
            <>
              <View style={[styles.nameRow, { marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }]}>
                <ThemedText variant="label">Charges</ThemedText>
                {viewerRole === 'owner' && onEditCharges ? (
                  <Pressable onPress={() => onEditCharges()} hitSlop={8} accessibilityRole="button">
                    <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                      {currentCharges.length > 0 ? 'Edit' : '+ Add'}
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
              {currentCharges.length === 0 ? (
                <ThemedText variant="muted">None — rent only</ThemedText>
              ) : (
                currentCharges.map(c => (
                  <ThemedText key={c.id} variant="body">{`${c.label} ${chargeTerms(c)}`}</ThemedText>
                ))
              )}
            </>
          ) : null}

          {/* Tenant-only: who they're renting (or rented) from — same
              ownerUser/property fetched for the PDF invoice below, reused
              here so a tenant can always see (or look back on, once this
              tenancy has ended) their landlord's contact details and the
              property address. The owner never needs this shown back to
              themselves. */}
          {viewerRole === 'tenant' && (ownerUser || property) ? (
            <>
              <ThemedText variant="label" style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }}>
                {tenancy.status === 'ended' ? 'Previous owner' : 'Owner'}
              </ThemedText>
              {ownerUser?.name !== undefined ? <InfoRow label="Name" value={ownerUser.name} /> : null}
              {ownerPhone !== undefined ? (
                <InfoRow
                  label="Phone"
                  value={formatIndianPhone(ownerPhone)}
                  onPress={() => promptCallOrShare(ownerPhone, ownerUser?.name)}
                />
              ) : null}
              {property ? <InfoRow label="Address" value={`${property.addressLine}, ${property.city}`} /> : null}
            </>
          ) : null}

          <View style={{ marginTop: theme.spacing.sm }} />
          <TotalsRow label="Expected" amountPaise={ledger.totalExpectedPaise} />
          <TotalsRow label="Paid" amountPaise={ledger.totalPaidPaise} />
          <TotalsRow
            label="Pending"
            amountPaise={ledger.totalPendingPaise}
            color={ledger.totalPendingPaise > 0 ? theme.colors.danger : theme.colors.text}
          />
          {ledger.creditPaise > 0 ? (
            <TotalsRow label="Credit (unapplied)" amountPaise={ledger.creditPaise} color={theme.colors.credit} />
          ) : null}
          {onTimeLine ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {onTimeLine}
            </ThemedText>
          ) : null}
          <View style={[styles.actionsRow, { marginTop: theme.spacing.md, gap: theme.spacing.sm }]}>
            <View style={styles.actionsCol}>
              <ThemedButton title="Export history" onPress={handleExport} variant="secondary" />
            </View>
            {onRecordPayment ? (
              <View style={styles.actionsCol}>
                <ThemedButton title="Record payment" onPress={onRecordPayment} />
              </View>
            ) : null}
          </View>
          {viewerRole === 'owner' && tenancy.status === 'active' ? (
            <View style={[styles.actionsRow, { marginTop: theme.spacing.sm, gap: theme.spacing.sm }]}>
              {onAddRentChange ? (
                <View style={styles.actionsCol}>
                  <ThemedButton title="Change rent" onPress={onAddRentChange} variant="secondary" />
                </View>
              ) : null}
              {onMoveOut ? (
                <View style={styles.actionsCol}>
                  <ThemedButton title="Move out tenant" onPress={onMoveOut} variant="secondary" />
                </View>
              ) : null}
            </View>
          ) : null}
        </Card>

        {viewerRole === 'owner' && uid && tenancy.status === 'active' ? (
          <TenancyDocumentsCard tenancyId={tenancyId} ownerId={uid} />
        ) : null}

        {viewerRole === 'owner' && uid && tenancy.status === 'active' && meterId && unitId ? (
          <ElectricityCard
            ownerId={uid}
            meterId={meterId}
            meterLabel={meter?.label ?? (meter ? `RR ${meter.rrNumber}` : 'Meter')}
            unitId={unitId}
            unitLabel={unit?.label}
          />
        ) : null}

        <View style={{ paddingTop: theme.spacing.md }}>
          {ledger.rows.length === 0 ? (
            <EmptyState
              title="No rent due yet"
              message={
                tenancy.status === 'active' && rentCollection === 'arrears'
                  ? `${periodKeyLabel(toPeriodKey(today))} rent is collected in ${periodKeyLabel(addMonthsToKey(toPeriodKey(today), 1))}.`
                  : 'Months appear here once the tenancy is active.'
              }
            />
          ) : (
            // Newest month first for display — computeLedger's own ascending
            // (oldest-first) order is untouched, since openRows/RecordPaymentScreen
            // relies on exactly that order to allocate a payment oldest-first.
            [...ledger.rows].reverse().map(row => {
              const badge = STATUS_BADGE[row.status];
              const subtitle =
                [methodSummary(row, payments), paidOnLabel(row, payments), dueSummary(row, today)]
                  .filter(Boolean)
                  .join('\n') || undefined;
              return (
                <Card key={row.period.id} style={{ marginBottom: theme.spacing.sm }}>
                  <View style={styles.periodHeader}>
                    <ThemedText variant="body">{periodKeyLabel(row.period.key)}</ThemedText>
                    <Badge label={badge.label} tone={badge.tone} />
                  </View>
                  {subtitle !== undefined ? (
                    <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
                      {subtitle}
                    </ThemedText>
                  ) : null}
                  {row.period.lineItems.length > 0 ? (
                    <View style={{ marginTop: theme.spacing.xs }}>
                      <ThemedText variant="label">{`Rent ${formatINR(row.period.rentPaise)}`}</ThemedText>
                      {row.period.lineItems.map((item, i) => (
                        <Pressable
                          key={`${item.label}-${i}`}
                          disabled={viewerRole !== 'owner'}
                          onLongPress={() => confirmRemoveCharge(row, i)}
                        >
                          <ThemedText variant="label">{`+ ${item.label} ${formatINR(item.amountPaise)}`}</ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  <View style={[styles.periodHeader, { marginTop: theme.spacing.sm }]}>
                    <ThemedText variant="subtitle">{formatINR(row.paidPaise)}</ThemedText>
                    <View style={styles.periodActions}>
                      {viewerRole === 'owner' && onEditCharges ? (
                        <Pressable
                          onPress={() => onEditCharges(row.period.key)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Add a charge to ${periodKeyLabel(row.period.key)}`}
                          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
                        >
                          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                            + Charge
                          </ThemedText>
                        </Pressable>
                      ) : null}
                      {viewerRole === 'owner' && periodPayments(row, payments).length > 0 ? (
                        <Pressable
                          onPress={() => handleVoidPicker(row)}
                          hitSlop={8}
                          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
                        >
                          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                            Payments
                          </ThemedText>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => handleShareStatement(row)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.shareButton, { opacity: pressed ? 0.6 : 1 }]}
                      >
                        <Icon name="share" size={20} color={theme.colors.primary} />
                      </Pressable>
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

/** A label + plain-text value row, for info-card fields that aren't an
 *  amount (phone, date, meter number) — TotalsRow below is Paise-specific.
 *  `onPress` (used for phone numbers) renders the value as a tappable link
 *  instead of plain text. */
function InfoRow({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.totalsRow}>
      <ThemedText variant="muted">{label}</ThemedText>
      {onPress ? (
        <Pressable onPress={onPress} hitSlop={8}>
          <ThemedText variant="body" style={{ color: theme.colors.primary }}>
            {value}
          </ThemedText>
        </Pressable>
      ) : (
        <ThemedText variant="body">{value}</ThemedText>
      )}
    </View>
  );
}

function TotalsRow({ label, amountPaise, color }: { label: string; amountPaise: Paise; color?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.totalsRow}>
      <ThemedText variant="muted">{label}</ThemedText>
      <ThemedText variant="body" style={{ color: color ?? theme.colors.text }}>
        {formatINR(amountPaise)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  periodHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  periodActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shareButton: { padding: 4 },
  actionsRow: { flexDirection: 'row' },
  actionsCol: { flex: 1 },
});
