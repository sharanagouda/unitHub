import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { addMonthsToKey, calendarDate, firstOfMonth, lastOfMonth, toPeriodKey, todayIST, type CalendarDate } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { buildRentReport } from '@domain/export/rentReport';
import { propertiesByOwner, rentPaymentsByOwner, rentPeriodsByOwner, tenanciesByOwner, unitsByOwner } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { reportError } from '@lib/crashReporting';
import { shareXlsx } from '@lib/xlsx';
import { useTheme } from '@ui/ThemeProvider';
import { DateField } from '@ui/components/DateField';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, type StringKey } from '@i18n';

interface Props {
  uid: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Indian financial year (1 Apr – 31 Mar) containing `d`, shifted by `offset` years. */
function financialYear(d: CalendarDate, offset = 0): [CalendarDate, CalendarDate] {
  const y = Number(d.slice(0, 4));
  const startYear = (Number(d.slice(5, 7)) >= 4 ? y : y - 1) + offset;
  return [calendarDate(`${startYear}-04-01`), calendarDate(`${startYear + 1}-03-31`)];
}

/** quickRanges' labels stay English (tests, keys); shown translated. */
const QUICK_RANGE_KEY: Record<string, StringKey> = {
  'This month': 'common.thisMonth',
  'Last month': 'export.lastMonth',
  'This FY': 'export.thisFy',
  'Last FY': 'export.lastFy',
};

export function quickRanges(today: CalendarDate): ReadonlyArray<{ label: string; range: [CalendarDate, CalendarDate] }> {
  const thisMonth = toPeriodKey(today);
  const lastMonth = addMonthsToKey(thisMonth, -1);
  return [
    { label: 'This month', range: [firstOfMonth(thisMonth), today] },
    { label: 'Last month', range: [firstOfMonth(lastMonth), lastOfMonth(lastMonth)] },
    { label: 'This FY', range: [financialYear(today)[0], today] },
    { label: 'Last FY', range: financialYear(today, -1) },
  ];
}

/**
 * Owner's rent report for a From–To range, downloaded as an Excel (.xlsx)
 * file: Summary, Rent by month, Payments and Tenants sheets — see
 * @domain/export/rentReport.
 */
export function ExportRentScreen({ uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const ownerId = useMemo(() => asUserId(uid), [uid]);
  const today = todayIST();

  const [range, setRange] = useState<[string, string]>(() => [financialYear(today)[0], today]);
  // DateField seeds its text once at mount, so a quick-range pick remounts both fields.
  const [rangeVersion, setRangeVersion] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tenancies = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));
  const periods = useCollection(useMemo(() => rentPeriodsByOwner(ownerId), [ownerId]));
  const payments = useCollection(useMemo(() => rentPaymentsByOwner(ownerId), [ownerId]));
  const units = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));
  const properties = useCollection(useMemo(() => propertiesByOwner(ownerId), [ownerId]));

  const loading = [tenancies, periods, payments, units, properties].some(c => c.loading);
  const [from, to] = range;
  const datesValid = DATE_RE.test(from) && DATE_RE.test(to);
  const rangeError = datesValid && from > to ? t('export.rangeError') : null;
  const canExport = datesValid && !rangeError && !loading && !exporting;

  function pickRange(next: [CalendarDate, CalendarDate]) {
    setRange(next);
    setRangeVersion(v => v + 1);
    setError(null);
  }

  async function handleExport() {
    if (!canExport) return;
    setExporting(true);
    setError(null);
    try {
      const sheets = buildRentReport({
        from: calendarDate(from),
        to: calendarDate(to),
        today,
        tenancies: tenancies.data,
        units: units.data,
        properties: properties.data,
        periods: periods.data,
        payments: payments.data,
      });
      await shareXlsx({ sheets, filename: `UnitHub-rent-${from}-to-${to}`, title: t('export.shareTitle') });
    } catch (err) {
      reportError(err, 'excel export');
      setError(err instanceof Error ? err.message : t('export.error'));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('export.intro')}
        </ThemedText>

        <View style={[styles.chips, { gap: theme.spacing.xs, marginBottom: theme.spacing.md }]}>
          {quickRanges(today).map(q => {
            const selected = q.range[0] === from && q.range[1] === to;
            return (
              <Pressable
                key={q.label}
                onPress={() => pickRange(q.range)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: selected ? theme.colors.primary : theme.colors.surface,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <ThemedText variant="label" style={{ color: selected ? theme.colors.onPrimary : theme.colors.text }}>
                  {t(QUICK_RANGE_KEY[q.label] ?? 'common.thisMonth')}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        <DateField key={`from-${rangeVersion}`} label={t('export.from')} value={from} onChangeText={v => setRange([v, to])} />
        <DateField key={`to-${rangeVersion}`} label={t('export.to')} value={to} onChangeText={v => setRange([from, v])} />

        {rangeError || error ? (
          <ThemedText variant="error" style={{ marginBottom: theme.spacing.md }}>
            {rangeError ?? error}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={exporting ? t('export.preparing') : loading ? t('export.loadingData') : t('rentList.downloadExcel')}
          onPress={handleExport}
          disabled={!canExport}
        />

        <ThemedText variant="muted" style={{ marginTop: theme.spacing.md }}>
          Sheets: Summary · Rent by month · Payments · Tenants
        </ThemedText>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
});
