/**
 * Live rest countdown in the notification shade, and the permission that lets
 * the end-of-rest alarm ring on time (Android only).
 *
 * The native module only exists in builds made after it was added: on iOS,
 * Expo Go or an older build every call is a harmless no-op.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface RestTimerNotificationNative {
  show(endAtMs: number, title: string, body: string, channelName: string): boolean;
  dismiss(): void;
  // Missing in builds made before exact alarms.
  canRingOnTime?(): boolean;
  openExactAlarmSettings?(): boolean;
}

const native = Platform.OS === 'android'
  ? requireOptionalNativeModule<RestTimerNotificationNative>('RestTimerNotification')
  : null;

export const LIVE_COUNTDOWN_SUPPORTED = native != null;

/** Show or update the countdown to `endAtMs`. Returns false if it couldn't be shown. */
export function showLiveCountdown(endAtMs: number, title: string, body: string, channelName: string): boolean {
  if (!native) return false;
  try {
    return native.show(endAtMs, title, body, channelName);
  } catch (e) {
    console.warn('[rest] Live countdown failed:', e);
    return false;
  }
}

export function dismissLiveCountdown(): void {
  try {
    native?.dismiss();
  } catch {
    // Nothing to clean up.
  }
}

/**
 * False when Android may delay the end-of-rest alarm because "Alarms &
 * reminders" is off for this app. True everywhere else, including iOS (always
 * on time) and older builds (nothing the user could turn on).
 */
export function canRingOnTime(): boolean {
  try {
    return native?.canRingOnTime?.() ?? true;
  } catch {
    return true;
  }
}

/** Open the phone's "Alarms & reminders" setting for this app. */
export function openExactAlarmSettings(): void {
  try {
    native?.openExactAlarmSettings?.();
  } catch (e) {
    console.warn('[rest] Could not open the alarm settings:', e);
  }
}
