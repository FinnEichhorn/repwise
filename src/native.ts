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

/** Dark or light status-bar text to suit the page; 'auto' follows the phone. */
export async function setStatusBar(theme: 'auto' | 'light' | 'dark'): Promise<void> {
  if (!isNative) return;
  const { StatusBar, Style } = await import('@capacitor/status-bar');
  // Style.Light means dark text, for a light page; Style.Dark the reverse.
  const style = theme === 'auto' ? Style.Default : theme === 'light' ? Style.Light : Style.Dark;
  await StatusBar.setStyle({ style });
}
