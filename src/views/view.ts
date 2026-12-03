import type { Route } from '../router';

/** What each screen hands the app shell. */
export interface View {
  title: string;
  /** Where the back arrow goes; omitted on the home screen. */
  back?: Route;
  /** A small button at the right of the header, e.g. "Done". `name` is what screen readers hear. */
  action?: { label: string; name?: string; route: Route };
  body: Node;
  /** Runs once the screen is on the page, e.g. to open a dialog. */
  onShow?: () => void;
}
