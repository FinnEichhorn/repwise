import { lineChart, type ChartPoint } from '../chart';
import { DuplicateExerciseError, deleteExercise, deleteSession, renameExercise, setExerciseDays } from '../db';
import { errorMessage, h, toast } from '../dom';
import { displaySets, fmtNum, formatDate, formatSets, relativeDay, todayISO } from '../format';
import { go, href, rerender, type Route } from '../router';
import { daysContaining, exercisesDoneOn, nextExercise } from '../split';
import {
  bestE1RM,
  detectPRs,
  metricValue,
  newestFirst,
  oldestFirst,
  suggestNext,
  topSet,
  type Metric,
  type PRKind,
  type Suggestion,
} from '../stats';
import type { Exercise, Session, Settings, SplitDay, Unit } from '../types';
import { PR_LABEL, logForm, type LogForm } from './logForm';
import { dayChips, loadAll } from './parts';
import type { View } from './view';

const HISTORY_PAGE = 15;

function suggestionText(s: Suggestion, unit: Unit): string {
  switch (s.kind) {
    case 'add-weight':
      return `Every set hit ${s.reps} reps last time. Try ${fmtNum(s.next)} ${unit} today.`;
    case 'fill-reps':
      return `Get every set to ${s.reps} reps at ${fmtNum(s.weight)} ${unit} before adding weight.`;
    case 'add-rep':
      return 'Try to add one rep to any set.';
    case 'beat-one':
      return `Beat one set: one more rep, or +${fmtNum(s.step)} ${unit}.`;
  }
}

function prBadge(kinds: PRKind[] | undefined): HTMLElement | null {
  if (!kinds?.length) return null;
  return h('span', { class: 'badge', title: kinds.map((k) => PR_LABEL[k]).join(', ') }, '★ PR');
}

function lastTimeCard(exercise: Exercise, last: Session | undefined, settings: Settings): HTMLElement {
  const { unit } = settings;
  if (!last) {
    return h(
      'section',
      { class: 'card last-time' },
      h('p', { class: 'eyebrow' }, 'First session'),
      h('p', null, `Enter what you do today. Next time you open ${exercise.name}, it will show here.`),
    );
  }
  const sets = displaySets(last.sets, unit);
  const suggestion = suggestNext({ ...last, sets }, settings.step);
  return h(
    'section',
    { class: 'card last-time', 'aria-label': 'Last time' },
    h('p', { class: 'eyebrow' }, `Last time · ${relativeDay(last.date)}`, relativeDay(last.date) === formatDate(last.date) ? '' : ` (${formatDate(last.date)})`),
    h('p', { class: 'last-sets' }, formatSets(sets, unit)),
    last.note && h('p', { class: 'note' }, last.note),
    suggestion && h('p', { class: 'cue' }, suggestionText(suggestion, unit)),
  );
}

const METRICS: { id: Metric; label: string; name: string }[] = [
  { id: 'top', label: 'Top set', name: 'Heaviest set' },
  { id: 'e1rm', label: 'Est. 1RM', name: 'Estimated one-rep max' },
  { id: 'volume', label: 'Volume', name: 'Volume (weight × reps)' },
  { id: 'reps', label: 'Reps', name: 'Total reps' },
];

function progressCard(sessions: Session[], unit: Unit): HTMLElement {
  if (!sessions.length) {
    return h(
      'section',
      { class: 'card', 'aria-label': 'Progress' },
      h('h2', null, 'Progress'),
      h('p', { class: 'muted' }, 'Your trend appears here after two sessions.'),
    );
  }
  const ordered = oldestFirst(sessions);
  const bodyweightOnly = sessions.every((s) => s.sets.every((set) => set.weight === 0));
  let metric: Metric = bodyweightOnly ? 'reps' : 'top';
  const chartSlot = h('div');

  const allSets = sessions.flatMap((s) => displaySets(s.sets, unit));
  const best = topSet(allSets);
  const bestE1 = bestE1RM(allSets);
  const summary = h(
    'dl',
    { class: 'stats' },
    h('div', null, h('dt', null, 'Sessions'), h('dd', null, String(sessions.length))),
    best && !bodyweightOnly && h('div', null, h('dt', null, 'Heaviest set'), h('dd', null, `${fmtNum(best.weight)} ${unit} × ${best.reps}`)),
    bestE1 > 0 && h('div', null, h('dt', null, 'Best est. 1RM'), h('dd', null, `${fmtNum(bestE1)} ${unit}`)),
    bodyweightOnly &&
      h('div', null, h('dt', null, 'Most reps in a set'), h('dd', null, String(Math.max(...allSets.map((s) => s.reps))))),
  );

  function drawChart(): void {
    const info = METRICS.find((m) => m.id === metric)!;
    const points: ChartPoint[] = ordered.map((s) => {
      const sets = displaySets(s.sets, unit);
      const value = metricValue(sets, metric);
      return {
        date: s.date,
        value,
        valueLabel: metric === 'reps' ? `${value} reps` : `${fmtNum(value)} ${unit}`,
        detail: formatSets(sets, unit),
      };
    });
    const first = points[0]!;
    const last = points[points.length - 1]!;
    chartSlot.replaceChildren(
      lineChart(points, `${info.name} over ${points.length} sessions, from ${first.valueLabel} on ${formatDate(first.date)} to ${last.valueLabel} on ${formatDate(last.date)}.`),
    );
  }

  const tabs = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Chart' },
    ...METRICS.map((m) => {
      const button = h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(m.id === metric),
          onClick: () => {
            metric = m.id;
            for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-checked', String(b === button));
            drawChart();
          },
        },
        m.label,
      );
      return button;
    }),
  );

  const enough = sessions.length >= 2;
  if (enough) drawChart();
  return h(
    'section',
    { class: 'card', 'aria-label': 'Progress' },
    h('h2', null, 'Progress'),
    enough ? [bodyweightOnly ? null : tabs, chartSlot] : h('p', { class: 'muted' }, 'Log one more session to see your trend.'),
    summary,
  );
}

function historyCard(sessions: Session[], unit: Unit, form: LogForm): HTMLElement {
  const prs = detectPRs(sessions);
  const ordered = newestFirst(sessions);
  const list = h('ol', { class: 'history' });
  let shown = 0;

  function item(s: Session): HTMLLIElement {
    return h(
      'li',
      null,
      h(
        'div',
        { class: 'row-between' },
        h('span', { class: 'history-date' }, formatDate(s.date)),
        prBadge(prs.get(s.id)),
      ),
      h('p', { class: 'history-sets' }, formatSets(displaySets(s.sets, unit), unit)),
      s.note && h('p', { class: 'note' }, s.note),
      h(
        'div',
        { class: 'history-actions' },
        h('button', { class: 'link', type: 'button', onClick: () => form.edit(s) }, 'Edit'),
        h(
          'button',
          {
            class: 'link danger',
            type: 'button',
            onClick: async () => {
              if (!confirm(`Delete the session from ${formatDate(s.date)}?`)) return;
              try {
                await deleteSession(s.id);
                toast('Session deleted');
                rerender(true);
              } catch (error) {
                toast(`Couldn’t delete: ${errorMessage(error)}`);
              }
            },
          },
          'Delete',
        ),
      ),
    );
  }

  const more = h('button', { class: 'secondary', type: 'button' });
  function showMore(): void {
    const next = ordered.slice(shown, shown + HISTORY_PAGE);
    list.append(...next.map(item));
    shown += next.length;
    more.hidden = shown >= ordered.length;
    more.textContent = `Show more (${ordered.length - shown} left)`;
  }
  more.addEventListener('click', showMore);
  showMore();

  return h(
    'section',
    { class: 'card', 'aria-label': 'History' },
    h('h2', null, 'History'),
    ordered.length ? [list, more] : h('p', { class: 'muted' }, 'Nothing logged yet.'),
  );
}

/** Shown once this exercise is logged today while training a day: where to go next. */
function nextCard(day: SplitDay, exercise: Exercise, exercises: Exercise[], allSessions: Session[]): HTMLElement | null {
  const done = exercisesDoneOn(allSessions, todayISO());
  if (!done.has(exercise.id)) return null;
  const nextId = nextExercise(day, exercise.id, done);
  const next = exercises.find((e) => e.id === nextId);
  return h(
    'section',
    { class: 'card next-card', 'aria-label': 'Next exercise' },
    h('p', { class: 'eyebrow' }, `✓ Done today · ${day.name}`),
    next
      ? h('a', { class: 'button primary', href: href({ name: 'exercise', id: next.id, dayId: day.id }) }, `Next: ${next.name} →`)
      : [
          h('p', null, `That’s everything in ${day.name} for today.`),
          h('a', { class: 'button secondary', href: href({ name: 'day', dayId: day.id }) }, `Back to ${day.name}`),
        ],
  );
}

/** Which days of the split this exercise is part of; changes save straight away. */
function daysCard(exercise: Exercise, days: SplitDay[]): HTMLElement | null {
  if (!days.length) return null;
  const current = new Set(daysContaining(exercise.id, days).map((d) => d.id));
  return h(
    'section',
    { class: 'card stack', 'aria-label': 'Days' },
    h('h2', null, 'Days'),
    h('p', { class: 'muted small' }, `Which days of your split ${exercise.name} is part of.`),
    dayChips(days, current, async (ids) => {
      try {
        await setExerciseDays(exercise.id, ids);
        toast(ids.length ? 'Days updated' : 'Not in any day now');
      } catch (error) {
        toast(`Couldn’t save: ${errorMessage(error)}`);
        void rerender(true);
      }
    }),
  );
}

function manageCard(exercise: Exercise, sessionCount: number, back: Route): HTMLElement {
  return h(
    'section',
    { class: 'manage row-gap' },
    h(
      'button',
      {
        class: 'secondary',
        type: 'button',
        onClick: async () => {
          const name = prompt('Rename exercise', exercise.name);
          if (name === null || name.trim() === exercise.name) return;
          try {
            await renameExercise(exercise.id, name);
            toast('Renamed');
            rerender(true);
          } catch (error) {
            toast(error instanceof DuplicateExerciseError ? error.message : `Couldn’t rename: ${errorMessage(error)}`);
          }
        },
      },
      'Rename',
    ),
    h(
      'button',
      {
        class: 'secondary danger',
        type: 'button',
        onClick: async () => {
          const what = sessionCount ? ` and its ${sessionCount} logged session${sessionCount === 1 ? '' : 's'}` : '';
          if (!confirm(`Delete “${exercise.name}”${what}? This can’t be undone.`)) return;
          try {
            await deleteExercise(exercise.id);
            toast(`Deleted ${exercise.name}`);
            go(back);
          } catch (error) {
            toast(`Couldn’t delete: ${errorMessage(error)}`);
          }
        },
      },
      'Delete exercise',
    ),
  );
}

/** `dayId`: the day it was opened from, for Back, "Next" and tagging new sessions. */
export async function exerciseView(id: string, dayId?: string): Promise<View> {
  const { exercises, sessions: allSessions, days, settings } = await loadAll();
  const exercise = exercises.find((e) => e.id === id);
  const day = days.find((d) => d.id === dayId);
  const back: Route = day ? { name: 'day', dayId: day.id } : { name: 'all' };
  if (!exercise) {
    return {
      title: 'Not found',
      back,
      body: h(
        'div',
        { class: 'empty' },
        h('p', null, 'This exercise doesn’t exist any more.'),
        h('a', { class: 'button secondary', href: href(back) }, 'Back'),
      ),
    };
  }

  const sessions = allSessions.filter((s) => s.exerciseId === id);
  const form = logForm(exercise, sessions, settings, day?.id);
  const body = h(
    'div',
    { class: 'stack' },
    day && nextCard(day, exercise, exercises, allSessions),
    lastTimeCard(exercise, newestFirst(sessions)[0], settings),
    form.el,
    progressCard(sessions, settings.unit),
    historyCard(sessions, settings.unit, form),
    daysCard(exercise, days),
    manageCard(exercise, sessions.length, back),
  );
  return { title: exercise.name, back, body };
}
