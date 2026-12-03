import { APP_NAME } from './brand';

// The privacy policy, shown at #/privacy in the app and on the website. Its
// address is the one given to the App Store. Keep it true: when the app starts
// sending data anywhere (accounts, sync), rewrite it and change the date.

export const PRIVACY_CONTACT = 'fe.repwise@gmail.com';
export const PRIVACY_UPDATED = 'December 3, 2026';
export const GITHUB_PRIVACY_URL = 'https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement';

export interface PrivacySection {
  title: string;
  paragraphs: string[];
}

export const PRIVACY_INTRO = `${APP_NAME} doesn’t collect any personal data. This page explains what that means for the iPhone app and the website.`;

export const PRIVACY_SECTIONS: PrivacySection[] = [
  {
    title: 'Your workouts stay on your device',
    paragraphs: [
      `Everything you enter (exercises, sets, your split, body weight and settings) is stored only on your device. It is never sent to us or to anyone else. ${APP_NAME} has no accounts, no servers and no cloud storage.`,
      'Deleting the app, or clearing the website’s data in your browser, deletes everything it stored.',
    ],
  },
  {
    title: 'Backups',
    paragraphs: [
      'Export backup creates a file on your device. Where it goes next (Files, iCloud Drive, email, AirDrop) is your choice, and it is handled by the service you pick, not by us.',
    ],
  },
  {
    title: 'Notifications',
    paragraphs: [
      `If you turn on the rest timer, the iPhone app asks to send you notifications, so it can tell you when a rest is over. They are set up on your phone by the app itself. Nothing is sent to us or through any server, and you can turn them off at any time in the iPhone’s Settings.`,
    ],
  },
  {
    title: 'No tracking',
    paragraphs: [
      `${APP_NAME} has no ads, analytics or tracking, and contains no third-party code that collects data. It doesn’t use your location, contacts, camera or health data. Because nothing is tracked, browser “Do Not Track” signals don’t change anything.`,
    ],
  },
  {
    title: 'The website',
    paragraphs: [
      'The website is hosted on GitHub Pages. Like most web hosts, GitHub may record technical information such as your IP address when your browser loads the site, to keep the service running and secure. We don’t receive or use that information. GitHub’s privacy statement explains how it is handled.',
    ],
  },
  {
    title: 'Children',
    paragraphs: [`${APP_NAME} can be used by anyone. Since it collects no personal data, it collects none from children either.`],
  },
  {
    title: 'Changes',
    paragraphs: [
      `If ${APP_NAME} ever adds features that send data off your device, such as an optional account, this policy will be updated first, and the date below will change.`,
    ],
  },
];
