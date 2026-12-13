import { Alert, Linking, Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { formatIndianPhone } from './authErrors';

/** "Rahul Sharma\n+91 98765 43210" — or just the number when there's no name. */
export function contactText(phone: string, name?: string): string {
  const number = formatIndianPhone(phone);
  const trimmed = name?.trim();
  return trimmed ? `${trimmed}\n${number}` : number;
}

/** Tapping a phone number shows the contact's name and number with Call,
 *  Copy / Share (copies name + number, then opens the share sheet), and
 *  Cancel. Three buttons on purpose — Android's Alert shows at most three.
 *  Shared by every screen that shows a tenant's or owner's phone number
 *  (LedgerScreen, TenantHomeScreen's owner-contact card). */
export function promptCallOrShare(phone: string, name?: string): void {
  const trimmed = name?.trim();
  Alert.alert(trimmed || formatIndianPhone(phone), trimmed ? formatIndianPhone(phone) : undefined, [
    { text: 'Call', onPress: () => Linking.openURL(`tel:${phone}`) },
    {
      text: 'Copy / Share',
      onPress: () => {
        const text = contactText(phone, name);
        Clipboard.setString(text);
        Share.share({ message: text }).catch(() => {});
      },
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
