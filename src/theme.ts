import { APP_ID } from './brand';
import { setStatusBar } from './native';

// Light or dark: follows the phone unless the user picked one in Settings.
// The choice is mirrored in localStorage so index.html can apply it before
// the first paint, instead of flashing the other theme while the database opens.

export type Theme = 'auto' | 'light' | 'dark';

/** Read by the inline script in index.html: keep the two in step. */
export const THEME_KEY = `${APP_ID}:theme`;

/** The paper colour of each theme, for the browser's status bar. Matches --paper in style.css. */
export const THEME_COLOR = { light: '#f3efe6', dark: '#171614' } as const;

export function isTheme(value: unknown): value is Exclude<Theme, 'auto'> {
  return value === 'light' || value === 'dark';
}

/** Applies a theme to the page and remembers it for the next start. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (theme === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage blocked: the theme still applies once the settings load.
  }
  // index.html has one status-bar colour per system theme. A chosen theme sets both.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const forSystem = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = THEME_COLOR[theme === 'auto' ? forSystem : theme];
  }
  // In the iOS app the status bar is native: match its text to the page.
  setStatusBar(theme).catch((error: unknown) => console.warn('Status bar style not set:', error));
}
