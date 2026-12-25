import { useEffect, useMemo } from 'react';
import { updateDoc } from '@react-native-firebase/firestore';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { generatePDF } from 'react-native-html-to-pdf';
import RNShare from 'react-native-share';
import { asTenancyId, asUserId } from '@domain/ids';
import { addMonthsToKey, formatCalendarDate, todayIST, periodKeyLabel, toPeriodKey, type CalendarDate } from '@domain/dates';
import { formatMoney, type Paise } from '@domain/money';
import { computeLedger } from '@domain/rent/ledger';
import { dueMonthsFromLedger, onTimeRecord } from '@domain/rent/onTime';
import { collectiblePeriods, DEFAULT_RENT_COLLECTION } from '@domain/rent/collection';
import { withoutLineItem } from '@domain/rent/splitBill';
import { splitByCurrent } from '@domain/rent/charges';
import { buildLedgerSheets } from '@domain/export/ledgerSheets';
import { formatRentReceiptHtml } from '@domain/export/invoice';
import { financialYearLabel, financialYearsWithRent, formatYearlyStatementHtml } from '@domain/export/yearlyStatement';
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
import { withGeneratedPeriods } from '@domain/rent/reminders';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { reportError } from '@lib/crashReporting';
import { authInstance } from '@lib/auth';
import { formatIndianPhone } from '@lib/authErrors';
import { promptCallOrShare } from '@lib/phoneActions';
import { shareXlsx } from '@lib/xlsx';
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
import { useT, englishT, onTimeText, rentChangeText, chargeText, type StringKey, type Translate } from '@i18n';

// Loose on purpose: LedgerScreen is registered in more than one tab's own
// stack (Owner Home, Tenant Home, and eventually both Rent tabs), each with
// a differently-named param list — only `route.params.tenancyId` is ever
// read, so there's no need to couple this to one specific stack's types.
interface Props {
  route: { params: { tenancyId: string } };
}

const STATUS_BADGE: Record<RentPeriodStatus, { label: StringKey; tone: BadgeTone }> = {
  paid: { label: 'status.paid', tone: 'success' },
  partial: { label: 'status.partial', tone: 'warning' },
  pending: { label: 'status.pending', tone: 'danger' },
};

/** "Cash", "UPI", "Cash + UPI" — a quick-glance hint of how a period was
 *  paid, without opening its statement. Empty when nothing's been paid yet.
 *
 * Sorted by `paidOn` before dedup: `rentPaymentsByTenancy` has no `orderBy`,
 * so Firestore's result order for a plain equality query isn't guaranteed —
 * without this, "Cash + UPI" could just as easily render "UPI + Cash" on a
 * different read of the same data. */
function methodSummary(row: PeriodLedgerRow, payments: readonly Payment[], t: Translate): string | undefined {
  const methods = new Set(
    payments
      .filter(p => !p.voided && p.allocations.some(a => a.rentPeriodId === row.period.id))
      .slice()
      .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0))
      .map(p => p.method),
  );
  if (methods.size === 0) return undefined;
  return [...methods].map(m => t(`method.${m}`)).join(' + ');
}

/** "Paid 5 Oct 2026" — the most recent payment date allocated to this
 *  period, so a Paid/Partial row says *when* the tenant paid instead of
 *  just showing the amount. Same "latest paidOn across a period's
 *  payments" shape as RentListScreen's own `lastPaidLabel`, just scoped to
 *  one period's allocations instead of a whole tenancy. Undefined until
 *  the first payment lands. */
function paidOnLabel(row: PeriodLedgerRow, payments: readonly Payment[], t: Translate): string | undefined {
  let latest: CalendarDate | undefined;
  for (const p of payments) {
    if (!p.voided && p.allocations.some(a => a.rentPeriodId === row.period.id) && (!latest || p.paidOn > latest)) latest = p.paidOn;
  }
  return latest ? t('ledger.paidOn', { date: formatCalendarDate(latest) }) : undefined;
}

/** "₹10,000 from advance (paid 25 Aug 2026)": money paid ahead that
 *  computeLedger used for this month. */
function advanceLabel(row: PeriodLedgerRow, t: Translate): string | undefined {
  if (!row.fromCredit?.length) return undefined;
  const total = row.fromCredit.reduce((n, c) => n + c.amountPaise, 0) as Paise;
  const first = row.fromCredit[0];
  return first
    ? t('ledger.fromAdvancePaid', { amount: formatMoney(total), date: formatCalendarDate(first.paidOn) })
    : t('ledger.fromAdvance', { amount: formatMoney(total) });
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
function paymentPickerLabel(p: Payment, t: Translate): string {
  const base = `${formatMoney(p.amountPaise)} · ${t(`method.${p.method}`)} · ${formatCalendarDate(p.paidOn)}`;
  return p.voided ? t('ledger.voided', { text: base }) : base;
}

/** "₹6,000 due · overdue since 5 Sep 2026" / "₹18,000 due by 5 Nov 2026" —
 *  what's still owed on an unpaid month, and whether it's late, so neither
 *  side has to work it out from "₹12,000 · Partial". Undefined once paid. */
export function dueSummary(row: PeriodLedgerRow, today: CalendarDate, t: Translate = englishT): string | undefined {
  if (row.pendingPaise <= 0) return undefined;
  const due = formatCalendarDate(row.period.dueDate);
  return row.period.dueDate < today
    ? t('ledger.dueOverdue', { amount: formatMoney(row.pendingPaise), date: due })
    : t('ledger.dueBy', { amount: formatMoney(row.pendingPaise), date: due });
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
  const t = useT();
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
    return <CenteredMessage text={t('ledger.loading')} />;
  }
  if (error) {
    return <CenteredMessage text={t('ledger.loadError', { error: error.message })} />;
  }
  if (!tenancy) {
    return <CenteredMessage text={t('payment.gone')} />;
  }

  const today = todayIST();
  // Only months that have come up for collection, under the owner's "Rent
  // collected" setting (More) — copied onto the tenancy so the tenant sees
  // the same; the owner's own doc covers tenancies that predate the copy.
  const rentCollection = tenancy.rentCollection ?? ownerUser?.rentCollection ?? DEFAULT_RENT_COLLECTION;
  // Months are only written when the owner opens this screen (ensureRentPeriods
  // above), so a tenant would see fewer months than are due. For the tenant,
  // months not written yet are filled in here, as their Home and "Pay by UPI"
  // do, so both show the same pending total as the owner's Home.
  const shownPeriods = viewerRole === 'tenant' ? withGeneratedPeriods(tenancy, periods, today) : periods;
  const ledger = computeLedger(
    collectiblePeriods(shownPeriods, today, rentCollection, tenancy.status === 'ended'),
    payments,
  );

  const currentCharges = splitByCurrent(tenancy.charges ?? [], toPeriodKey(today)).current;
  const onTimeLine = onTimeText(t, onTimeRecord(dueMonthsFromLedger(ledger.rows, payments), today));

  const tenantName = tenancy.tenantName;
  // The tenant can't read the owner's user doc; the tenancy's copy fills in (DECISIONS #30).
  const ownerPhone = ownerUser?.phone ?? (tenancy.ownerPhone || undefined);
  const ownerName = ownerUser?.name ?? (tenancy.ownerName || undefined);
  const ownerPan = ownerUser?.pan || tenancy.ownerPan || undefined;

  // Excel, not CSV: opens straight in Excel / Sheets with bold headers,
  // number columns and a separate Payments sheet.
  function handleExport() {
    const sheets = buildLedgerSheets(ledger, payments, { tenantName, generatedOn: todayIST() });
    shareXlsx({ sheets, filename: `rent-history-${tenantName}`, title: t('ledger.exportTitle', { name: tenantName }) }).catch(() => {});
  }

  async function handleShareStatement(row: PeriodLedgerRow) {
    if (row.paidPaise <= 0) {
      Alert.alert(t('ledger.noPaymentTitle'), t('ledger.noPaymentBody', { month: periodKeyLabel(row.period.key) }));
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
      ...(ownerName !== undefined ? { ownerName } : {}),
      ...(ownerPan ? { ownerPan } : {}),
      ...(property ? { propertyAddress: `${property.addressLine}, ${property.city}` } : {}),
    });
    try {
      const { filePath } = await generatePDF({ html, fileName: `rent-receipt-${row.period.key}`, base64: false });
      await RNShare.open({ url: `file://${filePath}`, type: 'application/pdf', failOnCancel: false });
    } catch (err) {
      // failOnCancel: false — a cancelled share doesn't land here, so this
      // is a real failure (PDF generation or the share sheet itself).
      reportError(err, 'rent receipt pdf');
      Alert.alert(t('ledger.receiptError'), t('common.tryAgain'));
    }
  }

  // Rent for one April–March year on one page, with the landlord's PAN —
  // what an employer asks for to allow HRA (DECISIONS #30). Android shows at
  // most three Alert buttons, so the two latest years plus Cancel.
  async function shareYearlyStatement(startYear: number) {
    const html = formatYearlyStatementHtml(ledger.rows, payments, startYear, {
      tenantName,
      generatedOn: todayIST(),
      ...(unit?.label !== undefined ? { unitLabel: unit.label } : {}),
      ...(ownerName !== undefined ? { ownerName } : {}),
      ...(ownerPan ? { ownerPan } : {}),
      ...(property ? { propertyAddress: `${property.addressLine}, ${property.city}` } : {}),
    });
    try {
      const fileName = `rent-statement-${financialYearLabel(startYear).replace(/\s+/g, '-')}`;
      const { filePath } = await generatePDF({ html, fileName, base64: false });
      await RNShare.open({ url: `file://${filePath}`, type: 'application/pdf', failOnCancel: false });
    } catch (err) {
      reportError(err, 'yearly statement pdf');
      Alert.alert(t('ledger.receiptError'), t('common.tryAgain'));
    }
  }

  function handleYearlyStatement() {
    const years = financialYearsWithRent(ledger.rows);
    const [latest] = years;
    if (latest === undefined) {
      Alert.alert(t('yearly.noneTitle'), t('yearly.noneBody'));
      return;
    }
    if (years.length === 1) {
      shareYearlyStatement(latest).catch(() => {});
      return;
    }
    Alert.alert(t('yearly.pickTitle'), t('yearly.pickBody'), [
      ...years.slice(0, 2).map(y => ({ text: financialYearLabel(y), onPress: () => shareYearlyStatement(y).catch(() => {}) })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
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
      Alert.alert(item.label, t('ledger.chargeLocked'), [
        { text: t('common.cancel'), style: 'cancel' },
        ...(onEditCharges ? [{ text: t('ledger.openCharges'), onPress: () => onEditCharges() }] : []),
      ]);
      return;
    }
    Alert.alert(
      t('ledger.removeChargeTitle', { label: item.label }),
      t('ledger.removeChargeBody', { amount: formatMoney(item.amountPaise), month: periodKeyLabel(row.period.key) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.remove'),
          style: 'destructive',
          onPress: () => {
            const next = withoutLineItem(row.period, index);
            updateDoc(rentPeriodDocRef(row.period.id), {
              lineItems: next.lineItems,
              expectedPaise: next.expectedPaise,
            }).catch(() => Alert.alert(t('ledger.removeChargeError'), t('common.tryAgain')));
          },
        },
      ],
    );
  }

  /** Lists a period's payments (voided ones shown, non-actionable) and lets
   *  the owner pick a not-yet-voided one to correct via VoidPaymentScreen. */
  function handleVoidPicker(row: PeriodLedgerRow) {
    const list = periodPayments(row, payments);
    Alert.alert(t('ledger.payments'), undefined, [
      ...list.map(p => ({
        text: paymentPickerLabel(p, t),
        ...(p.voided ? {} : { onPress: () => onVoidPayment?.(p.id) }),
      })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  }

  return (
    <Screen>
      <OfflineBanner visible={offline} />
      {/* Everything scrolls together (the info card used to be pinned, which
          left little room on small screens), and a focused field — the
          document name — is scrolled above the keyboard. */}
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card style={styles.flushCard}>
          <View style={styles.nameRow}>
            <ThemedText variant="subtitle">{tenancy.tenantName}</ThemedText>
            {viewerRole === 'owner' && onEditTenant ? (
              <Pressable onPress={onEditTenant} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Icon name="edit" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <InfoRow
            label={t('ledger.phone')}
            value={formatIndianPhone(tenancy.tenantPhone)}
            onPress={() => promptCallOrShare(tenancy.tenantPhone, tenancy.tenantName)}
          />
          <InfoRow label={t('ledger.moveIn')} value={formatCalendarDate(tenancy.moveInDate)} />
          <InfoRow label={t('ledger.deposit')} value={formatMoney(tenancy.depositPaise)} />
          {tenancy.agreementEndDate ? (
            <InfoRow label={t('ledger.agreementEnds')} value={formatCalendarDate(tenancy.agreementEndDate)} />
          ) : null}
          {meter ? <InfoRow label={t('ledger.meterNo')} value={meter.rrNumber} /> : null}

          <ThemedText variant="label" style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }}>
            {t('ledger.rentHistory')}
          </ThemedText>
          {[...tenancy.rentRevisions]
            .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0))
            .map((revision, i, sorted) => (
              <ThemedText key={revision.effectiveFrom} variant="body" style={i > 0 ? styles.revisionGap : styles.revisionFirst}>
                {rentChangeText(t, revision, sorted[i - 1])}
              </ThemedText>
            ))}

          {/* Agreed charges on top of rent (@domain/rent/charges). */}
          {currentCharges.length > 0 || (viewerRole === 'owner' && onEditCharges) ? (
            <>
              <View style={[styles.nameRow, { marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }]}>
                <ThemedText variant="label">{t('ledger.charges')}</ThemedText>
                {viewerRole === 'owner' && onEditCharges ? (
                  <Pressable onPress={() => onEditCharges()} hitSlop={8} accessibilityRole="button">
                    <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                      {currentCharges.length > 0 ? t('common.edit') : t('ledger.addCharge')}
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
              {currentCharges.length === 0 ? (
                <ThemedText variant="muted">{t('ledger.noCharges')}</ThemedText>
              ) : (
                currentCharges.map(c => (
                  <ThemedText key={c.id} variant="body">{`${c.label} ${chargeText(t, c)}`}</ThemedText>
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
          {viewerRole === 'tenant' && (ownerName || ownerPhone || property) ? (
            <>
              <ThemedText variant="label" style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }}>
                {tenancy.status === 'ended' ? t('tenantHome.previousOwner') : t('tenantHome.owner')}
              </ThemedText>
              {ownerName !== undefined ? <InfoRow label={t('ledger.name')} value={ownerName} /> : null}
              {ownerPhone !== undefined ? (
                <InfoRow
                  label={t('ledger.phone')}
                  value={formatIndianPhone(ownerPhone)}
                  onPress={() => promptCallOrShare(ownerPhone, ownerName)}
                />
              ) : null}
              {property ? <InfoRow label={t('ledger.address')} value={`${property.addressLine}, ${property.city}`} /> : null}
            </>
          ) : null}

          <View style={{ marginTop: theme.spacing.sm }} />
          <TotalsRow label={t('ledger.expected')} amountPaise={ledger.totalExpectedPaise} />
          <TotalsRow label={t('ledger.paid')} amountPaise={ledger.totalPaidPaise} />
          <TotalsRow
            label={t('ledger.pending')}
            amountPaise={ledger.totalPendingPaise}
            color={ledger.totalPendingPaise > 0 ? theme.colors.danger : theme.colors.text}
          />
          {ledger.creditPaise > 0 ? (
            <TotalsRow label={t('ledger.paidAhead')} amountPaise={ledger.creditPaise} color={theme.colors.credit} />
          ) : null}
          {onTimeLine ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {onTimeLine}
            </ThemedText>
          ) : null}
          <View style={[styles.actionsRow, { marginTop: theme.spacing.md, gap: theme.spacing.sm }]}>
            <View style={styles.actionsCol}>
              <ThemedButton title={t('ledger.export')} onPress={handleExport} variant="secondary" />
            </View>
            {onRecordPayment ? (
              <View style={styles.actionsCol}>
                <ThemedButton title={t('ledger.recordPayment')} onPress={onRecordPayment} />
              </View>
            ) : null}
          </View>
          <View style={{ marginTop: theme.spacing.sm }}>
            <ThemedButton title={t('yearly.button')} onPress={handleYearlyStatement} variant="secondary" />
          </View>
          {viewerRole === 'owner' && tenancy.status === 'active' ? (
            <View style={[styles.actionsRow, { marginTop: theme.spacing.sm, gap: theme.spacing.sm }]}>
              {onAddRentChange ? (
                <View style={styles.actionsCol}>
                  <ThemedButton title={t('ledger.changeRent')} onPress={onAddRentChange} variant="secondary" />
                </View>
              ) : null}
              {onMoveOut ? (
                <View style={styles.actionsCol}>
                  <ThemedButton title={t('ledger.moveOut')} onPress={onMoveOut} variant="secondary" />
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
            meterLabel={meter?.label ?? (meter ? t('ledger.meterRr', { rr: meter.rrNumber }) : t('ledger.meter'))}
            unitId={unitId}
            unitLabel={unit?.label}
          />
        ) : null}

        <View style={{ paddingTop: theme.spacing.md }}>
          {ledger.rows.length === 0 ? (
            <EmptyState
              title={t('ledger.noRentYet')}
              message={
                tenancy.status === 'active' && rentCollection === 'arrears'
                  ? t('ledger.collectedIn', {
                      month: periodKeyLabel(toPeriodKey(today)),
                      next: periodKeyLabel(addMonthsToKey(toPeriodKey(today), 1)),
                    })
                  : t('ledger.monthsAppear')
              }
            />
          ) : (
            // Newest month first for display — computeLedger's own ascending
            // (oldest-first) order is untouched, since openRows/RecordPaymentScreen
            // relies on exactly that order to allocate a payment oldest-first.
            [...ledger.rows].reverse().map(row => {
              const badge = STATUS_BADGE[row.status];
              const subtitle =
                [methodSummary(row, payments, t), paidOnLabel(row, payments, t), advanceLabel(row, t), dueSummary(row, today, t)]
                  .filter(Boolean)
                  .join('\n') || undefined;
              return (
                <Card key={row.period.id} style={{ marginBottom: theme.spacing.sm }}>
                  <View style={styles.periodHeader}>
                    <ThemedText variant="body">{periodKeyLabel(row.period.key)}</ThemedText>
                    <Badge label={t(badge.label)} tone={badge.tone} />
                  </View>
                  {subtitle !== undefined ? (
                    <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
                      {subtitle}
                    </ThemedText>
                  ) : null}
                  {row.period.lineItems.length > 0 ? (
                    <View style={{ marginTop: theme.spacing.xs }}>
                      <ThemedText variant="label">{t('ledger.rentAmount', { amount: formatMoney(row.period.rentPaise) })}</ThemedText>
                      {row.period.lineItems.map((item, i) => (
                        <Pressable
                          key={`${item.label}-${i}`}
                          disabled={viewerRole !== 'owner'}
                          onLongPress={() => confirmRemoveCharge(row, i)}
                        >
                          <ThemedText variant="label">{`+ ${item.label} ${formatMoney(item.amountPaise)}`}</ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  <View style={[styles.periodHeader, { marginTop: theme.spacing.sm }]}>
                    <ThemedText variant="subtitle">{formatMoney(row.paidPaise)}</ThemedText>
                    <View style={styles.periodActions}>
                      {viewerRole === 'owner' && onEditCharges ? (
                        <Pressable
                          onPress={() => onEditCharges(row.period.key)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={t('ledger.addChargeTo', { month: periodKeyLabel(row.period.key) })}
                          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
                        >
                          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                            {t('ledger.chargeShort')}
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
                            {t('ledger.payments')}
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
        {formatMoney(amountPaise)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  flushCard: { marginBottom: 0 },
  revisionFirst: { marginTop: 0 },
  revisionGap: { marginTop: 2 },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  periodHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  periodActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shareButton: { padding: 4 },
  actionsRow: { flexDirection: 'row' },
  actionsCol: { flex: 1 },
});
