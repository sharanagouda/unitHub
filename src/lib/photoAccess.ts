import { Alert, Linking } from 'react-native';
import type { ImagePickerResponse } from 'react-native-image-picker';

/**
 * Explains a camera/photo-access failure from react-native-image-picker and
 * offers a way to fix it. Returns true when it handled the response.
 *
 * Android needs no app permission here: the gallery is the system photo
 * picker, and "Camera" hands off to the camera app, which holds its own
 * permission (the manifest declares no CAMERA permission on purpose — doing
 * so would force a runtime prompt). iOS asks on first use (Info.plist), and
 * once the user has said no it can only be turned back on in Settings — so
 * that's where this sends them.
 */
export function handlePhotoAccessError(response: ImagePickerResponse, source: 'camera' | 'gallery'): boolean {
  if (response.errorCode === 'permission') {
    Alert.alert(
      source === 'camera' ? 'Allow camera access' : 'Allow photo access',
      source === 'camera'
        ? 'UnitHub needs your permission to use the camera. Turn on Camera for UnitHub in Settings, then try again.'
        : 'UnitHub needs your permission to read photos. Turn on Photos for UnitHub in Settings, then try again.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
      ],
    );
    return true;
  }
  if (response.errorCode === 'camera_unavailable') {
    Alert.alert('Camera not available', 'This device has no camera app that UnitHub can use. Choose from the gallery instead.');
    return true;
  }
  return false;
}
