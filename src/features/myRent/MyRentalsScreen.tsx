import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { todayIST } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { formatMoney, paise } from '@domain/money';
import { myRentMonths } from '@domain/rent/myRent';
import { myRentalsByUser, myRentPaymentsByUser } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { Card } from '@ui/components/Card';
import { EmptyState } from '@ui/components/EmptyState';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { STATUS_LABEL, STATUS_TONE, toMyRental, toMyRentPayment } from './shared';
import { useT } from '@i18n';

interface Props {
  uid: string;
  navigation: { navigate: (route: 'AddMyRental' | 'MyRental', params?: { rentalId?: string }) => void };
}

/** "Rent I pay" — the places the signed-in owner rents themselves. */
export function MyRentalsScreen({ uid, navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const userId = useMemo(() => asUserId(uid), [uid]);
  const rentals = useCollection(useMemo(() => myRentalsByUser(userId), [userId]));
  const payments = useCollection(useMemo(() => myRentPaymentsByUser(userId), [userId]));
  const today = todayIST();

  if (rentals.loading && rentals.data.length === 0) return <CenteredMessage text={t('common.loading')} />;
  if (rentals.error) return <CenteredMessage text={t('myRent.loadError', { error: rentals.error.message })} />;

  const allPayments = payments.data.map(toMyRentPayment);
  const sorted = [...rentals.data].sort((a, b) => Number(!!a.endDate) - Number(!!b.endDate));

  return (
    <Screen>
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('myRent.intro')}
        </ThemedText>
        {sorted.length === 0 ? (
          <EmptyState title={t('myRent.emptyTitle')} message={t('myRent.emptyBody')} />
        ) : (
          sorted.map(doc => {
            const months = myRentMonths(toMyRental(doc), allPayments, today);
            const latest = months[0];
            const pending = months.reduce((n, m) => n + m.pendingPaise, 0);
            return (
              <Pressable key={doc.id} onPress={() => navigation.navigate('MyRental', { rentalId: doc.id })}>
                {({ pressed }) => (
                  <Card style={pressed ? styles.pressed : styles.unpressed}>
                    <View style={styles.row}>
                      <ThemedText variant="subtitle" style={styles.flex} numberOfLines={1}>
                        {doc.landlordName}
                      </ThemedText>
                      {doc.endDate ? (
                        <Badge label={t('status.ended')} tone="neutral" />
                      ) : latest ? (
                        <Badge label={t(STATUS_LABEL[latest.status])} tone={STATUS_TONE[latest.status]} />
                      ) : null}
                    </View>
                    <ThemedText variant="muted" numberOfLines={2} style={{ marginTop: theme.spacing.xs }}>
                      {doc.address}
                    </ThemedText>
                    <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
                      {t('myRent.perMonth', { amount: formatMoney(doc.rentPaise) })}
                      {pending > 0 ? t('myRent.pendingShort', { amount: formatMoney(paise(pending)) }) : ''}
                    </ThemedText>
                  </Card>
                )}
              </Pressable>
            );
          })
        )}
        <View style={{ marginTop: theme.spacing.md }}>
          <ThemedButton title={t('myRent.addRental')} onPress={() => navigation.navigate('AddMyRental')} />
        </View>
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  unpressed: { opacity: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
