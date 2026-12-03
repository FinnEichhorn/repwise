import type { CapacitorConfig } from '@capacitor/cli';

// The iOS app wraps the same web build (dist/). Build it, then `npx cap sync ios` on the Mac.
const config: CapacitorConfig = {
  // Permanent once the app is uploaded to App Store Connect.
  appId: 'io.github.finneichhorn.repwise',
  appName: 'Repwise',
  webDir: 'dist',
  // Light paper colour, shown behind the page while it loads (matches THEME_COLOR.light).
  backgroundColor: '#f3efe6',
  ios: {
    // The page handles the notch itself (viewport-fit=cover + safe-area insets in style.css).
    contentInset: 'never',
  },
};

export default config;
