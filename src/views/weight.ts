import { BODY_WEIGHT_UNIT as U, changeLabel, inRange, parseBodyWeight, type WeightRange } from '../bodyweight';
import { lineChart, type ChartPoint } from '../chart';
import { deleteWeight, listWeights, saveWeight } from '../db';
import { errorMessage, h, toast } from '../dom';
import { fmtNum, formatDate, isISODate, relativeDay, todayISO } from '../format';
import { rerender } from '../router';
import type { BodyWeight } from '../types';
import type { View } from './view';

const RANGES: { range: WeightRange; label: string; name: string }[] = [
  { range: '1m', label: 'Month', name: 'the last month' },
  { range: '6m', label: '6 months', name: 'the last 6 months' },
  { range: '1y', label: 'Year', name: 'the last year' },
  { range: 'all', label: 'All time', name: 'all time' },
];

/** Kept while the app is open, so coming back shows the same range. */
let chosen: WeightRange = 'all';

const HISTORY_PAGE = 30;

/** Log body weight and see it over a chosen range. */
export async function weightView(): Promise<View> {
  const weights = await listWeights();
  const today = todayISO();
  const newestFirst = [...weights].sort((a, b) => b.date.localeCompare(a.date));
  const latest = newestFirst[0];

  // ---- Log a weigh-in ----
  const input = h('input', {
    type: 'text',
    id: 'weight-input',
    inputmode: 'decimal',
    autocomplete: 'off',
    placeholder: latest ? fmtNum(latest.lb) : U,
    'aria-describedby': 'weight-error',
  });
  const dateInput = h('input', { type: 'date', id: 'weight-date', max: today, value: today, required: true });
  const error = h('p', { class: 'error', id: 'weight-error', role: 'alert' });

  const form = h(
    'form',
    {
      class: 'card stack',
      onSubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        const parsed = parseBodyWeight(input.value);
        const date = dateInput.value;
        if ('error' in parsed) {
          error.textContent = parsed.error;
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        if (!isISODate(date) || date > today) {
          error.textContent = 'Choose a date that isn’t in the future.';
          dateInput.focus();
          return;
        }
        try {
          const replaced = weights.some((w) => w.date === date);
          await saveWeight(date, parsed.lb);
          toast(replaced ? `Updated ${formatDate(date)} to ${fmtNum(parsed.lb)} ${U}` : `Saved ${fmtNum(parsed.lb)} ${U}`);
          rerender(true);
        } catch (err) {
          error.textContent = `Couldn’t save: ${errorMessage(err)}`;
        }
      },
    },
    h('h2', null, 'Log your weight'),
    h(
      'div',
      { class: 'row-gap' },
      h('div', null, h('label', { for: 'weight-input' }, `Weight (${U})`), input),
      h('div', null, h('label', { for: 'weight-date' }, 'Date'), dateInput),
    ),
    error,
    h('button', { class: 'primary', type: 'submit' }, 'Save weight'),
    latest && h('p', { class: 'muted small' }, `Last weigh-in: ${fmtNum(latest.lb)} ${U}, ${relativeDay(latest.date, today).toLowerCase()}.`),
  );
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    error.textContent = '';
  });

  // ---- Chart ----
  const chartSlot = h('div', { class: 'stack' });

  function drawChart(): void {
    const { name } = RANGES.find((r) => r.range === chosen)!;
    const shown = inRange(weights, chosen, today);
    if (shown.length < 2) {
      chartSlot.replaceChildren(
        h(
          'p',
          { class: 'muted' },
          weights.length < 2
            ? 'Log two weigh-ins to see your trend.'
            : `Not enough weigh-ins in ${name} for a chart. Try a longer range.`,
        ),
      );
      return;
    }
    const points: ChartPoint[] = shown.map((w) => ({
      date: w.date,
      value: w.lb,
      valueLabel: `${fmtNum(w.lb)} ${U}`,
      detail: formatDate(w.date, today),
    }));
    const first = points[0]!;
    const last = points[points.length - 1]!;
    const lows = Math.min(...shown.map((w) => w.lb));
    const highs = Math.max(...shown.map((w) => w.lb));
    chartSlot.replaceChildren(
      lineChart(
        points,
        `Body weight over ${name}, ${points.length} weigh-ins, from ${first.valueLabel} on ${formatDate(first.date)} to ${last.valueLabel} on ${formatDate(last.date)}.`,
      ),
      h(
        'dl',
        { class: 'stats' },
        stat('Change', changeLabel(shown)!),
        stat('Lowest', `${fmtNum(lows)} ${U}`),
        stat('Highest', `${fmtNum(highs)} ${U}`),
      ),
    );
  }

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
            drawChart();
          },
        },
        label,
      ),
    ),
  );
  drawChart();

  const progress = h(
    'section',
    { class: 'card', 'aria-label': 'Trend' },
    h('h2', null, 'Trend'),
    weights.length >= 2 ? tabs : null,
    chartSlot,
  );

  // ---- Every weigh-in ----
  const list = h('ul', { class: 'history', 'aria-label': 'Weigh-ins' });
  let shownCount = 0;
  const more = h('button', { class: 'secondary', type: 'button' });
  function showMore(): void {
    const next = newestFirst.slice(shownCount, shownCount + HISTORY_PAGE);
    list.append(...next.map((w) => item(w, today)));
    shownCount += next.length;
    more.hidden = shownCount >= newestFirst.length;
    more.textContent = `Show more (${newestFirst.length - shownCount} left)`;
  }
  more.addEventListener('click', showMore);
  showMore();

  return {
    title: 'Weight tracker',
    back: { name: 'home' },
    body: h(
      'div',
      { class: 'stack' },
      form,
      progress,
      newestFirst.length > 0 && h('section', { class: 'card', 'aria-label': 'Weigh-ins' }, h('h2', null, 'Weigh-ins'), list, more),
    ),
  };
}

const stat = (label: string, value: string) => h('div', null, h('dt', null, label), h('dd', null, value));

function item(w: BodyWeight, today: string): HTMLElement {
  return h(
    'li',
    { class: 'row-between' },
    h(
      'span',
      null,
      h('span', { class: 'history-date' }, formatDate(w.date, today)),
      ' ',
      h('span', { class: 'history-sets' }, `${fmtNum(w.lb)} ${U}`),
    ),
    h(
      'button',
      {
        class: 'link danger',
        type: 'button',
        'aria-label': `Delete the weigh-in from ${formatDate(w.date, today)}`,
        onClick: async () => {
          if (!confirm(`Delete the weigh-in from ${formatDate(w.date, today)}?`)) return;
          try {
            await deleteWeight(w.date);
            toast('Weigh-in deleted');
            rerender(true);
          } catch (err) {
            toast(`Couldn’t delete: ${errorMessage(err)}`);
          }
        },
      },
      'Delete',
    ),
  );
}
