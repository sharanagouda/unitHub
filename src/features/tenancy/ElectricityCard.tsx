import { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { asMeterId, asUnitId, asUserId } from '@domain/ids';
import { calendarDate, formatCalendarDate, todayIST } from '@domain/dates';
import { electricityBills, latestReading, type ElectricityBill } from '@domain/electricity';
import { splitMeterBillAcrossUnits } from '@domain/meter';
import { formatINR, rupees, type Paise } from '@domain/money';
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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BILLS_SHOWN = 3;

const units = (n: number) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })} units`;
const rateLabel = (ratePaise: number) => `${formatINR(ratePaise as Paise)}/unit`;

function createdMillis(r: MeterReadingDoc): number {
  const ts = r.createdAt as unknown as { toMillis?: () => number } | null;
  return ts?.toMillis ? ts.toMillis() : Number.MAX_SAFE_INTEGER; // pending write = newest
}

export function billShareMessage(
  bill: ElectricityBill,
  opts: { unitLabel?: string | undefined; sharePaise?: Paise | undefined; unitCount: number },
): string {
  const lines = [
    `Electricity bill${opts.unitLabel ? ` — ${opts.unitLabel}` : ''}`,
    `${formatCalendarDate(bill.fromDate)} to ${formatCalendarDate(bill.toDate)}`,
    `Meter: ${bill.previousReading} → ${bill.reading} = ${units(bill.unitsUsed ?? 0)}`,
    `${units(bill.unitsUsed ?? 0)} × ${rateLabel(bill.ratePaise)} = ${formatINR(bill.amountPaise ?? (0 as Paise))}`,
  ];
  if (opts.sharePaise !== undefined && opts.unitCount > 1) {
    lines.push(`Your share (meter shared by ${opts.unitCount} units): ${formatINR(opts.sharePaise)}`);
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
    if (!reading.trim() || !Number.isFinite(value) || value < 0) return setError('Enter the number shown on the meter.');
    if (!rate.trim() || !Number.isFinite(rateNum) || rateNum < 0) return setError('Enter the price per unit in ₹.');
    if (!DATE_RE.test(date)) return setError('Enter the date the meter was read.');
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
      setError('Could not save the reading. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  function handleSave() {
    const value = Number(reading);
    if (last && Number.isFinite(value) && value < last.reading) {
      Alert.alert(
        'Lower than the last reading',
        `The last reading was ${last.reading}. If the meter was replaced, save it anyway — no bill is worked out for that month.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save anyway', onPress: () => void save() },
        ],
      );
      return;
    }
    void save();
  }

  function confirmDeleteLast() {
    if (!last) return;
    Alert.alert('Delete this reading?', `${last.reading} on ${formatCalendarDate(last.date)}. You can enter it again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteDoc(meterReadingDocRef(last.id)).catch(e => reportError(e, 'meterReading.delete'));
        },
      },
    ]);
  }

  function shareBill(bill: ElectricityBill) {
    const message = billShareMessage(bill, { unitLabel, sharePaise: shareOf(bill), unitCount: sharingUnitIds.length });
    Share.share({ message }).catch(() => {});
  }

  return (
    <Card style={{ marginTop: theme.spacing.md, marginBottom: 0 }}>
      <View style={styles.header}>
        <ThemedText variant="subtitle">Electricity</ThemedText>
        <ThemedText variant="muted">
          {meterLabel}
          {sharingUnitIds.length > 1 ? ` · shared by ${sharingUnitIds.length} units` : ''}
        </ThemedText>
      </View>

      {last ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          Last reading {last.reading} on {formatCalendarDate(last.date)} · {rateLabel(last.ratePaise)}
        </ThemedText>
      ) : (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          Enter this month's meter reading to start. The bill is worked out from the next one.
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
              <ThemedText variant="body" style={{ fontWeight: '600' }}>
                {bill.amountPaise === null ? '—' : formatINR(bill.amountPaise)}
              </ThemedText>
            </View>
            <ThemedText variant="muted">
              {bill.unitsUsed === null
                ? `Meter went back (${bill.previousReading} → ${bill.reading}) — replaced?`
                : `${units(bill.unitsUsed)} × ${rateLabel(bill.ratePaise)}`}
              {share !== undefined ? ` · this unit's share ${formatINR(share)}` : ''}
            </ThemedText>
            <View style={styles.billActions}>
              {bill.amountPaise !== null ? (
                <Pressable onPress={() => shareBill(bill)} hitSlop={8} accessibilityRole="button">
                  <ThemedText variant="muted" style={{ ...styles.link, color: theme.colors.primary }}>
                    Share bill
                  </ThemedText>
                </Pressable>
              ) : null}
              {i === 0 && bill.readingId === last?.id ? (
                <Pressable onPress={confirmDeleteLast} hitSlop={8} accessibilityRole="button">
                  <ThemedText variant="error" style={styles.link}>
                    Delete reading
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
            Delete reading
          </ThemedText>
        </Pressable>
      ) : null}

      {adding ? (
        <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.sm }}>
          <DateField label="Read on" value={date} onChangeText={setDate} />
          <TextField label="Meter reading" value={reading} onChangeText={setReading} keyboardType="decimal-pad" />
          <TextField label="Price per unit (₹)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
          {error ? (
            <ThemedText variant="error">
              {error}
            </ThemedText>
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <ThemedButton title="Cancel" variant="secondary" onPress={() => setAdding(false)} disabled={saving} />
            </View>
            <View style={styles.flex}>
              <ThemedButton title={saving ? 'Saving…' : 'Save reading'} onPress={handleSave} disabled={saving} />
            </View>
          </View>
        </View>
      ) : (
        <View style={{ marginTop: theme.spacing.md }}>
          <ThemedButton title="Add meter reading" variant="secondary" onPress={startAdding} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap' },
  bill: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  billTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  billActions: { flexDirection: 'row', gap: 16, marginTop: 4 },
  link: { fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
});
