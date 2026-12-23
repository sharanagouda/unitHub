import { useMemo } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { deleteDoc } from '@react-native-firebase/firestore';
import { generatePDF } from 'react-native-html-to-pdf';
import RNShare from 'react-native-share';
import { formatCalendarDate, periodKeyLabel, todayIST } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { formatMoney, paise } from '@domain/money';
import { formatRentReceiptHtml } from '@domain/export/invoice';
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
import { useT } from '@i18n';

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
  const t = useT();
  const userId = useMemo(() => asUserId(uid), [uid]);
  const { data: rental, loading } = useDoc(useMemo(() => myRentalDocRef(rentalId), [rentalId]));
  const { data: me } = useDoc(useMemo(() => userDocRef(userId), [userId]));
  const { data: paymentDocs } = useCollection(useMemo(() => myRentPaymentsByUser(userId), [userId]));

  if (loading && !rental) return <CenteredMessage text={t('common.loading')} />;
  if (!rental) return <CenteredMessage text={t('myRent.gone')} />;

  const domainRental = toMyRental(rental);
  const payments = paymentDocs.filter(p => p.rentalId === rental.id).map(toMyRentPayment);
  const months = myRentMonths(domainRental, payments, todayIST());
  const pending = months.reduce((n, m) => n + m.pendingPaise, 0);
  const onTimeLine = onTimeSummary(onTimeRecord(dueMonthsFromMyRent(months, payments), todayIST()));

  async function shareReceipt(month: MyRentMonth) {
    if (!rental) return;
    if (month.paidPaise <= 0) {
      Alert.alert(t('ledger.noPaymentTitle'), t('ledger.noPaymentBody', { month: periodKeyLabel(month.key) }));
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
      Alert.alert(t('ledger.receiptError'), t('common.tryAgain'));
    }
  }

  function confirmDeletePayment(id: string, label: string) {
    Alert.alert(t('myRent.deletePayment'), label, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => deleteDoc(myRentPaymentDocRef(id)).catch(() => {}) },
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
              accessibilityLabel={t('myRent.edit')}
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
          {rental.landlordPan ? <ThemedText variant="muted">{t('myRent.pan2', { pan: rental.landlordPan })}</ThemedText> : null}
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {rental.address}
          </ThemedText>
          <ThemedText variant="body" style={{ marginTop: theme.spacing.xs }}>
            {t('myRent.rentDue', { amount: formatMoney(rental.rentPaise), day: rental.dueDay })}
          </ThemedText>
          <ThemedText variant="muted">
            {rental.endDate
              ? t('myRent.sinceMoved', { date: formatCalendarDate(rental.startDate), end: formatCalendarDate(rental.endDate) })
              : t('myRent.sinceLine', { date: formatCalendarDate(rental.startDate) })}
          </ThemedText>
          <ThemedText
            variant="body"
            style={{ marginTop: theme.spacing.sm, color: pending > 0 ? theme.colors.danger : theme.colors.text }}
          >
            {pending > 0 ? t('myRent.pending', { amount: formatMoney(paise(pending)) }) : t('myRent.allPaid')}
          </ThemedText>
          {onTimeLine ? <ThemedText variant="muted">{onTimeLine}</ThemedText> : null}
        </Card>

        <View style={{ marginVertical: theme.spacing.md }}>
          <ThemedButton title={t('myRent.record')} onPress={() => navigation.navigate('RecordMyRentPayment', { rentalId: rental.id })} />
        </View>

        {months.map(month => {
          const monthPayments = payments.filter(p => p.monthKey === month.key);
          return (
            <Card key={month.key}>
              <View style={styles.row}>
                <ThemedText variant="body" style={styles.flex}>
                  {periodKeyLabel(month.key)}
                </ThemedText>
                <Badge label={t(STATUS_LABEL[month.status])} tone={STATUS_TONE[month.status]} />
                <Pressable
                  onPress={() => shareReceipt(month)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('myRent.shareReceipt', { month: periodKeyLabel(month.key) })}
                  style={{ marginLeft: theme.spacing.sm }}
                >
                  <Icon name="share" size={20} color={theme.colors.primary} />
                </Pressable>
              </View>
              <ThemedText variant="muted">
                {t('myRent.paidOf', { paid: formatMoney(month.paidPaise), rent: formatMoney(month.rentPaise), date: formatCalendarDate(month.dueDate) })}
              </ThemedText>
              {monthPayments.map(p => {
                const label = `${formatCalendarDate(p.paidOn)} · ${t(`method.${p.method}`)} · ${formatMoney(p.amountPaise)}`;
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
          <ThemedText variant="muted" style={{ ...styles.textCenter, marginVertical: theme.spacing.md }}>
            {t('myRent.longPress')}
          </ThemedText>
        ) : null}
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
