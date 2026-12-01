import type { Route } from '../router';

/** What each screen hands the app shell. */
export interface View {
  title: string;
  /** Where the back arrow goes; omitted on the home screen. */
  back?: Route;
  body: Node;
}
