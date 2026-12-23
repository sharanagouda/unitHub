import { View } from 'react-native';
import { formatCalendarDate, todayIST } from '@domain/dates';
import { agreementsEndingSoon } from '@domain/rent/agreements';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { ListRow } from '@ui/components/ListRow';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, agreementText } from '@i18n';

/**
 * Owner Home: rental agreements ending within a month (or already lapsed
 * without the end date being moved on). Tapping one opens Edit tenant,
 * where renewing is just setting the new end date. Renders nothing when
 * none are due — so owners who don't record agreement dates never see it.
 */
export function AgreementsCard({
  tenancies,
  onOpen,
}: {
  tenancies: readonly TenancyDoc[];
  onOpen: (tenancyId: string) => void;
}) {
  const theme = useTheme();
  const t = useT();
  const due = agreementsEndingSoon(tenancies, todayIST());
  if (due.length === 0) return null;
  return (
    <View style={{ marginTop: theme.spacing.lg }}>
      <ThemedText variant="subtitle" style={{ marginBottom: theme.spacing.sm }}>
        {t('agreement.title')}
      </ThemedText>
      {due.map(a => (
        <ListRow
          key={a.tenancyId}
          title={a.tenantName}
          subtitle={`${formatCalendarDate(a.endDate)} · ${agreementText(t, a.daysLeft)}`}
          trailing={<Badge label={a.daysLeft < 0 ? t('agreement.lapsed') : t('agreement.renew')} tone={a.daysLeft < 0 ? 'danger' : 'warning'} />}
          onPress={() => onOpen(a.tenancyId)}
        />
      ))}
    </View>
  );
}
