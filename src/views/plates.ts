import { h } from '../dom';
import { fmtNum } from '../format';
import { BARS, DEFAULT_BAR, MAX_PLATES_PER_SIDE, PLATES, totalFor } from '../plates';
import { loadBar, saveBar } from '../storage';
import type { Unit } from '../types';

export interface PlatePanel {
  el: HTMLElement;
  /** Sets which set number "Put in set" fills (the first one not ticked yet). */
  update(target: number): void;
}

/**
 * "Plates per side", folded away until opened: tap the plates on one side to
 * see the total. `use` puts that total into the target set.
 */
export function platePanel(exerciseId: string, unit: Unit, use: (weight: number) => void): PlatePanel {
  let bar = loadBar(exerciseId, unit, BARS[unit]) ?? DEFAULT_BAR[unit];
  let target = 1;
  /** Plates tapped onto one side, heaviest first. */
  let loaded: number[] = [];

  const barLabel = (b: number) => (b ? `${fmtNum(b)} ${unit} bar` : 'No bar');
  const bars = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Bar' },
    ...BARS[unit].map((b) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(b === bar),
          'data-bar': b,
          onClick: () => {
            bar = b;
            saveBar(exerciseId, unit, b);
            for (const btn of bars.querySelectorAll('button')) btn.setAttribute('aria-checked', String(Number(btn.dataset.bar) === b));
            draw();
          },
        },
        barLabel(b),
      ),
    ),
  );

  // ---- Tap plates, get the total ----
  const plateButtons = PLATES[unit].map((plate) =>
    h(
      'button',
      {
        class: 'plate',
        type: 'button',
        'aria-label': `Add a ${fmtNum(plate)} ${unit} plate to each side`,
        onClick: () => {
          if (loaded.length >= MAX_PLATES_PER_SIDE) return;
          loaded = [...loaded, plate].sort((a, b) => b - a);
          draw();
        },
      },
      fmtNum(plate),
    ),
  );
  const loadedRow = h('div', { class: 'plate-loaded' });
  const total = h('p', { class: 'plate-total', 'aria-live': 'polite' });
  const clearButton = h(
    'button',
    {
      class: 'link',
      type: 'button',
      onClick: () => {
        loaded = [];
        draw();
      },
    },
    'Clear',
  );
  const useButton = h('button', { class: 'secondary', type: 'button', onClick: () => use(totalFor(loaded, bar)) });

  function draw(): void {
    loadedRow.replaceChildren(
      ...(loaded.length
        ? loaded.map((plate, i) =>
            h(
              'button',
              {
                class: 'plate is-on',
                type: 'button',
                'aria-label': `Take a ${fmtNum(plate)} ${unit} plate off`,
                onClick: () => {
                  loaded = loaded.filter((_, j) => j !== i);
                  draw();
                },
              },
              fmtNum(plate),
            ),
          )
        : [h('span', { class: 'muted small' }, 'Tap the plates on one side of the bar.')]),
    );
    const sum = totalFor(loaded, bar);
    total.textContent = loaded.length ? `Total ${fmtNum(sum)} ${unit}${bar ? ` with the ${fmtNum(bar)} ${unit} bar` : ''}` : '';
    clearButton.hidden = !loaded.length;
    useButton.hidden = !loaded.length;
    useButton.textContent = `Put ${fmtNum(sum)} ${unit} in set ${target}`;
    for (const b of plateButtons) b.disabled = loaded.length >= MAX_PLATES_PER_SIDE;
  }

  function update(nextTarget: number): void {
    target = nextTarget;
    draw();
  }

  const el = h(
    'details',
    { class: 'plates' },
    h('summary', null, 'Plates per side'),
    h(
      'div',
      { class: 'stack' },
      bars,
      h(
        'div',
        { class: 'plate-builder' },
        h('div', { class: 'plate-row', role: 'group', 'aria-label': 'Add plates' }, ...plateButtons),
        loadedRow,
        total,
        h('div', { class: 'row-between' }, clearButton, useButton),
      ),
    ),
  );
  return { el, update };
}
