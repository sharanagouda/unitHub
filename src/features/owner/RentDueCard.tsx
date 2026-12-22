import { Pressable, StyleSheet, View } from 'react-native';
import { formatINR } from '@domain/money';
import { dueLabel, rentReminderText, type RentDue } from '@domain/rent/reminders';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { promptSendMessage } from '@lib/phoneActions';
import { useTheme } from '@ui/ThemeProvider';
import { ListRow } from '@ui/components/ListRow';
import { ThemedText } from '@ui/components/ThemedText';

/** How many rows Home shows before pointing at the Rent tab. */
const MAX_ROWS = 5;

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
  if (dues.length === 0) return null;
  const overdue = dues.filter(d => d.daysLate > 0).length;

  return (
    <View style={{ marginTop: theme.spacing.lg }}>
      <ThemedText variant="subtitle" style={{ marginBottom: theme.spacing.sm }}>
        {overdue > 0 ? `Rent due · ${overdue} overdue` : 'Rent due this week'}
      </ThemedText>
      {dues.slice(0, MAX_ROWS).map(due => {
        const tenancy = tenancies.find(t => t.id === due.tenancyId);
        if (!tenancy) return null;
        const label = unitLabel(tenancy.unitId);
        const months = due.months > 1 ? ` · ${due.months} months` : '';
        return (
          <ListRow
            key={due.tenancyId}
            title={label ? `${tenancy.tenantName} · Unit ${label}` : tenancy.tenantName}
            subtitle={`${formatINR(due.pendingPaise)}${months} · ${dueLabel(due.daysLate)}`}
            onPress={() => onOpenLedger(tenancy.id)}
            trailing={
              <Pressable
                onPress={() =>
                  promptSendMessage(
                    tenancy.tenantPhone,
                    rentReminderText({ tenantName: tenancy.tenantName, due, ...(ownerName ? { ownerName } : {}) }),
                    `Remind ${tenancy.tenantName}`,
                  )
                }
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remind ${tenancy.tenantName}`}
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
                  Remind
                </ThemedText>
              </Pressable>
            }
          />
        );
      })}
      {dues.length > MAX_ROWS ? (
        <Pressable onPress={onSeeAll} hitSlop={8}>
          <ThemedText variant="label" style={{ color: theme.colors.primary }}>
            {`See all ${dues.length} in the Rent tab`}
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  remind: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 },
});
