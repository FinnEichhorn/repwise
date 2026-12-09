import { changeLabel } from '../bodyweight';
import { listWeights } from '../db';
import { h } from '../dom';
import { DISTANCE_UNIT, addDays, daysBetween, fmtNum, formatDate, formatDuration, formatWeight, toDisplay, todayISO } from '../format';
import { href } from '../router';
import {
  halfYearPeriod,
  monthPeriod,
  rollingPeriod,
  summarize,
  type ExerciseGain,
  type Period,
  type Summary,
  type SummaryRange,
} from '../summary';
import type { BodyWeight, Exercise, Unit } from '../types';
import { loadAll } from './parts';
import type { View } from './view';

const RANGES: { range: SummaryRange; label: string; name: string; before: string }[] = [
  { range: '1m', label: 'Month', name: 'the last month', before: 'the month before' },
  { range: '6m', label: '6 months', name: 'the last 6 months', before: 'the 6 months before' },
  { range: '1y', label: 'Year', name: 'the last year', before: 'the year before' },
];

const WEEKDAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

/** Rough weights, for "that's about 3 cars". */
const ELEPHANT_KG = 6000;
const CAR_KG = 1500;

/** Kept while the app is open, so coming back shows the same range. */
let chosen: SummaryRange = '1m';

const plural = (n: number, one: string, many = `${one}s`): string => `${fmtNum(n)} ${n === 1 ? one : many}`;

function card(label: string, big: string | null, ...rest: (Node | string | null | false)[]): HTMLElement {
  return h('section', { class: 'card wrap-card', 'aria-label': label }, h('p', { class: 'eyebrow' }, label), big && h('p', { class: 'wrap-big' }, big), ...rest);
}

function line(text: string | false | null): HTMLElement | null {
  return text ? h('p', { class: 'wrap-line' }, text) : null;
}

function setText(set: ExerciseGain['from'], unit: Unit): string {
  return set.weight === 0 ? `${set.reps} reps` : `${formatWeight(toDisplay(set.weight, unit), unit)} × ${set.reps}`;
}

function comparison(now: number, before: number | null, name: string): string | null {
  if (before === null) return null;
  const diff = now - before;
  if (diff === 0) return `The same as ${name}.`;
  return `${fmtNum(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'} than ${name}.`;
}

function liftedLine(kg: number): string | null {
  if (kg >= ELEPHANT_KG * 1.5) return `That’s about ${fmtNum(Math.round(kg / ELEPHANT_KG))} elephants.`;
  if (kg >= CAR_KG * 1.5) return `That’s about ${fmtNum(Math.round(kg / CAR_KG))} cars.`;
  return null;
}

/** How a period is named in the text: "Nothing logged in {name}", "3 more than {before}". */
interface Labels {
  name: string;
  before: string;
}

const monthName = (iso: string, year = false): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: year ? 'numeric' : undefined, timeZone: 'UTC' });

/** A fixed period from a link: a calendar month, a half-year, or the first month. */
function fixedPeriod(from: string, to: string, firstEver: string | undefined): { period: Period; title: string; labels: Labels } {
  const month = monthPeriod(from);
  if (month.from === from && month.to === to) {
    return { period: month, title: monthName(from, true), labels: { name: monthName(from), before: monthName(month.beforeFrom) } };
  }
  const half = halfYearPeriod(from);
  if (half.from === from && half.to === to) {
    return {
      period: half,
      title: `${monthName(from)} – ${monthName(to, true)}`,
      labels: { name: 'these 6 months', before: 'the 6 months before' },
    };
  }
  const period = { from, to, beforeFrom: addDays(from, -(daysBetween(from, to) + 1)) };
  const title = from === firstEver ? 'Your first month' : `${formatDate(from)} – ${formatDate(to)}`;
  return { period, title, labels: { name: 'this period', before: 'the period before' } };
}

function cards(
  s: Summary,
  { name, before }: Labels,
  exerciseById: ReadonlyMap<string, Exercise>,
  unit: Unit,
  weights: BodyWeight[],
): HTMLElement[] {
  const nameOf = (id: string): string => exerciseById.get(id)?.name ?? 'An exercise';
  if (!s.workouts) {
    return [h('div', { class: 'empty' }, h('p', null, `Nothing logged in ${name}. Your summary fills in as you train.`))];
  }

  const out: (HTMLElement | null)[] = [];
  out.push(
    card(
      'Workouts',
      fmtNum(s.workouts),
      line(s.perWeek !== null && `About ${plural(s.perWeek, 'workout')} a week.`),
      line(comparison(s.workouts, s.workoutsBefore, before)),
      line(
        s.daysOff > 0 &&
          `${plural(s.daysOff, 'day')} on a break ${s.daysOff === 1 ? 'isn’t' : 'aren’t'} counted in the weekly numbers${s.workoutsBefore !== null ? ' or the comparison' : ''}.`,
      ),
    ),
  );

  if (s.bestStreakWeeks >= 2 || s.favouriteWeekday !== null) {
    out.push(
      card(
        'Consistency',
        s.bestStreakWeeks >= 2 ? `${s.bestStreakWeeks} weeks` : null,
        s.bestStreakWeeks >= 2 && line('Your best run of weeks in a row with at least one workout.'),
        s.favouriteWeekday !== null && line(`${WEEKDAYS[s.favouriteWeekday]} are your day: you trained on them most.`),
      ),
    );
  }

  if (s.sets) {
    const lifted = Math.round(toDisplay(s.liftedKg, unit));
    out.push(
      card(
        'Lifted',
        lifted ? `${fmtNum(lifted)} ${unit}` : plural(s.sets, 'set'),
        line(lifted ? liftedLine(s.liftedKg) : null),
        line(`${plural(s.sets, 'working set')} and ${plural(s.reps, 'rep')}.`),
      ),
    );
  }

  const ups = s.gains.filter((g) => g.percent >= 0.5).slice(0, 3);
  if (ups.length) {
    out.push(
      card(
        'Biggest gains',
        null,
        h(
          'ol',
          { class: 'wrap-list' },
          ...ups.map((g) =>
            h(
              'li',
              null,
              h('span', { class: 'wrap-item' }, nameOf(g.exerciseId)),
              h('span', { class: 'wrap-pct' }, `+${fmtNum(Math.round(g.percent))}%`),
              h('span', { class: 'wrap-sub muted small' }, `${setText(g.from, unit)} → ${setText(g.to, unit)}`),
            ),
          ),
        ),
        line('Your best session compared with your first in this period.'),
      ),
    );
  }

  if (s.topGroup) {
    const growing = s.groupGains.filter((g) => g.percent >= 0.5);
    out.push(
      card(
        'Muscle groups',
        s.topGroup.group,
        line(`Got the most work: ${plural(s.topGroup.sets, 'set')}.`),
        growing.length > 0 &&
          h(
            'ul',
            { class: 'wrap-list' },
            ...growing.map((g) =>
              h('li', null, h('span', { class: 'wrap-item' }, g.group), h('span', { class: 'wrap-pct' }, `+${fmtNum(Math.round(g.percent))}%`)),
            ),
          ),
        growing.length > 0 && line('How much stronger each group got, on average across its exercises.'),
      ),
    );
  }

  if (s.records) {
    out.push(card('Personal records', fmtNum(s.records), line(s.records === 1 ? 'Session with a new best.' : 'Sessions with a new best.')));
  }

  if (s.mostDone) {
    out.push(card('Most done', null, h('p', { class: 'wrap-name' }, nameOf(s.mostDone.exerciseId)), line(`${plural(s.mostDone.sessions, 'session')}.`)));
  }

  if (s.cardioSeconds) {
    out.push(
      card(
        'Cardio',
        formatDuration(s.cardioSeconds),
        line(s.cardioKm >= 0.1 && `${fmtNum(Math.round(s.cardioKm * 10) / 10)} ${DISTANCE_UNIT} covered.`),
      ),
    );
  }

  const change = changeLabel(weights.filter((w) => w.date >= s.from && w.date <= s.to).sort((a, b) => a.date.localeCompare(b.date)));
  if (change) out.push(card('Body weight', change, line(`From your first weigh-in in ${name} to your latest.`)));

  return out.filter((c): c is HTMLElement => c !== null);
}

/**
 * A period's training put together: how often, how much, and what got
 * stronger. The last month, 6 months or year; or exactly `fixed`, when
 * opened from the home screen's "Your summary is ready".
 */
export async function summaryView(fixed?: { from: string; to: string }): Promise<View> {
  const [{ exercises, sessions, settings }, weights] = await Promise.all([loadAll(), listWeights()]);
  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  const today = todayISO();

  const span = h('p', { class: 'muted small' });
  const results = h('div', { class: 'stack' });
  function draw(period: Period, labels: Labels): void {
    const summary = summarize(period, sessions, exercises, settings.timeOff);
    span.textContent = summary.workouts ? `${formatDate(summary.from)} – ${formatDate(summary.to)}` : '';
    results.replaceChildren(...cards(summary, labels, exerciseById, settings.unit, weights));
  }

  if (fixed) {
    const firstEver = sessions.reduce<string | undefined>((min, s) => (!min || s.date < min ? s.date : min), undefined);
    const { period, title, labels } = fixedPeriod(fixed.from, fixed.to, firstEver);
    draw(period, labels);
    return {
      title: 'Summary',
      back: { name: 'home' },
      body: h(
        'div',
        { class: 'stack' },
        h('h2', { class: 'wrap-title' }, title),
        span,
        results,
        h('a', { class: 'button secondary', href: href({ name: 'summary' }) }, 'See the last month, 6 months or year'),
      ),
    };
  }

  const drawChosen = (): void => {
    const { name, before } = RANGES.find((r) => r.range === chosen)!;
    draw(rollingPeriod(chosen, today), { name, before });
  };

  const tabs = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Time frame' },
    ...RANGES.map(({ range, label }) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(range === chosen),
          'data-range': range,
          onClick: () => {
            chosen = range;
            for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.range === range));
            drawChosen();
          },
        },
        label,
      ),
    ),
  );
  drawChosen();

  return {
    title: 'Summary',
    back: { name: 'history' },
    body: h('div', { class: 'stack' }, tabs, span, results),
  };
}
