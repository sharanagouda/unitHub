import { Alert, Linking, Share } from 'react-native';

/** Tapping a phone number offers Call (via the `tel:` scheme) or Share — the
 *  OS share sheet's own Copy action covers "copy the number" without a new
 *  clipboard dependency. Shared by every screen that shows a tenant's or
 *  owner's phone number (LedgerScreen, TenantHomeScreen's owner-contact
 *  card), so the one Call/Share/Cancel behavior stays consistent everywhere. */
export function promptCallOrShare(phone: string): void {
  Alert.alert(phone, undefined, [
    { text: 'Call', onPress: () => Linking.openURL(`tel:${phone}`) },
    { text: 'Share', onPress: () => Share.share({ message: phone }) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
