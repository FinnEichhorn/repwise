import { h } from '../dom';
import { daysBetween, formatDate, formatSession, relativeDay, todayISO, weekdayDate } from '../format';
import { sessionsByDate, type HistoryDate } from '../history';
import { href } from '../router';
import { exerciseRow, loadAll } from './parts';
import type { View } from './view';

const DATES_PER_PAGE = 14;

/** Every session, grouped by the date it was trained, newest first. */
export async function historyView(): Promise<View> {
  const { exercises, sessions, days, settings } = await loadAll();
  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  const dayById = new Map(days.map((d) => [d.id, d]));
  const dates = sessionsByDate(sessions.filter((s) => exerciseById.has(s.exerciseId)));

  if (!dates.length) {
    return {
      title: 'History',
      back: { name: 'home' },
      body: h('div', { class: 'empty' }, h('p', null, 'Nothing logged yet. Your workouts will appear here, by date.')),
    };
  }

  function dateCard({ date, sessions: logged, dayIds }: HistoryDate): HTMLElement {
    const when = relativeDay(date);
    const dayNames = dayIds.flatMap((id) => dayById.get(id)?.name ?? []);
    const count = `${logged.length} exercise${logged.length === 1 ? '' : 's'}`;
    // Folded to the date, the days trained and how many exercises; tap for what was done on each.
    return h(
      'details',
      { class: 'card history-date-card' },
      h(
        'summary',
        null,
        h(
          'div',
          { class: 'history-summary' },
          h(
            'div',
            { class: 'row-between' },
            h('h2', null, weekdayDate(date)),
            when !== formatDate(date) && h('span', { class: 'muted small' }, when),
          ),
          h('p', { class: 'exercise-meta' }, [...dayNames, count].join(' · ')),
        ),
      ),
      h(
        'ul',
        { class: 'exercise-list' },
        ...logged.map((s) =>
          exerciseRow(exerciseById.get(s.exerciseId)!, {
            route: { name: 'exercise', id: s.exerciseId },
            meta: formatSession(s, settings.unit),
            extra: s.swappedFrom && exerciseById.has(s.swappedFrom) ? `Instead of ${exerciseById.get(s.swappedFrom)!.name}` : undefined,
          }),
        ),
      ),
    );
  }

  const list = h('div', { class: 'stack' });
  const more = h('button', { class: 'secondary', type: 'button' });
  let shown = 0;
  function showMore(): void {
    const next = dates.slice(shown, shown + DATES_PER_PAGE);
    list.append(...next.map(dateCard));
    shown += next.length;
    more.hidden = shown >= dates.length;
    more.textContent = `Show older (${dates.length - shown} more days)`;
  }
  more.addEventListener('click', showMore);
  showMore();

  // Dates are newest first, so the first is the last day trained.
  const since = daysBetween(dates[0]!.date, todayISO());
  const total = `Last trained ${since <= 0 ? 'today' : since === 1 ? 'yesterday' : `${since} days ago`}`;
  return {
    title: 'History',
    back: { name: 'home' },
    body: h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted' }, total),
      list,
      more,
      h('a', { class: 'button primary', href: href({ name: 'summary' }) }, 'Summary'),
    ),
  };
}
