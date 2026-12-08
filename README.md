# Repwise

**Open the app: https://finneichhorn.github.io/repwise/** (on your phone, add it to your home screen)

A progressive overload tracker for the gym. Pick the day of your split you're training, see exactly what you did last time on each exercise, log today's sets, and watch the numbers go up.

- **Your split, your way.** Create whatever days you train ("Chest & Back", "Upper A", "Monday"…) and put exercises into them. One exercise can be in several days, and each day keeps its own exercise order.
- **Open the app, pick a day.** The opening screen asks what you're training today. The day screen lists its exercises in your order, ticks them off as you log them, and after each one offers **Next: …**.
- **Last time, front and centre.** Opening an exercise shows exactly what you did in your previous session.
- **Different weight per set.** Each set is its own row (weight and reps) with −/+ buttons. The form starts pre-filled with last session's sets, and each row shows how it compares with the same set last time.
- **Warm-up sets.** Tap a set's number to mark it as a warm-up (it shows **W**). Warm-ups are kept and pre-filled next time, but left out of the charts, PRs and volume, and they're compared with last time's warm-ups only.
- **Rest timer (optional).** Off unless you turn it on under Settings → Rest timer and pick a rest length. Then ticking a strength set done starts a countdown bar at the bottom (−15s, +15s, Skip) that keeps running across screens. In the iOS app a notification tells you when the rest is over with the phone locked. On the website it only shows while the app is open.
- **Plate calculator.** Under the sets of a strength exercise, open **Plates per side** and tap the plates on one side (say a 45 and a 35) to see the total and put it in a set. Pick a 45 lb (20 kg) bar or **No bar** for plate-loaded machines; each exercise remembers its choice.
- **History.** Every workout by date, with the split days trained and how many exercises. Tap a date to unfold what you did on each exercise (Home → History).
- **Progress.** A chart per exercise for strength (estimated 1RM), top set, volume or total reps, plus PR badges in the history.
- **Volume.** Working sets and reps per muscle group (Chest, Back, Shoulders, Biceps, Triceps, Quads, Hamstrings, Glutes, Calves, Core) for this week, the last 4 weeks or the last 12 weeks, with a weekly average. Each group has a weekly set goal (15 unless you change it under **Edit goals**; 0 turns it off) and a bar that fills toward it. Each exercise counts toward its main group only. Bank exercises know their group; for your own, pick one when you create it or on its page.
- **Body weight.** Tap **Weight tracker** at the bottom of the home screen to log your weight in pounds, one weigh-in per day, and see it on a chart over the last month, 6 months, year or all time, with the change, lowest and highest. Weigh-ins are in backups.
- **Cardio too.** Cardio exercises (treadmill, bike, rower and more in the exercise bank, or any exercise you mark as cardio) log time and speed instead of weight and reps. Add a part for a warm-up or a change of speed; distance is worked out for you, and the chart shows distance, time or average speed. For an outdoor run or ride, switch the exercise to **Log by: Distance** and enter time and distance instead; the average speed is worked out from them. Outdoor run, Walk, Cycling, Rowing machine and Swimming from the bank start out logged by distance.
- **Welcome.** On a first open, four short cards explain progressive overload, building your own split, beating last time set by set and tracking progress, then lead into split setup. People who already have data never see them, and Help → **Show the introduction again** brings them back. The text lives in [src/welcome.ts](src/welcome.ts).
- **Help.** Home → Help (or Settings) explains every feature, one topic at a time. The text lives in [src/help.ts](src/help.ts): update it along with any feature it describes.
- **Light or dark.** Follows the phone's setting, or pick Light or Dark under Settings → Appearance.
- **Works offline** once it's been opened, and installs to your phone's home screen like an app.
- **Private.** Your data stays on your device (IndexedDB). There are no accounts and no server. Export a backup file from Settings now and then.

## Run it locally

Requires Node 20 or later.

```bash
npm install
npm run dev        # development server at http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
npm run preview    # serve the production build at http://localhost:4173
```

To try it on your phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address it prints. Over plain http the app works, but it can't be installed and won't work offline. For that, deploy it as described below.

## Put it on your phone

Installing needs HTTPS, so the easiest route is GitHub Pages (free):

1. Create a GitHub repository and push this folder to its `main` branch.
2. In the repo, go to **Settings → Pages → Source** and choose **GitHub Actions**.
3. The included workflow ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) tests, builds and publishes on every push. The address appears under Settings → Pages, e.g. `https://<you>.github.io/<repo>/`.
4. Open that address on your phone:
   - **iPhone (Safari):** Share → **Add to Home Screen**.
   - **Android (Chrome):** ⋮ menu → **Install app** (or **Add to Home screen**).

After you push changes, the installed app updates itself the next time you open it. If you're mid-entry, it waits until you change screens.

## iOS app (App Store)

The same build is wrapped as a native iOS app with [Capacitor](https://capacitorjs.com). The Xcode project is in [ios/](ios/), and the settings are in [capacitor.config.ts](capacitor.config.ts). The website works exactly as before. Code that differs between the two checks `isNative` in [src/native.ts](src/native.ts):

- **No service worker** in the app. Its files ship inside it, and updates come through the App Store.
- **Export backup** opens the share sheet (Save to Files, AirDrop), because the app's web view can't download files.
- The **status bar** text follows the theme picked in Settings.
- The **rest timer** schedules a local notification for the end of each rest and buzzes with haptics (plugins `@capacitor/local-notifications` and `@capacitor/haptics`).

The app has its own storage, separate from the website. To move your data over, export a backup on the website and restore it in the app.

To build, on a Mac with Xcode:

```bash
git pull
npm ci
npm run ios        # builds the web app and copies it into ios/
npx cap open ios   # opens Xcode: pick your team under Signing, then Product → Archive
```

`npm run icons` also writes the app icon and launch screen into the Xcode project. The app is iPhone only. To ship a new version, raise **Version** (or **Build**) in Xcode before you archive.

## Your data

- Everything is stored in the browser on that one device. Data isn't synced between phone and laptop.
- Browsers can clear website storage when a device runs low on space. Installing to the home screen makes this much less likely, and the app asks the browser to protect its data (Settings → Storage shows the result).
- **Settings → Export backup** saves a JSON file. **Restore from backup** replaces everything on the device with that file, and only after it has been fully checked. A reminder appears on the home screen if you've logged 10+ sessions and haven't exported for 30 days.
- Backups include your split. Backups made before splits existed still restore, with no days set up.
- Sessions remember which day they were logged under, so "last trained" on the opening screen is right even when an exercise is in several days.
- Weights are stored in kilograms. Switching to pounds only changes how they are shown and entered. Cardio is always in km/h and km, whichever unit is picked.
- Backups made before cardio existed still restore; everything in them is strength.

## How it works

| Path | What it does |
|---|---|
| [src/split.ts](src/split.ts) | Pure split logic: day order, moving items, exercises per day, done today, next exercise, last trained |
| [src/stats.ts](src/stats.ts) | Pure calculations: volume, Epley 1RM, top set, PR detection, set-by-set comparison |
| [src/volume.ts](src/volume.ts) | Pure calculations: sets and reps per muscle group over a time frame |
| [src/plates.ts](src/plates.ts) | Pure calculations: the total for the plates loaded on a bar |
| [src/bodyweight.ts](src/bodyweight.ts) | Pure calculations: weigh-ins in a time range, parsing a typed weight, the change over a range |
| [src/help.ts](src/help.ts) | The help screen's text, by topic |
| [src/theme.ts](src/theme.ts) | Applies the light or dark theme; index.html applies a chosen one before the first paint |
| [src/format.ts](src/format.ts) | Unit conversion, `3 × 8 @ 60 kg` / `60×8 · 65×6 kg` formatting, dates |
| [src/db.ts](src/db.ts) | IndexedDB storage: exercises, sessions, split days, settings, backup import/export. v2 added the days store; upgrading from v1 keeps all data. |
| [src/backup.ts](src/backup.ts) | Strict validation of backup files before anything is replaced |
| [src/storage.ts](src/storage.ts) | Persistent-storage request and unsaved-draft recovery |
| [src/views/](src/views/) | Screens: opening day picker / split setup (`home`), day, all exercises, edit split, new exercise, exercise (log form, progress, history), settings |
| [src/chart.ts](src/chart.ts) | Dependency-free SVG line chart with tap/hover/keyboard readout |
| [src/sw.js](src/sw.js) | Service worker template; the build fills in the file list ([vite.config.ts](vite.config.ts)) |
| [scripts/make-icons.mjs](scripts/make-icons.mjs) | Regenerates the app icons (`npm run icons`) |
