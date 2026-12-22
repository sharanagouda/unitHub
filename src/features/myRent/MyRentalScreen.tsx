import { useMemo } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { deleteDoc } from '@react-native-firebase/firestore';
import { generatePDF } from 'react-native-html-to-pdf';
import RNShare from 'react-native-share';
import { formatCalendarDate, periodKeyLabel, todayIST } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { formatINR, paise } from '@domain/money';
import { formatRentReceiptHtml } from '@domain/export/invoice';
import { METHOD_LABEL } from '@domain/export/statement';
import { myRentMonths, myRentReceiptInput, type MyRentMonth } from '@domain/rent/myRent';
import { dueMonthsFromMyRent, onTimeRecord, onTimeSummary } from '@domain/rent/onTime';
import { myRentalDocRef, myRentPaymentDocRef, myRentPaymentsByUser, userDocRef } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { reportError } from '@lib/crashReporting';
import { formatIndianPhone } from '@lib/authErrors';
import { promptCallOrShare } from '@lib/phoneActions';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { Card } from '@ui/components/Card';
import { Icon } from '@ui/components/Icon';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { STATUS_LABEL, STATUS_TONE, toMyRental, toMyRentPayment } from './shared';

interface Props {
  uid: string;
  rentalId: string;
  navigation: {
    navigate: (route: 'AddMyRental' | 'RecordMyRentPayment', params: { rentalId: string }) => void;
  };
}

/** One rental the owner pays for: details, then every month with what's paid. */
export function MyRentalScreen({ uid, rentalId, navigation }: Props) {
  const theme = useTheme();
  const userId = useMemo(() => asUserId(uid), [uid]);
  const { data: rental, loading } = useDoc(useMemo(() => myRentalDocRef(rentalId), [rentalId]));
  const { data: me } = useDoc(useMemo(() => userDocRef(userId), [userId]));
  const { data: paymentDocs } = useCollection(useMemo(() => myRentPaymentsByUser(userId), [userId]));

  if (loading && !rental) return <CenteredMessage text="Loading…" />;
  if (!rental) return <CenteredMessage text="This rental no longer exists." />;

  const domainRental = toMyRental(rental);
  const payments = paymentDocs.filter(p => p.rentalId === rental.id).map(toMyRentPayment);
  const months = myRentMonths(domainRental, payments, todayIST());
  const pending = months.reduce((n, m) => n + m.pendingPaise, 0);
  const onTimeLine = onTimeSummary(onTimeRecord(dueMonthsFromMyRent(months, payments), todayIST()));

  async function shareReceipt(month: MyRentMonth) {
    if (!rental) return;
    if (month.paidPaise <= 0) {
      Alert.alert('No payment yet', `Record a payment for ${periodKeyLabel(month.key)} to share its rent receipt.`);
      return;
    }
    const input = myRentReceiptInput(domainRental, month, payments);
    const html = formatRentReceiptHtml(input.row, input.payments, {
      tenantName: me?.name?.trim() || 'Tenant',
      ownerName: rental.landlordName,
      propertyAddress: rental.address,
      receiptNo: month.number,
      generatedOn: todayIST(),
      ...(rental.landlordPan ? { ownerPan: rental.landlordPan } : {}),
    });
    try {
      const { filePath } = await generatePDF({ html, fileName: `rent-receipt-${month.key}`, base64: false });
      await RNShare.open({ url: `file://${filePath}`, type: 'application/pdf', failOnCancel: false });
    } catch (err) {
      // failOnCancel: false — reaching here is a real failure, not a cancel.
      reportError(err, 'my-rent receipt pdf');
      Alert.alert('Could not create the receipt', 'Please try again.');
    }
  }

  function confirmDeletePayment(id: string, label: string) {
    Alert.alert('Delete this payment?', label, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteDoc(myRentPaymentDocRef(id)).catch(() => {}) },
    ]);
  }

  return (
    <Screen>
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        <Card>
          <View style={styles.row}>
            <ThemedText variant="subtitle" style={styles.flex}>
              {rental.landlordName}
            </ThemedText>
            <Pressable
              onPress={() => navigation.navigate('AddMyRental', { rentalId: rental.id })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Edit rental"
            >
              <Icon name="edit" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
          {rental.landlordPhone ? (
            <Pressable onPress={() => promptCallOrShare(rental.landlordPhone ?? '', rental.landlordName)} hitSlop={4}>
              <ThemedText variant="body" style={{ color: theme.colors.primary, marginTop: theme.spacing.xs }}>
                {formatIndianPhone(rental.landlordPhone)}
              </ThemedText>
            </Pressable>
          ) : null}
          {rental.landlordPan ? <ThemedText variant="muted">{`PAN: ${rental.landlordPan}`}</ThemedText> : null}
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {rental.address}
          </ThemedText>
          <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
            {`${formatINR(rental.rentPaise)}/month · due on the ${rental.dueDay}${ordinal(rental.dueDay)}`}
          </ThemedText>
          <ThemedText variant="muted">
            {`Since ${formatCalendarDate(rental.startDate)}${rental.endDate ? ` · moved out ${formatCalendarDate(rental.endDate)}` : ''}`}
          </ThemedText>
          <ThemedText
            variant="body"
            style={{ marginTop: theme.spacing.sm, color: pending > 0 ? theme.colors.danger : theme.colors.text }}
          >
            {pending > 0 ? `Pending: ${formatINR(paise(pending))}` : 'All paid up'}
          </ThemedText>
          {onTimeLine ? <ThemedText variant="muted">{onTimeLine}</ThemedText> : null}
        </Card>

        <View style={{ marginVertical: theme.spacing.md }}>
          <ThemedButton title="Record payment" onPress={() => navigation.navigate('RecordMyRentPayment', { rentalId: rental.id })} />
        </View>

        {months.map(month => {
          const monthPayments = payments.filter(p => p.monthKey === month.key);
          return (
            <Card key={month.key}>
              <View style={styles.row}>
                <ThemedText variant="body" style={styles.flex}>
                  {periodKeyLabel(month.key)}
                </ThemedText>
                <Badge label={STATUS_LABEL[month.status]} tone={STATUS_TONE[month.status]} />
                <Pressable
                  onPress={() => shareReceipt(month)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Share ${periodKeyLabel(month.key)} receipt`}
                  style={{ marginLeft: theme.spacing.sm }}
                >
                  <Icon name="share" size={20} color={theme.colors.primary} />
                </Pressable>
              </View>
              <ThemedText variant="muted">
                {`Paid ${formatINR(month.paidPaise)} of ${formatINR(month.rentPaise)} · due ${formatCalendarDate(month.dueDate)}`}
              </ThemedText>
              {monthPayments.map(p => {
                const label = `${formatCalendarDate(p.paidOn)} · ${METHOD_LABEL[p.method]} · ${formatINR(p.amountPaise)}`;
                return (
                  <Pressable key={p.id} onLongPress={() => confirmDeletePayment(p.id, label)}>
                    <ThemedText variant="label" style={{ marginTop: theme.spacing.xs }}>
                      {`• ${label}${p.note ? ` — ${p.note}` : ''}`}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </Card>
          );
        })}
        {months.length > 0 ? (
          <ThemedText variant="muted" style={{ textAlign: 'center', marginVertical: theme.spacing.md }}>
            Long-press a payment to delete it.
          </ThemedText>
        ) : null}
      </ScreenScrollView>
    </Screen>
  );
}

function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return 'th';
  return ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
