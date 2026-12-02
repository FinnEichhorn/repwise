import { lineChart, type ChartPoint } from '../chart';
import {
  DuplicateExerciseError,
  deleteExercise,
  deleteSession,
  renameExercise,
  setDayExercises,
  setExerciseDays,
  setExerciseKind,
} from '../db';
import { errorMessage, h, toast } from '../dom';
import {
  DISTANCE_UNIT,
  SPEED_UNIT,
  displayCardio,
  displaySets,
  fmtNum,
  formatDate,
  formatDuration,
  formatSession,
  relativeDay,
  todayISO,
} from '../format';
import { go, href, rerender, type Route } from '../router';
import { sketchFor, sketchIcon } from '../sketches';
import { daysContaining, exercisesDoneOn, nextExercise } from '../split';
import {
  bestE1RM,
  cardioDistance,
  cardioMetricValue,
  cardioSeconds,
  detectPRs,
  metricValue,
  newestFirst,
  oldestFirst,
  topSet,
  topSpeed,
  workingSets,
  type CardioMetric,
  type Metric,
  type PRKind,
} from '../stats';
import { isCardio, type Exercise, type Session, type Settings, type SplitDay, type Unit } from '../types';
import { PR_LABEL, logForm, type LogForm } from './logForm';
import { dayChips, loadAll } from './parts';
import type { View } from './view';

const HISTORY_PAGE = 15;

function prBadge(kinds: PRKind[] | undefined): HTMLElement | null {
  if (!kinds?.length) return null;
  return h('span', { class: 'badge', title: kinds.map((k) => PR_LABEL[k]).join(', ') }, 'PR');
}

function lastTimeCard(exercise: Exercise, last: Session | undefined, settings: Settings): HTMLElement {
  const { unit } = settings;
  const sketch = sketchIcon(sketchFor(exercise.name), 56);
  if (!last) {
    return h(
      'section',
      { class: 'card last-time' },
      sketch,
      h('p', { class: 'eyebrow' }, 'First session'),
      h('p', null, `Enter what you do today. Next time you open ${exercise.name}, it will show here.`),
    );
  }
  return h(
    'section',
    { class: 'card last-time', 'aria-label': 'Last time' },
    sketch,
    h('p', { class: 'eyebrow' }, `Last time · ${relativeDay(last.date)}`, relativeDay(last.date) === formatDate(last.date) ? '' : ` (${formatDate(last.date)})`),
    h('p', { class: 'last-sets' }, formatSession(last, unit)),
    last.note && h('p', { class: 'note' }, last.note),
  );
}

/** One chart the Progress card can show. */
interface ChartMetric {
  /** Tab label. */
  label: string;
  /** Spoken name, for the chart's description. */
  name: string;
  value(session: Session): number;
  valueLabel(value: number): string;
}

const stat = (label: string, value: string) => h('div', null, h('dt', null, label), h('dd', null, value));

/** The chart, with a tab per metric (no tabs when there's only one), and the summary below. */
function progressCard(sessions: Session[], unit: Unit, metrics: ChartMetric[], summary: HTMLElement): HTMLElement {
  const ordered = oldestFirst(sessions);
  let metric = metrics[0]!;
  const chartSlot = h('div');

  function drawChart(): void {
    const points: ChartPoint[] = ordered.map((s) => {
      const value = metric.value(s);
      return { date: s.date, value, valueLabel: metric.valueLabel(value), detail: formatSession(s, unit) };
    });
    const first = points[0]!;
    const last = points[points.length - 1]!;
    chartSlot.replaceChildren(
      lineChart(points, `${metric.name} over ${points.length} sessions, from ${first.valueLabel} on ${formatDate(first.date)} to ${last.valueLabel} on ${formatDate(last.date)}.`),
    );
  }

  const tabs = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Chart' },
    ...metrics.map((m) => {
      const button = h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(m === metric),
          onClick: () => {
            metric = m;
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
    enough ? [metrics.length > 1 ? tabs : null, chartSlot] : h('p', { class: 'muted' }, 'Log one more session to see your trend.'),
    summary,
  );
}

function emptyProgressCard(): HTMLElement {
  return h(
    'section',
    { class: 'card', 'aria-label': 'Progress' },
    h('h2', null, 'Progress'),
    h('p', { class: 'muted' }, 'Your trend appears here after two sessions.'),
  );
}

const STRENGTH_METRICS: { id: Metric; label: string; name: string }[] = [
  { id: 'top', label: 'Top set', name: 'Heaviest set' },
  { id: 'e1rm', label: 'Est. 1RM', name: 'Estimated one-rep max' },
  { id: 'volume', label: 'Volume', name: 'Volume (weight × reps)' },
  { id: 'reps', label: 'Reps', name: 'Total reps' },
];

function strengthProgress(sessions: Session[], unit: Unit): HTMLElement {
  const bodyweightOnly = sessions.every((s) => workingSets(s.sets).every((set) => set.weight === 0));
  const metrics: ChartMetric[] = STRENGTH_METRICS.filter((m) => !bodyweightOnly || m.id === 'reps').map((m) => ({
    label: m.label,
    name: m.name,
    value: (s) => metricValue(displaySets(s.sets, unit), m.id),
    valueLabel: (v) => (m.id === 'reps' ? `${v} reps` : `${fmtNum(v)} ${unit}`),
  }));

  const allSets = sessions.flatMap((s) => workingSets(displaySets(s.sets, unit)));
  const best = topSet(allSets);
  const bestE1 = bestE1RM(allSets);
  const summary = h(
    'dl',
    { class: 'stats' },
    stat('Sessions', String(sessions.length)),
    best && !bodyweightOnly && stat('Heaviest set', `${fmtNum(best.weight)} ${unit} × ${best.reps}`),
    bestE1 > 0 && stat('Best est. 1RM', `${fmtNum(bestE1)} ${unit}`),
    bodyweightOnly && allSets.length > 0 && stat('Most reps in a set', String(Math.max(...allSets.map((s) => s.reps)))),
  );
  return progressCard(sessions, unit, metrics, summary);
}

function cardioProgress(sessions: Session[], unit: Unit): HTMLElement {
  const su = SPEED_UNIT;
  const du = DISTANCE_UNIT;
  const entries = (s: Session) => displayCardio(s.cardio ?? []);
  const anySpeed = sessions.some((s) => topSpeed(s.cardio ?? []) > 0);
  const metric = (label: string, name: string, id: CardioMetric, valueLabel: (v: number) => string): ChartMetric => ({
    label,
    name,
    value: (s) => cardioMetricValue(entries(s), id),
    valueLabel,
  });
  const time = metric('Time', 'Total time', 'time', (v) => formatDuration(v * 60));
  const metrics = anySpeed
    ? [
        metric('Distance', 'Distance', 'distance', (v) => `${fmtNum(v)} ${du}`),
        time,
        metric('Speed', 'Average speed', 'speed', (v) => `${fmtNum(v)} ${su}`),
      ]
    : [time];

  const best = (measure: (s: Session) => number) => Math.max(...sessions.map(measure));
  const longest = best((s) => cardioSeconds(s.cardio ?? []));
  const farthest = best((s) => cardioDistance(entries(s)));
  const fastest = best((s) => topSpeed(entries(s)));
  const summary = h(
    'dl',
    { class: 'stats' },
    stat('Sessions', String(sessions.length)),
    stat('Longest', formatDuration(longest)),
    farthest > 0 && stat('Farthest', `${fmtNum(farthest)} ${du}`),
    fastest > 0 && stat('Fastest', `${fmtNum(fastest)} ${su}`),
  );
  return progressCard(sessions, unit, metrics, summary);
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
      h('p', { class: 'history-sets' }, formatSession(s, unit)),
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

/**
 * Rename / remove / delete. Opened from a day, "Remove from <day>" comes
 * first: it keeps the exercise and its history so it can be added back.
 * Deleting erases it everywhere, so that's spelt out.
 */
function manageCard(exercise: Exercise, sessionCount: number, back: Route, day: SplitDay | undefined): HTMLElement {
  const inDay = day?.exerciseIds.includes(exercise.id) ? day : undefined;
  const sessions = `${sessionCount} logged session${sessionCount === 1 ? '' : 's'}`;
  return h(
    'section',
    { class: 'manage stack' },
    inDay &&
      h(
        'button',
        {
          class: 'secondary',
          type: 'button',
          onClick: async () => {
            try {
              await setDayExercises(inDay.id, inDay.exerciseIds.filter((id) => id !== exercise.id));
              toast(`Removed from ${inDay.name}. History kept.`);
              go({ name: 'day', dayId: inDay.id });
            } catch (error) {
              toast(`Couldn’t remove: ${errorMessage(error)}`);
            }
          },
        },
        `Remove from ${inDay.name}`,
      ),
    h(
      'div',
      { class: 'row-gap' },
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
      // Only before anything is logged, so one exercise never mixes sets and cardio.
      !sessionCount &&
        h(
          'button',
          {
            class: 'secondary',
            type: 'button',
            onClick: async () => {
              try {
                await setExerciseKind(exercise.id, isCardio(exercise) ? 'strength' : 'cardio');
                toast(isCardio(exercise) ? 'Now logged as weight × reps' : 'Now logged as cardio');
                rerender(true);
              } catch (error) {
                toast(`Couldn’t change: ${errorMessage(error)}`);
              }
            },
          },
          isCardio(exercise) ? 'Make it strength' : 'Make it cardio',
        ),
      h(
        'button',
        {
          class: 'secondary danger',
          type: 'button',
          onClick: async () => {
            const what = sessionCount ? `, including its ${sessions},` : '';
            const keep = inDay ? `\n\nTo only take it out of ${inDay.name}, use “Remove from ${inDay.name}” instead.` : '';
            if (!confirm(`Delete “${exercise.name}” from every day${what} for good? This can’t be undone.${keep}`)) return;
            try {
              await deleteExercise(exercise.id);
              toast(`Deleted ${exercise.name}`);
              go(back);
            } catch (error) {
              toast(`Couldn’t delete: ${errorMessage(error)}`);
            }
          },
        },
        'Delete everywhere',
      ),
    ),
    h(
      'p',
      { class: 'muted small' },
      sessionCount ? `Deleting everywhere also erases its ${sessions}.` : 'Deleting everywhere removes it from every day.',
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
    !sessions.length
      ? emptyProgressCard()
      : isCardio(exercise)
        ? cardioProgress(sessions, settings.unit)
        : strengthProgress(sessions, settings.unit),
    historyCard(sessions, settings.unit, form),
    daysCard(exercise, days),
    manageCard(exercise, sessions.length, back, day),
  );
  return { title: exercise.name, back, body };
}
