import { Alert, Linking, Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';

/** Tapping a phone number offers Call (via the `tel:` scheme), Copy, or
 *  Share. Shared by every screen that shows a tenant's or owner's phone
 *  number (LedgerScreen, TenantHomeScreen's owner-contact card), so the one
 *  Call/Copy/Share/Cancel behavior stays consistent everywhere. */
export function promptCallOrShare(phone: string): void {
  Alert.alert(phone, undefined, [
    { text: 'Call', onPress: () => Linking.openURL(`tel:${phone}`) },
    { text: 'Copy', onPress: () => Clipboard.setString(phone) },
    { text: 'Share', onPress: () => Share.share({ message: phone }) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
