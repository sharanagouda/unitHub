import { Pressable, View } from 'react-native';
import { useMMKVString } from 'react-native-mmkv';
import { addMonths, formatCalendarDate, todayIST } from '@domain/dates';
import { rentReviewsDue } from '@domain/rent/agreements';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { useTheme } from '@ui/ThemeProvider';
import { ListRow } from '@ui/components/ListRow';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

/** MMKV: tenancy id → the day its rent-review reminder comes back ("Later"). */
export const RENT_REVIEW_SNOOZE_KEY = 'unithub.rentReviewSnooze';
/** "Later" hides a tenancy's review for this long. */
const SNOOZE_MONTHS = 3;

function parse(raw: string | undefined): Record<string, string> {
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' ? (value as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * Owner Home: tenants whose rent hasn't changed in 11 months — time to
 * review it (DECISIONS #30). Tapping one opens Change rent; "Later" hides it
 * for three months, on this phone. Renders nothing when none are due.
 */
export function RentReviewCard({
  tenancies,
  onOpen,
}: {
  tenancies: readonly TenancyDoc[];
  onOpen: (tenancyId: string) => void;
}) {
  const theme = useTheme();
  const t = useT();
  const [raw, setRaw] = useMMKVString(RENT_REVIEW_SNOOZE_KEY);
  const snoozed = parse(raw);
  const today = todayIST();
  const due = rentReviewsDue(tenancies, today, snoozed);
  if (due.length === 0) return null;

  function later(tenancyId: string) {
    // Keep only snoozes still running, so the map doesn't grow forever.
    const live = Object.fromEntries(Object.entries(snoozed).filter(([, until]) => until > today));
    setRaw(JSON.stringify({ ...live, [tenancyId]: addMonths(today, SNOOZE_MONTHS) }));
  }

  return (
    <View style={{ marginTop: theme.spacing.lg }}>
      <ThemedText variant="subtitle">{t('rentReview.title')}</ThemedText>
      <ThemedText variant="muted" style={{ marginBottom: theme.spacing.sm }}>
        {t('rentReview.hint')}
      </ThemedText>
      {due.map(r => (
        <ListRow
          key={r.tenancyId}
          title={r.tenantName}
          subtitle={t('rentReview.since', { date: formatCalendarDate(r.since) })}
          onPress={() => onOpen(r.tenancyId)}
          trailing={
            <Pressable onPress={() => later(r.tenancyId)} hitSlop={8} accessibilityRole="button">
              <ThemedText variant="label" style={{ color: theme.colors.textMuted }}>
                {t('rentReview.later')}
              </ThemedText>
            </Pressable>
          }
        />
      ))}
    </View>
  );
}
