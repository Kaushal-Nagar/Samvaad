import {Alert, Linking, PermissionsAndroid, Platform, type Permission} from 'react-native';

export type PermissionOutcome = 'granted' | 'denied' | 'blocked';

const MEDIA: Permission[] = [
  PermissionsAndroid.PERMISSIONS.CAMERA,
  PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
];

/**
 * Camera + microphone are required for a call. "blocked" means the user chose
 * "Don't ask again" – only the system settings screen can re-grant it.
 */
export async function requestMediaPermissions(): Promise<PermissionOutcome> {
  if (Platform.OS !== 'android') {
    return 'granted';
  }
  const result = await PermissionsAndroid.requestMultiple(MEDIA);
  const values = MEDIA.map(p => result[p]);
  if (values.every(v => v === PermissionsAndroid.RESULTS.GRANTED)) {
    return 'granted';
  }
  if (values.some(v => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) {
    return 'blocked';
  }
  return 'denied';
}

export async function hasMediaPermissions(): Promise<boolean> {
  const checks = await Promise.all(MEDIA.map(p => PermissionsAndroid.check(p)));
  return checks.every(Boolean);
}

/** Best effort: used for the incoming-call notification and the ongoing-call notification. */
export async function requestNotificationPermission(): Promise<void> {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
}

/** Explains a denial; offers the Settings screen when the permission is blocked. */
export function showPermissionHelp(outcome: Exclude<PermissionOutcome, 'granted'>) {
  Alert.alert(
    'Camera & microphone needed',
    outcome === 'blocked'
      ? 'Permission was permanently denied. Enable Camera and Microphone for this app in Settings, then try again.'
      : 'A video call needs access to your camera and microphone.',
    outcome === 'blocked'
      ? [
          {text: 'Cancel', style: 'cancel'},
          {text: 'Open Settings', onPress: () => Linking.openSettings()},
        ]
      : [{text: 'OK'}],
  );
}

/** @returns true when permissions are usable now. */
export async function ensureMediaPermissions(): Promise<boolean> {
  const outcome = await requestMediaPermissions();
  if (outcome === 'granted') {
    return true;
  }
  showPermissionHelp(outcome);
  return false;
}
