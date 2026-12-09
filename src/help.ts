import { APP_NAME } from './brand';

// The help screen's text, by topic. Kept apart from the view so it's easy to
// keep in step with the app: when a feature changes, change its topic here too.

export interface HelpTopic {
  /** For a link that opens this topic (#/help/{id}), e.g. from a What's new card. Never change it once linked. */
  id?: string;
  title: string;
  /** A sentence of context before the points, if the topic needs one. */
  intro?: string;
  points: string[];
}

export const HELP_INTRO = `${APP_NAME} shows you what you did last time, so you can do a little more today. Tap a topic to read about it.`;

export const HELP_TOPICS: HelpTopic[] = [
  {
    title: 'Getting started',
    points: [
      'Set up your split: the days you train, like “Push”, “Pull” and “Legs”, or “Upper A”. Then put exercises into each day, from the exercise bank or your own.',
      'An exercise can be in several days, and each day keeps its own order. Change days and their order any time with Edit split on the home screen.',
      'Rather not use a split? Choose “Skip: just list all my exercises” and the home screen lists every exercise instead.',
    ],
  },
  {
    title: 'Logging a workout',
    points: [
      'On the home screen, pick the day you’re training. Its exercises are listed in your order and get ticked off as you log them.',
      'Open an exercise to see Last time: exactly what you did in your previous session.',
      'The form starts with last session’s sets filled in. Change the weight and reps with the − and + buttons, or type them. How much − and + change the weight is set in Settings.',
      'Each set shows how it compares with the same set last time, so you can see at a glance whether you went up.',
      'Tap ✓ after each set, then Save session. After saving, Next exercise takes you to the next one in the day.',
      'Add a note if you like, such as a seat setting or how it felt. It shows under Last time next session and in the exercise’s history.',
      'Your sets are kept while you type until you save them, for up to 12 hours. Locking your phone, going to another screen or switching between kg and lb doesn’t lose them.',
      'Logging a past workout? Change the date at the top of the form before saving.',
    ],
  },
  {
    id: 'moving-around',
    title: 'Moving around a workout',
    points: [
      'On an exercise opened from a day, the arrows at the top go to the previous or next exercise in the day, without saving. Anything you typed is kept, so you can come back and save it later.',
      'To do the day in a different order today only, tap Change today’s order on the day screen and move exercises up or down. The numbers, the arrows and Next exercise follow it. Tomorrow the day is back to its usual order; to change it for good, use Edit day.',
      'If you typed or ticked sets on an exercise but didn’t save them, Not saved yet at the bottom of the day screen lists it. Tap it to go back and save.',
    ],
  },
  {
    title: 'Sets and warm-ups',
    points: [
      'Tap a set’s number to mark it as a warm-up; it shows W. Warm-ups are kept and filled in next time, but left out of charts, PRs and volume.',
      'Swipe a set to the left to delete it. + Add set copies the last set; − Remove last takes one away.',
      'Each set can have its own weight, so pyramids and drop sets work as you’d expect.',
    ],
  },
  {
    title: 'Rest timer',
    points: [
      'The rest timer is off unless you want it. Turn it on in Settings → Rest timer and pick how long you rest between sets.',
      'Once it’s on, ticking a set done starts a countdown at the bottom of the screen. −15s and +15s change it, and Skip ends it. Ticking the next set starts it over, and it keeps running when you move on to the next exercise.',
      'In the iPhone app, a notification tells you when the rest is over if the phone is locked. On the website the countdown only shows while the app is open.',
    ],
  },
  {
    title: 'Plate calculator',
    points: [
      'Under the sets of a strength exercise, open Plates per side.',
      'Tap the plates you’ve put on one side, like a 45 and a 35, to see the total. Tap a plate again in the loaded row to take it off. Put in set fills the total into the first set you haven’t ticked.',
      'Choose a bar, No bar for plate-loaded machines where only the plates count, or Custom to type in a machine’s starting resistance, like a 135 lb leg press sled. Each exercise remembers its choice.',
    ],
  },
  {
    title: 'Can’t do an exercise today?',
    points: [
      'On an exercise in a day, tap “Not available? Pick an alternative” and choose what you’ll do instead. It counts for today only; your day stays the same.',
      'Exercises you’ve used as alternatives before are listed first, then similar ones for the same muscle group. You can also search, or type a new one.',
    ],
  },
  {
    title: 'Cardio',
    points: [
      'Cardio exercises log time and speed instead of weight and reps. Add a part for a warm-up or a change of speed; the distance is worked out for you.',
      'For an outdoor run or ride, switch the exercise to Log by: Distance and enter time and distance; the average speed is worked out from them.',
      'Any exercise can be switched between strength and cardio on its page.',
    ],
  },
  {
    title: 'History and progress',
    points: [
      'History on the home screen lists every workout by date, with the split days trained and how many exercises. Tap a date to see what you did on each exercise.',
      'Summary, at the bottom of History, puts a month, 6 months or a year together: how often you trained, how much you lifted, your biggest gains by exercise and muscle group, records, cardio and body weight.',
      'About a month after your first workout, the home screen tells you your first month’s summary is ready. After that it does the same when each month ends; in Settings you can make it every 6 months, or turn it off.',
      'Each exercise has a progress chart for strength, top set, volume or total reps, and badges in its history mark your PRs.',
      'Strength is your estimated one-rep max, worked out from the weight and reps of your best set. One more rep or more weight both move it up, so it shows progress even on days the weight stays the same. A small dip right after you go up in weight is normal while your reps catch up.',
      'To fix a mistake, tap Edit on a past session in an exercise’s history; you can also delete it there.',
    ],
  },
  {
    id: 'time-off',
    title: 'Time off',
    points: [
      'Going on holiday, or ill? In Settings, tap Start a break. When you’re back, tap I’m back on the home screen or in Settings.',
      'Days on a break are left out of workouts a week, the comparison with the period before, and the set goals on Volume. A week away doesn’t break your run of weeks in a row.',
      'Anything you log on a break still counts everywhere: sets, records, gains and history.',
      'Past breaks are listed in Settings. Remove one and those days count as normal again.',
    ],
  },
  {
    title: 'Volume and set goals',
    points: [
      'Volume shows your working sets and reps per muscle group for this week, the last 4 weeks or the last 12 weeks.',
      'Each muscle group has a weekly set goal, 15 to start with, and a bar that fills toward it. Tap Edit goals to change them; 0 turns a goal off.',
      'Each exercise counts toward its main muscle group. Warm-ups and cardio aren’t counted.',
      'When you add an exercise of your own, the app asks which muscle group it trains, so it counts too. Skipped it? Those sets count as Other until you set it at the bottom of the exercise’s page.',
    ],
  },
  {
    title: 'Weight tracker',
    points: [
      'Tap Weight tracker at the bottom of the home screen. Type your weight in pounds and tap Save weight.',
      'One weigh-in per day: saving again on the same day replaces it. Change the date to add an earlier weigh-in.',
      'The chart shows your trend over the last month, 6 months, year or all time, with the change, lowest and highest for that range.',
      'Every weigh-in is listed under the chart, where you can delete one. Weigh-ins are included in backups.',
    ],
  },
  {
    title: 'Your exercises',
    points: [
      'On an exercise’s page you can rename it, change its muscle group, or choose which days it’s in.',
      'Opened from a day, Remove from that day takes it out of just that day. Delete everywhere removes it from every day and erases its history for good.',
      'To add a new exercise, type its name. If it’s one the app knows, its muscle group (and cardio, for things like a rowing machine) is filled in for you.',
    ],
  },
  {
    title: 'Your data and backups',
    intro: `Everything you log stays on this phone. There are no accounts and nothing is sent anywhere.`,
    points: [
      'Because it lives only on this phone, export a backup now and then: Settings → Export backup. Keep the file somewhere safe, like your cloud drive or email.',
      'If you haven’t exported one in a month, the home screen reminds you. Tap ✕ to hide the reminder for two weeks.',
      'Restore from backup in Settings replaces what’s on the phone with the backup, for example on a new phone.',
      'Kilograms or pounds: switch in Settings. Everything is converted for display; nothing you logged is changed.',
      'Light or dark: Settings → Appearance. Auto follows your phone’s setting.',
    ],
  },
  {
    title: 'Installing and offline use',
    points: [
      'Add the app to your home screen to use it like any other app. On iPhone: tap Share in Safari, then Add to Home Screen. On Android: open the browser menu and tap Install app or Add to Home screen.',
      'Once opened, it works without an internet connection, which helps in gyms with bad signal.',
    ],
  },
];
