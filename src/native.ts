import { Capacitor } from '@capacitor/core';

// The same build runs as a website and inside the iOS app (Capacitor).
// Anything that only works in one of the two branches on this. The native
// plugins are loaded on demand, so the website never downloads them.

/** True inside the App Store app, false in a browser or the home-screen web app. */
export const isNative = Capacitor.isNativePlatform();

/**
 * Saves a text file through the share sheet (Save to Files, AirDrop, …): the
 * app's web view can't download files. Returns false if the person closed the
 * sheet without picking anything.
 */
export async function shareTextFile(fileName: string, text: string): Promise<boolean> {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const { uri } = await Filesystem.writeFile({
    path: fileName,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ title: fileName, files: [uri] });
    return true;
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return false;
    throw error;
  }
}

// ---- Rest timer ----
// In the app, the end of a rest is also a local notification, so it reaches
// you with the phone locked. It's hidden while the app is open, where the
// timer bar shows it instead. On the website the bar is all there is.

const REST_NOTIFICATION_ID = 1;

/** Asks once for permission to notify. True if allowed (always false on the website). */
export async function allowRestAlerts(): Promise<boolean> {
  if (!isNative) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { display } = await LocalNotifications.requestPermissions();
  return display === 'granted';
}

/** Whether the app may notify: null on the website, where it doesn't apply. */
export async function restAlertsAllowed(): Promise<boolean | null> {
  if (!isNative) return null;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { display } = await LocalNotifications.checkPermissions();
  return display === 'granted';
}

/** Replaces any pending rest alert with one at `at`. */
export async function scheduleRestAlert(at: Date): Promise<void> {
  if (!isNative) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIFICATION_ID }] });
  await LocalNotifications.schedule({
    notifications: [
      {
        id: REST_NOTIFICATION_ID,
        title: 'Rest over',
        body: 'Time for your next set.',
        schedule: { at },
        sound: 'default',
        foreground: false,
      },
    ],
  });
}

export async function cancelRestAlert(): Promise<void> {
  if (!isNative) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIFICATION_ID }] });
}

/** A short buzz when a rest ends: haptics in the app, vibration where the browser has it. */
export async function buzz(): Promise<void> {
  if (isNative) {
    const { Haptics, NotificationType } = await import('@capacitor/haptics');
    await Haptics.notification({ type: NotificationType.Success });
  } else {
    navigator.vibrate?.([200, 100, 200]);
  }
}

/** Dark or light status-bar text to suit the page; 'auto' follows the phone. */
export async function setStatusBar(theme: 'auto' | 'light' | 'dark'): Promise<void> {
  if (!isNative) return;
  const { StatusBar, Style } = await import('@capacitor/status-bar');
  // Style.Light means dark text, for a light page; Style.Dark the reverse.
  const style = theme === 'auto' ? Style.Default : theme === 'light' ? Style.Light : Style.Dark;
  await StatusBar.setStyle({ style });
}
