import { getStorage, type FirebaseStorage } from '@react-native-firebase/storage';

let instance: FirebaseStorage | undefined;

/** The default-app Storage instance, created once and reused. */
export function storageInstance(): FirebaseStorage {
  instance ??= getStorage();
  return instance;
}
