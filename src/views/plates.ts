import { clearOnFocus, h } from '../dom';
import { fmtNum, parseNumber } from '../format';
import { BARS, DEFAULT_BAR, MAX_PLATES_PER_SIDE, PLATES, totalFor } from '../plates';
import { loadBar, saveBar, type BarChoice } from '../storage';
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
  let choice: BarChoice = loadBar(exerciseId, unit, BARS[unit]) ?? { bar: DEFAULT_BAR[unit], isCustom: false, custom: null };
  let bar = choice.bar;
  let target = 1;
  /** Plates tapped onto one side, heaviest first. */
  let loaded: number[] = [];

  function choose(next: BarChoice): void {
    choice = next;
    bar = next.bar;
    saveBar(exerciseId, unit, next);
    for (const btn of bars.querySelectorAll('button')) {
      const isCustomButton = btn.dataset.bar === 'custom';
      btn.setAttribute('aria-checked', String(isCustomButton ? next.isCustom : !next.isCustom && Number(btn.dataset.bar) === next.bar));
    }
    customField.hidden = !next.isCustom;
    draw();
  }

  const barLabel = (b: number) => (b ? `${fmtNum(b)} ${unit} bar` : 'No bar');
  const segment = (key: string, label: string, checked: boolean, onClick: () => void) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(checked), 'data-bar': key, onClick }, label);
  const bars = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Bar' },
    ...BARS[unit].map((b) =>
      segment(String(b), barLabel(b), !choice.isCustom && b === bar, () => choose({ ...choice, bar: b, isCustom: false })),
    ),
    segment('custom', 'Custom', choice.isCustom, () => {
      choose({ ...choice, bar: choice.custom ?? 0, isCustom: true });
      customInput.focus();
    }),
  );

  // ---- Custom starting resistance, e.g. a leg press sled ----
  const customId = `plates-custom-${exerciseId}`;
  const customInput = h('input', {
    type: 'text',
    id: customId,
    inputmode: 'decimal',
    autocomplete: 'off',
    placeholder: unit,
    value: choice.custom !== null ? fmtNum(choice.custom) : '',
  });
  clearOnFocus(customInput);
  customInput.addEventListener('input', () => {
    const n = parseNumber(customInput.value);
    choose({ bar: n ?? 0, isCustom: true, custom: n });
  });
  const customField = h(
    'div',
    { class: 'plates-custom' },
    h('label', { for: customId }, `Starting resistance (${unit})`),
    customInput,
  );
  customField.hidden = !choice.isCustom;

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
    const base = !bar ? '' : choice.isCustom ? ` with ${fmtNum(bar)} ${unit} starting resistance` : ` with the ${fmtNum(bar)} ${unit} bar`;
    total.textContent = loaded.length ? `Total ${fmtNum(sum)} ${unit}${base}` : '';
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
      customField,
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
