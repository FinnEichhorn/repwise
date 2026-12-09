import { BackupFormatError, parseBackup } from '../backup';
import { APP_ID, APP_NAME } from '../brand';
import { exportBackup, getSettings, importBackup, saveSettings } from '../db';
import { errorMessage, h, toast } from '../dom';
import { fmtNum, formatDate, todayISO } from '../format';
import { href, rerender } from '../router';
import { allowRestAlerts, isNative, restAlertsAllowed, shareTextFile } from '../native';
import { DEFAULT_REST, REST_OPTIONS, restLength } from '../rest';
import { isPersisted } from '../storage';
import { applyTheme, type Theme } from '../theme';
import { DEFAULT_STEP, type Settings, type Unit } from '../types';
import { currentBreak, type TimeOff } from '../timeoff';
import { setOnBreak } from './parts';
import { stopRest } from './restTimer';
import type { View } from './view';

const STEP_OPTIONS: Record<Unit, number[]> = {
  kg: [0.5, 1, 1.25, 2, 2.5, 5],
  lb: [1, 2.5, 5, 10],
};

async function update(change: Partial<Settings>): Promise<void> {
  try {
    await saveSettings({ ...(await getSettings()), ...change });
    rerender(true);
  } catch (error) {
    toast(`Couldn’t save setting: ${errorMessage(error)}`);
  }
}

async function downloadBackup(): Promise<void> {
  try {
    const backup = await exportBackup();
    const json = JSON.stringify(backup, null, 2);
    const fileName = `${APP_ID}-backup-${todayISO()}.json`;
    if (isNative) {
      if (!(await shareTextFile(fileName, json))) return; // closed the share sheet: nothing saved
    } else {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = h('a', { href: url, download: fileName });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    await saveSettings({ ...(await getSettings()), lastBackupAt: backup.exportedAt });
    toast(`Exported ${backup.exercises.length} exercises and ${backup.sessions.length} sessions`);
    rerender(true);
  } catch (error) {
    toast(`Export failed: ${errorMessage(error)}`);
  }
}

async function restoreBackup(file: File): Promise<void> {
  try {
    const backup = parseBackup(await file.text());
    const from = backup.exportedAt ? ` from ${formatDate(backup.exportedAt.slice(0, 10))}` : '';
    const ok = confirm(
      `Replace everything on this device with the backup${from}?\n\n` +
        `It has ${backup.exercises.length} exercises and ${backup.sessions.length} sessions. ` +
        'What is on this device now will be deleted.',
    );
    if (!ok) return;
    await importBackup(backup);
    toast('Backup restored');
    rerender(false);
  } catch (error) {
    toast(error instanceof BackupFormatError ? error.message : `Import failed: ${errorMessage(error)}`);
  }
}

async function setRestTimer(on: boolean): Promise<void> {
  if (!on) {
    stopRest();
    return update({ restSeconds: undefined });
  }
  // In the app, ask to notify now, while it's clear why; the timer works either way.
  try {
    await allowRestAlerts();
  } catch (error) {
    console.warn('Notification permission:', error);
  }
  return update({ restSeconds: DEFAULT_REST });
}

export async function settingsView(): Promise<View> {
  const [settings, persisted, alertsAllowed] = await Promise.all([getSettings(), isPersisted(), restAlertsAllowed().catch(() => null)]);
  const { unit, step } = settings;
  const theme: Theme = settings.theme ?? 'auto';
  // Also catches a theme that arrived with a restored backup.
  applyTheme(theme);

  const themeButtons = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'theme-label' },
    ...(['auto', 'light', 'dark'] as const).map((t) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(t === theme),
          onClick: () => {
            if (t === theme) return;
            applyTheme(t);
            void update({ theme: t === 'auto' ? undefined : t });
          },
        },
        t === 'auto' ? 'Auto' : t === 'light' ? 'Light' : 'Dark',
      ),
    ),
  );

  const going = currentBreak(settings.timeOff);
  const pastBreaks = (settings.timeOff ?? []).filter((b) => b.to).reverse();
  const removeBreak = (b: TimeOff): Promise<void> => {
    const timeOff = (settings.timeOff ?? []).filter((x) => x !== b);
    return update({ timeOff: timeOff.length ? timeOff : undefined });
  };
  const breakSpan = (b: TimeOff): string => (b.from === b.to ? formatDate(b.from) : `${formatDate(b.from)} – ${formatDate(b.to!)}`);

  const reminders = settings.summaryReminders ?? 'monthly';
  const reminderButtons = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'summary-label' },
    ...(['monthly', 'half', 'off'] as const).map((r) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(r === reminders),
          onClick: () => (r === reminders ? undefined : update({ summaryReminders: r === 'monthly' ? undefined : r })),
        },
        r === 'monthly' ? 'Monthly' : r === 'half' ? 'Every 6 months' : 'Off',
      ),
    ),
  );

  const unitButtons = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'unit-label' },
    ...(['kg', 'lb'] as const).map((u) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(u === unit),
          onClick: () => (u === unit ? undefined : update({ unit: u, step: DEFAULT_STEP[u] })),
        },
        u === 'kg' ? 'Kilograms (kg)' : 'Pounds (lb)',
      ),
    ),
  );

  const options = STEP_OPTIONS[unit].includes(step) ? STEP_OPTIONS[unit] : [...STEP_OPTIONS[unit], step].sort((a, b) => a - b);
  const stepSelect = h(
    'select',
    { id: 'step', onChange: () => update({ step: Number(stepSelect.value) }) },
    ...options.map((o) => h('option', { value: o, selected: o === step }, `${fmtNum(o)} ${unit}`)),
  );

  const restSeconds = settings.restSeconds;
  const restButtons = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'rest-label' },
    ...([false, true] as const).map((on) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(on === !!restSeconds),
          onClick: () => (on === !!restSeconds ? undefined : setRestTimer(on)),
        },
        on ? 'On' : 'Off',
      ),
    ),
  );
  const restOptions = restSeconds && !REST_OPTIONS.includes(restSeconds) ? [...REST_OPTIONS, restSeconds].sort((a, b) => a - b) : REST_OPTIONS;
  const restSelect = h(
    'select',
    { id: 'rest-length', onChange: () => update({ restSeconds: Number(restSelect.value) }) },
    ...restOptions.map((o) => h('option', { value: o, selected: o === restSeconds }, restLength(o))),
  );
  const restText = !restSeconds
    ? 'Off: nothing changes while you log. Turn it on to start a countdown each time you tick a set done.'
    : isNative
      ? alertsAllowed === false
        ? `Ticking a set done starts the countdown. Notifications are off for ${APP_NAME}, so you’ll only see it with the app open. To be told when the phone is locked, allow them in the iPhone’s Settings → ${APP_NAME} → Notifications.`
        : 'Ticking a set done starts the countdown. If the phone is locked or you’re in another app, a notification tells you when it’s over.'
      : `Ticking a set done starts the countdown. On the website it only shows while ${APP_NAME} is open on screen.`;

  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    class: 'sr-only',
    id: 'import-file',
    onChange: () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) void restoreBackup(file);
    },
  });

  const storageText =
    persisted === true
      ? `Protected: the browser won’t clear ${APP_NAME}’s data to free up space.`
      : persisted === false
        ? `Not protected yet: the browser could clear data if the device runs low on space. Installing ${APP_NAME} to your home screen and logging a session usually fixes this. Export backups either way.`
        : 'This browser doesn’t report whether data is protected. Export backups regularly.';

  const body = h(
    'div',
    { class: 'stack' },
    h(
      'section',
      { class: 'card stack' },
      h('h2', { id: 'unit-label' }, 'Units'),
      unitButtons,
      h(
        'p',
        { class: 'muted' },
        'Switching converts how everything is shown; nothing logged is changed. Cardio always stays in km/h and km.',
      ),
      h('label', { for: 'step' }, 'Weight buttons (−/+) change by'),
      stepSelect,
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', { id: 'theme-label' }, 'Appearance'),
      themeButtons,
      h('p', { class: 'muted' }, 'Auto follows your phone’s light or dark setting.'),
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', { id: 'rest-label' }, 'Rest timer'),
      restButtons,
      h('p', { class: 'muted' }, restText),
      ...(restSeconds ? [h('label', { for: 'rest-length' }, 'Rest between sets'), restSelect] : []),
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', { id: 'summary-label' }, 'Summary reminders'),
      reminderButtons,
      h(
        'p',
        { class: 'muted' },
        'When a month (or half-year) is over, the home screen says its summary is ready. Your first month always gets one.',
      ),
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', null, 'Time off'),
      h(
        'p',
        { class: 'muted' },
        going
          ? `On a break since ${formatDate(going.from)}.`
          : 'Going on holiday, or ill? Start a break, and the days away are left out of workouts a week, streaks and set goals. Anything you log on a break still counts.',
      ),
      h(
        'button',
        { class: going ? 'primary' : 'secondary', type: 'button', onClick: () => setOnBreak(!going) },
        going ? 'I’m back' : 'Start a break',
      ),
      pastBreaks.length
        ? h(
            'ul',
            { class: 'break-list', 'aria-label': 'Past breaks' },
            ...pastBreaks.map((b) =>
              h(
                'li',
                { class: 'row-between' },
                h('span', null, breakSpan(b)),
                h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove break ${breakSpan(b)}`, onClick: () => removeBreak(b) }, '✕'),
              ),
            ),
          )
        : null,
    ),
    h(
      'section',
      { class: 'card stack' },
      h('h2', null, 'Backup'),
      h(
        'p',
        { class: 'muted' },
        'Your workouts are stored only on this device. Export a backup file now and then, and keep it somewhere safe. ',
        settings.lastBackupAt ? `Last export: ${formatDate(settings.lastBackupAt.slice(0, 10))}.` : 'You haven’t exported one yet.',
      ),
      h('button', { class: 'primary', type: 'button', onClick: downloadBackup }, 'Export backup'),
      h('label', { class: 'button secondary', for: 'import-file' }, 'Restore from backup…'),
      fileInput,
    ),
    h('section', { class: 'card stack' }, h('h2', null, 'Storage'), h('p', { class: 'muted' }, storageText)),
    h('a', { class: 'text-link center', href: href({ name: 'help' }) }, `How ${APP_NAME} works`),
    h('a', { class: 'text-link center', href: href({ name: 'privacy' }) }, 'Privacy'),
    h('p', { class: 'muted center' }, `${APP_NAME} ${__APP_VERSION__}`),
  );

  return { title: 'Settings', back: { name: 'home' }, body };
}
