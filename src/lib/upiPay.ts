import { Alert, Linking } from 'react-native';
import { currentT as t } from '@i18n';
import { formatMoney } from '@domain/money';
import { upiPayUrl, type UpiPayment } from '@domain/upi';

/**
 * Asks "Pay ₹X to Suresh (suresh@ybl)?", then opens the phone's UPI apps
 * (GPay, PhonePe, Paytm, BHIM, bank apps) with the payee and amount filled
 * in (DECISIONS #30). Android shows its own "Pay with" chooser when there
 * are several. If none is installed, says so. The tenant confirms with
 * their own UPI PIN; UnitHub never sees the payment, so the owner still
 * records it.
 */
export function openUpiPay(payment: UpiPayment, ownerPhone?: string): void {
  // The owner's name, or their phone when they haven't saved one, so the
  // tenant always sees who the money goes to.
  const owner = payment.payeeName?.trim() || ownerPhone?.trim();
  const lines = [
    ...(owner ? [t('upi.confirmOwner', { name: owner })] : []),
    t('upi.confirmUpi', { upiId: payment.upiId }),
    t('upi.confirmFor', { note: payment.note }),
  ];
  Alert.alert(
    t('upi.confirmTitle', { amount: formatMoney(payment.amountPaise) }),
    lines.join('\n'),
    [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('upi.openApp'),
        onPress: () => {
          Linking.openURL(upiPayUrl(payment)).catch(() => Alert.alert(t('upi.noAppTitle'), t('upi.noAppBody')));
        },
      },
    ],
  );
}
