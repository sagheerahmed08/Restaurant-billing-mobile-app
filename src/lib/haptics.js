import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

const isNative = () => Capacitor.isNativePlatform();

const safely = (fn) => {
  if (!isNative()) return;
  try {
    Promise.resolve(fn()).catch(() => {});
  } catch {
    // Haptics may be unavailable on some emulators or hardware revisions.
  }
};

export const tapLight = () => safely(() => Haptics.impact({ style: ImpactStyle.Light }));
export const tapMedium = () => safely(() => Haptics.impact({ style: ImpactStyle.Medium }));
export const notifySuccess = () => safely(() => Haptics.notification({ type: NotificationType.Success }));
export const notifyWarning = () => safely(() => Haptics.notification({ type: NotificationType.Warning }));
