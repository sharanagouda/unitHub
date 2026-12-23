import { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { asMeterId, asUnitId, asUserId } from '@domain/ids';
import { calendarDate, formatCalendarDate, todayIST } from '@domain/dates';
import { electricityBills, latestReading, type ElectricityBill } from '@domain/electricity';
import { splitMeterBillAcrossUnits } from '@domain/meter';
import { formatMoney, rupees, type Paise } from '@domain/money';
import { meterReadingDocRef, meterReadingsByMeter, meterReadingsCol, unitsByMeter } from '@data/refs';
import type { MeterReadingDoc } from '@data/schemas/meterReading';
import { useCollection } from '@data/hooks/useCollection';
import { reportError } from '@lib/crashReporting';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, type Translate } from '@i18n';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BILLS_SHOWN = 3;

const fmtUnits = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 1 });

function createdMillis(r: MeterReadingDoc): number {
  const ts = r.createdAt as unknown as { toMillis?: () => number } | null;
  return ts?.toMillis ? ts.toMillis() : Number.MAX_SAFE_INTEGER; // pending write = newest
}

export function billShareMessage(
  bill: ElectricityBill,
  opts: { unitLabel?: string | undefined; sharePaise?: Paise | undefined; unitCount: number },
  t: Translate,
): string {
  const units = t('power.units', { n: fmtUnits(bill.unitsUsed ?? 0) });
  const rate = t('power.perUnit', { amount: formatMoney(bill.ratePaise as Paise) });
  const lines = [
    opts.unitLabel ? t('power.msgTitleUnit', { unit: opts.unitLabel }) : t('power.msgTitle'),
    t('power.msgPeriod', { from: formatCalendarDate(bill.fromDate), to: formatCalendarDate(bill.toDate) }),
    t('power.msgMeter', { from: bill.previousReading, to: bill.reading, units }),
    `${units} × ${rate} = ${formatMoney(bill.amountPaise ?? (0 as Paise))}`,
  ];
  if (opts.sharePaise !== undefined && opts.unitCount > 1) {
    lines.push(t('power.msgShare', { n: opts.unitCount, amount: formatMoney(opts.sharePaise) }));
  }
  return lines.join('\n');
}

/**
 * Owner-only electricity section of a tenancy's ledger (DECISIONS #25):
 * enter the meter reading each month, see units used × rate, and — on a
 * meter shared by several units — this unit's equal share. Readings are
 * never edited; a mistyped latest reading is deleted and entered again.
 */
export function ElectricityCard({
  ownerId,
  meterId,
  meterLabel,
  unitId,
  unitLabel,
}: {
  ownerId: string;
  meterId: string;
  meterLabel: string;
  unitId: string;
  unitLabel?: string | undefined;
}) {
  const theme = useTheme();
  const t = useT();
  const { data: readings } = useCollection(
    useMemo(() => meterReadingsByMeter(asMeterId(meterId), asUserId(ownerId)), [meterId, ownerId]),
  );
  const { data: meterUnits } = useCollection(
    useMemo(() => unitsByMeter(asMeterId(meterId), asUserId(ownerId)), [meterId, ownerId]),
  );

  const ordered = useMemo(() => [...readings].sort((a, b) => createdMillis(a) - createdMillis(b)), [readings]);
  const bills = useMemo(() => electricityBills(ordered), [ordered]);
  const last = useMemo(() => latestReading(ordered), [ordered]);

  // Equal split across the active units on this meter, in a stable order.
  const sharingUnitIds = useMemo(
    () => meterUnits.filter(u => u.status === 'active').map(u => asUnitId(u.id)).sort(),
    [meterUnits],
  );
  function shareOf(bill: ElectricityBill): Paise | undefined {
    if (bill.amountPaise === null || sharingUnitIds.length < 2) return undefined;
    return splitMeterBillAcrossUnits(bill.amountPaise, sharingUnitIds).find(s => s.unitId === unitId)?.amountPaise;
  }

  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState<string>(todayIST());
  const [reading, setReading] = useState('');
  const [rate, setRate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startAdding() {
    setDate(todayIST());
    setReading('');
    setRate(last ? String(last.ratePaise / 100) : '');
    setError(null);
    setAdding(true);
  }

  async function save() {
    const value = Number(reading);
    const rateNum = Number(rate);
    if (!reading.trim() || !Number.isFinite(value) || value < 0) return setError(t('power.needReading'));
    if (!rate.trim() || !Number.isFinite(rateNum) || rateNum < 0) return setError(t('power.needRate'));
    if (!DATE_RE.test(date)) return setError(t('power.needDate'));
    setError(null);
    setSaving(true);
    try {
      const ref = doc(meterReadingsCol());
      await setDoc(ref, {
        id: ref.id,
        ownerId: asUserId(ownerId),
        meterId: asMeterId(meterId),
        date: calendarDate(date),
        reading: Math.round(value * 10) / 10,
        ratePaise: rupees(rateNum),
        createdAt: serverTimestamp(),
      } as unknown as MeterReadingDoc);
      setAdding(false);
    } catch (e) {
      reportError(e, 'meterReading.add');
      setError(t('power.saveError'));
    } finally {
      setSaving(false);
    }
  }

  function handleSave() {
    const value = Number(reading);
    if (last && Number.isFinite(value) && value < last.reading) {
      Alert.alert(
        t('power.lowerTitle'),
        t('power.lowerBody', { reading: last.reading }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('power.saveAnyway'), onPress: save },
        ],
      );
      return;
    }
    save();
  }

  function confirmDeleteLast() {
    if (!last) return;
    Alert.alert(t('power.deleteTitle'), t('power.deleteBody', { reading: last.reading, date: formatCalendarDate(last.date) }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deleteDoc(meterReadingDocRef(last.id)).catch(e => reportError(e, 'meterReading.delete'));
        },
      },
    ]);
  }

  function shareBill(bill: ElectricityBill) {
    const message = billShareMessage(bill, { unitLabel, sharePaise: shareOf(bill), unitCount: sharingUnitIds.length }, t);
    Share.share({ message }).catch(() => {});
  }

  return (
    <Card style={{ ...styles.card, marginTop: theme.spacing.md }}>
      <View style={styles.header}>
        <ThemedText variant="subtitle">{t('power.title')}</ThemedText>
        <ThemedText variant="muted">
          {meterLabel}
          {sharingUnitIds.length > 1 ? t('power.sharedBy', { n: sharingUnitIds.length }) : ''}
        </ThemedText>
      </View>

      {last ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {t('power.last', { reading: last.reading, date: formatCalendarDate(last.date), rate: t('power.perUnit', { amount: formatMoney(last.ratePaise as Paise) }) })}
        </ThemedText>
      ) : (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {t('power.start')}
        </ThemedText>
      )}

      {bills.slice(0, BILLS_SHOWN).map((bill, i) => {
        const share = shareOf(bill);
        return (
          <View
            key={bill.readingId}
            style={[styles.bill, { borderTopColor: theme.colors.border, paddingTop: theme.spacing.sm }]}
          >
            <View style={styles.billTop}>
              <ThemedText variant="body" style={styles.flex}>
                {formatCalendarDate(bill.fromDate)} – {formatCalendarDate(bill.toDate)}
              </ThemedText>
              <ThemedText variant="body" style={styles.amount}>
                {bill.amountPaise === null ? '—' : formatMoney(bill.amountPaise)}
              </ThemedText>
            </View>
            <ThemedText variant="muted">
              {bill.unitsUsed === null
                ? t('power.wentBack', { from: bill.previousReading, to: bill.reading })
                : `${t('power.units', { n: fmtUnits(bill.unitsUsed) })} × ${t('power.perUnit', { amount: formatMoney(bill.ratePaise as Paise) })}`}
              {share !== undefined ? t('power.share', { amount: formatMoney(share) }) : ''}
            </ThemedText>
            <View style={styles.billActions}>
              {bill.amountPaise !== null ? (
                <Pressable onPress={() => shareBill(bill)} hitSlop={8} accessibilityRole="button">
                  <ThemedText variant="muted" style={{ ...styles.link, color: theme.colors.primary }}>
                    {t('power.shareBill')}
                  </ThemedText>
                </Pressable>
              ) : null}
              {i === 0 && bill.readingId === last?.id ? (
                <Pressable onPress={confirmDeleteLast} hitSlop={8} accessibilityRole="button">
                  <ThemedText variant="error" style={styles.link}>
                    {t('power.deleteReading')}
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}

      {bills.length === 0 && last ? (
        <Pressable onPress={confirmDeleteLast} hitSlop={8} accessibilityRole="button" style={{ marginTop: theme.spacing.xs }}>
          <ThemedText variant="error" style={styles.link}>
            {t('power.deleteReading')}
          </ThemedText>
        </Pressable>
      ) : null}

      {adding ? (
        <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.sm }}>
          <DateField label={t('power.readOn')} value={date} onChangeText={setDate} />
          <TextField label={t('power.reading')} value={reading} onChangeText={setReading} keyboardType="decimal-pad" />
          <TextField label={t('power.rate')} value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
          {error ? (
            <ThemedText variant="error">
              {error}
            </ThemedText>
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <ThemedButton title={t('common.cancel')} variant="secondary" onPress={() => setAdding(false)} disabled={saving} />
            </View>
            <View style={styles.flex}>
              <ThemedButton title={saving ? t('common.saving') : t('power.saveReading')} onPress={handleSave} disabled={saving} />
            </View>
          </View>
        </View>
      ) : (
        <View style={{ marginTop: theme.spacing.md }}>
          <ThemedButton title={t('power.add')} variant="secondary" onPress={startAdding} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 0 },
  amount: { fontWeight: '600' },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap' },
  bill: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  billTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  billActions: { flexDirection: 'row', gap: 16, marginTop: 4 },
  link: { fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
});
