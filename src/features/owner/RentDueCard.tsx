import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatMoney } from '@domain/money';
import { rentReminderText, type RentDue } from '@domain/rent/reminders';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { promptSendMessage } from '@lib/phoneActions';
import { useTheme } from '@ui/ThemeProvider';
import { ListRow } from '@ui/components/ListRow';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, dueText } from '@i18n';

/** How many rows Home shows at once; the rest scroll inside the card. */
const VISIBLE_ROWS = 4;

interface Props {
  dues: readonly RentDue[];
  tenancies: readonly TenancyDoc[];
  unitLabel: (unitId: string) => string | undefined;
  ownerName?: string;
  onOpenLedger: (tenancyId: string) => void;
  onSeeAll: () => void;
}

/**
 * Owner Home's "Due soon" list: tenancies with rent overdue or due within a
 * week, most overdue first, each with a Remind button that opens WhatsApp or
 * SMS with a friendly message filled in. Hidden by the "Rent reminders"
 * switch in More, and when nothing is due.
 */
export function RentDueCard({ dues, tenancies, unitLabel, ownerName, onOpenLedger, onSeeAll }: Props) {
  const theme = useTheme();
  const t = useT();
  // Heights of the first VISIBLE_ROWS rows, measured on layout, so the list is
  // capped at exactly that many rows whatever the font size.
  const [rowHeights, setRowHeights] = useState<number[]>([]);
  if (dues.length === 0) return null;
  const overdue = dues.filter(d => d.daysLate > 0).length;
  const rows = dues.flatMap(due => {
    const tenancy = tenancies.find(tn => tn.id === due.tenancyId);
    return tenancy ? [{ due, tenancy }] : [];
  });
  const scrolls = rows.length > VISIBLE_ROWS;
  const measured = rowHeights.slice(0, VISIBLE_ROWS);
  const maxHeight =
    scrolls && measured.length === VISIBLE_ROWS && measured.every(h => h > 0)
      ? measured.reduce((a, b) => a + b, 0)
      : undefined;

  return (
    <View style={{ marginTop: theme.spacing.lg }}>
      <ThemedText variant="subtitle" style={{ marginBottom: theme.spacing.sm }}>
        {overdue > 0 ? t('rentDue.titleOverdue', { n: overdue }) : t('rentDue.titleWeek')}
      </ThemedText>
      <ScrollView
        style={maxHeight ? { maxHeight } : undefined}
        scrollEnabled={scrolls}
        nestedScrollEnabled
        showsVerticalScrollIndicator={scrolls}
      >
        {rows.map(({ due, tenancy }, i) => {
          const label = unitLabel(tenancy.unitId);
          const months = due.months > 1 ? ` · ${t('rentDue.months', { n: due.months })}` : '';
          return (
            <View
              key={due.tenancyId}
              onLayout={
                i < VISIBLE_ROWS
                  ? e => {
                      const h = e.nativeEvent.layout.height;
                      setRowHeights(prev => {
                        if (prev[i] === h) return prev;
                        const next = [...prev];
                        next[i] = h;
                        return next;
                      });
                    }
                  : undefined
              }
            >
              <ListRow
                title={label ? t('unit.row', { name: tenancy.tenantName, unit: label }) : tenancy.tenantName}
                subtitle={`${formatMoney(due.pendingPaise)}${months} · ${dueText(t, due.daysLate)}`}
                onPress={() => onOpenLedger(tenancy.id)}
                trailing={
                  <Pressable
                    onPress={() =>
                      promptSendMessage(
                        tenancy.tenantPhone,
                        rentReminderText({ tenantName: tenancy.tenantName, due, ...(ownerName ? { ownerName } : {}) }),
                        t('rentDue.remindName', { name: tenancy.tenantName }),
                      )
                    }
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t('rentDue.remindName', { name: tenancy.tenantName })}
                    style={({ pressed }) => [
                      styles.remind,
                      {
                        borderColor: due.daysLate > 0 ? theme.colors.danger : theme.colors.primary,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <ThemedText
                      variant="label"
                      style={{ color: due.daysLate > 0 ? theme.colors.danger : theme.colors.primary }}
                    >
                      {t('rentDue.remind')}
                    </ThemedText>
                  </Pressable>
                }
              />
            </View>
          );
        })}
      </ScrollView>
      {scrolls ? (
        <Pressable onPress={onSeeAll} hitSlop={8}>
          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
            {t('rentDue.seeAll', { n: dues.length })}
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  remind: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 },
});
