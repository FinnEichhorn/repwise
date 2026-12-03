import { BackupFormatError, parseBackup } from '../backup';
import { APP_ID, APP_NAME } from '../brand';
import { exportBackup, getSettings, importBackup, saveSettings } from '../db';
import { errorMessage, h, toast } from '../dom';
import { fmtNum, formatDate, todayISO } from '../format';
import { href, rerender } from '../router';
import { isNative, shareTextFile } from '../native';
import { isPersisted } from '../storage';
import { applyTheme, type Theme } from '../theme';
import { DEFAULT_STEP, type Settings, type Unit } from '../types';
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

export async function settingsView(): Promise<View> {
  const [settings, persisted] = await Promise.all([getSettings(), isPersisted()]);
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
