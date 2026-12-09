import { STRENGTH_GROUPS, groupOf, isStrengthGroup, type MuscleGroup } from '../catalog';
import { DuplicateExerciseError, addExercise, getSettings, listDays, listExercises, listSessions, saveSettings } from '../db';
import { errorMessage, h, toast } from '../dom';
import { addDays, daysBetween, formatDate, formatSession, relativeDay, todayISO } from '../format';
import { go, href, rerender, type Route } from '../router';
import { sketchFor, sketchIcon } from '../sketches';
import { NEWS, newsBannerText, unseenNews } from '../news';
import { backupSnoozedUntil, loadTodayOrder, markSummarySeen, seenSummaries, snoozeBackupUntil } from '../storage';
import { orderForToday } from '../split';
import { dueSummary } from '../summary';
import { compareSessions } from '../stats';
import { currentBreak, endBreak, startBreak } from '../timeoff';
import type { Exercise, Session, Settings, SplitDay } from '../types';

// Pieces shared by several screens.

/**
 * A muscle-group dropdown for a strength exercise. "Not set" is offered
 * only when `allowUnset` (the bank doesn't know the name) or nothing is set.
 */
export function groupSelect(
  id: string,
  value: MuscleGroup | undefined,
  onChange: (group: MuscleGroup | undefined) => void,
  allowUnset = true,
): HTMLSelectElement {
  const select = h(
    'select',
    {
      id,
      onChange: () => onChange(isStrengthGroup(select.value) ? select.value : undefined),
    },
    (allowUnset || !value) && h('option', { value: '' }, 'Not set'),
    ...STRENGTH_GROUPS.map((g) => h('option', { value: g }, g)),
  );
  select.value = value ?? '';
  return select;
}

/** The strength muscle groups as big tap targets; tapping one picks it. */
export function groupChips(
  label: string,
  value: MuscleGroup | undefined,
  onPick: (group: MuscleGroup) => void,
): HTMLElement & { set: (group: MuscleGroup | undefined) => void } {
  const buttons = STRENGTH_GROUPS.map((g) =>
    h('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': 'false', onClick: () => pick(g) }, g),
  );
  const el = Object.assign(h('div', { class: 'chips', role: 'radiogroup', 'aria-label': label }, ...buttons), {
    set: (group: MuscleGroup | undefined) =>
      buttons.forEach((b, i) => b.setAttribute('aria-checked', String(STRENGTH_GROUPS[i] === group))),
  });
  function pick(g: MuscleGroup): void {
    el.set(g);
    onPick(g);
  }
  el.set(value);
  return el;
}

export interface AppData {
  exercises: Exercise[];
  sessions: Session[];
  days: SplitDay[];
  settings: Settings;
}

export async function loadAll(): Promise<AppData> {
  const [exercises, sessions, days, settings] = await Promise.all([
    listExercises(),
    listSessions(),
    listDays(),
    getSettings(),
  ]);
  return { exercises, sessions, days, settings };
}

/** Each exercise's most recent session. */
export function latestByExercise(sessions: readonly Session[]): Map<string, Session> {
  const latest = new Map<string, Session>();
  for (const s of sessions) {
    const current = latest.get(s.exerciseId);
    if (!current || compareSessions(s, current) > 0) latest.set(s.exerciseId, s);
  }
  return latest;
}

/** Opens the exercise with this name, creating it first if it's new. `routeFor` picks the screen. */
export async function openOrCreate(
  name: string,
  routeFor: (id: string) => Route = (id) => ({ name: 'exercise', id }),
): Promise<void> {
  try {
    const exercise = await addExercise(name);
    go(routeFor(exercise.id));
  } catch (error) {
    if (error instanceof DuplicateExerciseError) go(routeFor(error.existing.id));
    else toast(errorMessage(error));
  }
}

export function byName(a: Exercise, b: Exercise): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

export function lastSummary(last: Session | undefined, settings: Settings): string {
  if (!last) return 'Not logged yet';
  return `${formatSession(last, settings.unit)} · ${relativeDay(last.date)}`;
}

/**
 * A tappable exercise row. `status` shows a leading marker: a position
 * number, or a tick once it's been done today.
 */
export function exerciseRow(
  exercise: Exercise,
  options: { route: Route; meta: string; extra?: string; status?: { done: boolean; label: string } },
): HTMLLIElement {
  const { route, meta, extra, status } = options;
  return h(
    'li',
    null,
    h(
      'a',
      { class: 'exercise-link', href: href(route) },
      status &&
        h(
          'span',
          { class: `ex-status${status.done ? ' done' : ''}`, 'aria-label': status.done ? 'Done today' : undefined },
          status.done ? '✓' : status.label,
        ),
      h(
        'span',
        { class: 'ex-text' },
        h('span', { class: 'exercise-name' }, exercise.name),
        h('span', { class: 'exercise-meta' }, meta),
        extra && h('span', { class: 'exercise-days' }, extra),
      ),
      sketchIcon(sketchFor(exercise.name, groupOf(exercise)), 36),
    ),
  );
}

/** Toggle chips for picking days; calls `onChange` with the selected ids in day order. */
export function dayChips(days: readonly SplitDay[], selected: ReadonlySet<string>, onChange: (ids: string[]) => void): HTMLElement {
  const chosen = new Set(selected);
  return h(
    'div',
    { class: 'chips', role: 'group', 'aria-label': 'Days' },
    ...days.map((day) => {
      const chip = h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(chosen.has(day.id)),
          onClick: () => {
            if (chosen.has(day.id)) chosen.delete(day.id);
            else chosen.add(day.id);
            chip.setAttribute('aria-pressed', String(chosen.has(day.id)));
            onChange(days.filter((d) => chosen.has(d.id)).map((d) => d.id));
          },
        },
        day.name,
      );
      return chip;
    }),
  );
}

/** The day's exercise ids in today's order: the plan, unless it was changed for today on the day screen. */
export function todaysOrder(day: SplitDay): string[] {
  return orderForToday(day.exerciseIds, loadTodayOrder(day.id, todayISO()));
}

/** ↑ / ↓ buttons for reordering an item in a list. */
export function moveButtons(name: string, index: number, count: number, move: (delta: number) => void): HTMLElement {
  return h(
    'span',
    { class: 'move' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${name} up`, disabled: index === 0, onClick: () => move(-1) }, '↑'),
    h(
      'button',
      { type: 'button', class: 'icon-btn', 'aria-label': `Move ${name} down`, disabled: index === count - 1, onClick: () => move(1) },
      '↓',
    ),
  );
}

/** "Your November summary is ready" once a month (or half-year) is over, as set in Settings. */
export function summaryBanner(settings: Settings, sessions: readonly Session[]): HTMLElement | null {
  const due = dueSummary(settings.summaryReminders ?? 'monthly', todayISO(), sessions.map((s) => s.date), seenSummaries());
  if (!due) return null;
  const month = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', timeZone: 'UTC' });
  const text =
    due.id === 'first'
      ? 'Your first month is done. Tap to see your summary.'
      : due.id.includes('-H')
        ? `Your ${month(due.from)} – ${month(due.to)} summary is ready. Tap to see it.`
        : `Your ${month(due.from)} summary is ready. Tap to see it.`;
  const seen = (): void => markSummarySeen(due.id);
  return closableBanner(text, { name: 'summary', from: due.from, to: due.to }, seen, seen);
}

/** Start or end a break (time off), then redraw. */
export async function setOnBreak(on: boolean): Promise<void> {
  try {
    const settings = await getSettings();
    const today = todayISO();
    const timeOff = on ? startBreak(settings.timeOff, today) : endBreak(settings.timeOff, today);
    const { timeOff: _old, ...rest } = settings;
    await saveSettings(timeOff.length ? { ...rest, timeOff } : rest);
    toast(on ? 'Enjoy your break. Anything you log still counts.' : 'Welcome back!');
    await rerender(true);
  } catch (error) {
    toast(errorMessage(error));
  }
}

/** On the home screen while on a break, with a way to end it. */
export function breakBanner(settings: Settings): HTMLElement | null {
  const going = currentBreak(settings.timeOff);
  if (!going) return null;
  return h(
    'div',
    { class: 'banner banner--closable' },
    h('span', { class: 'banner-text' }, `On a break since ${formatDate(going.from)}. Anything you log still counts.`),
    h('button', { class: 'link', type: 'button', onClick: () => setOnBreak(false) }, 'I’m back'),
  );
}

/**
 * What's new, for people who were already using the app: tap to see the cards,
 * ✕ to put them away. Someone who hasn't logged anything yet is new to all of
 * it, so the cards there are marked seen without being offered.
 */
export function newsBanner(settings: Settings, sessions: readonly Session[]): HTMLElement | null {
  const unseen = unseenNews(new Set(settings.seenNews));
  if (!unseen.length) return null;
  if (!sessions.length) {
    void markNewsSeen(NEWS.map((n) => n.id));
    return null;
  }
  return closableBanner(newsBannerText(unseen), { name: 'news' }, () => undefined, () => void markNewsSeen(unseen.map((n) => n.id)));
}

/** Remember What's new cards as seen, in settings so backups keep it. */
export async function markNewsSeen(ids: readonly string[]): Promise<void> {
  try {
    const settings = await getSettings();
    const seenNews = [...new Set([...(settings.seenNews ?? []), ...ids])];
    if (seenNews.length !== settings.seenNews?.length) await saveSettings({ ...settings, seenNews });
  } catch (error) {
    toast(errorMessage(error));
  }
}

/** A home-screen banner: tap the text to go to `route`, or ✕ to put it away. */
function closableBanner(text: string, route: Route, onOpen: () => void, onClose: () => void): HTMLElement {
  const banner = h(
    'div',
    { class: 'banner banner--closable' },
    h('a', { href: href(route), onClick: onOpen }, text),
    h(
      'button',
      {
        type: 'button',
        class: 'icon-btn',
        'aria-label': 'Close',
        onClick: () => {
          onClose();
          banner.remove();
        },
      },
      '✕',
    ),
  );
  return banner;
}

const BACKUP_REMINDER_DAYS = 30;
const BACKUP_REMINDER_MIN_SESSIONS = 10;
/** Closing the backup nudge puts it away for this long. */
const BACKUP_SNOOZE_DAYS = 14;

/** Nudge to export a backup once there's something worth losing. ✕ hides it for two weeks. */
export function backupBanner(settings: Settings, sessionCount: number): HTMLElement | null {
  const today = todayISO();
  const age = settings.lastBackupAt ? daysBetween(settings.lastBackupAt.slice(0, 10), today) : Infinity;
  if (sessionCount < BACKUP_REMINDER_MIN_SESSIONS || age <= BACKUP_REMINDER_DAYS) return null;
  const snoozedUntil = backupSnoozedUntil();
  if (snoozedUntil && today < snoozedUntil) return null;
  return closableBanner(
    settings.lastBackupAt
      ? `Last backup was ${age} days ago. Tap to export a fresh one.`
      : 'Your workouts only live on this device. Tap to export a backup.',
    { name: 'settings' },
    () => undefined,
    () => snoozeBackupUntil(addDays(today, BACKUP_SNOOZE_DAYS)),
  );
}
