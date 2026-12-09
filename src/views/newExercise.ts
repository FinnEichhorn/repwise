import { bankGroupOf, kindForName, type MuscleGroup } from '../catalog';
import { DuplicateExerciseError, addExercise, addExercisesToDay, listDays } from '../db';
import { errorMessage, h, toast } from '../dom';
import { MAX_NAME_LENGTH } from '../names';
import { go } from '../router';
import type { ExerciseKind } from '../types';
import { dayChips, groupChips } from './parts';
import type { View } from './view';

/** `dayId`: the day the user came from, ticked already and where "Back" returns. */
export async function newExerciseView(dayId?: string): Promise<View> {
  const days = await listDays();
  const fromDay = days.find((d) => d.id === dayId);
  let selected = fromDay ? [fromDay.id] : [];
  let kind: ExerciseKind = 'strength';
  /** Until the user picks, a cardio name from the bank ("Rowing machine") picks cardio for them. */
  let kindChosen = false;
  /** Likewise, a bank name fills in its muscle group until the user picks one. */
  let group: MuscleGroup | undefined;
  let groupChosen = false;
  const groupPicker = groupChips('Muscle group', group, (g) => {
    groupChosen = true;
    group = g;
  });
  const groupField = h(
    'div',
    { class: 'stack' },
    h('p', { class: 'field-label' }, 'Which muscle group does it train?'),
    groupPicker,
    h('p', { class: 'muted small' }, 'Counts it in Volume. Skip it if you’re not sure; you can set it later.'),
  );

  const kindButtons = h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'exercise-kind-label' },
    ...(['strength', 'cardio'] as const).map((k) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(k === kind),
          'data-kind': k,
          onClick: () => {
            kindChosen = true;
            setKind(k);
          },
        },
        k === 'strength' ? 'Strength' : 'Cardio',
      ),
    ),
  );
  const kindHint = h('p', { class: 'muted small' });
  function setKind(k: ExerciseKind): void {
    kind = k;
    for (const b of kindButtons.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.kind === k));
    kindHint.textContent =
      k === 'cardio' ? 'Log time with speed or distance instead of weight × reps.' : 'Log weight × reps for each set.';
    groupField.hidden = k === 'cardio';
  }
  setKind(kind);

  const error = h('p', { class: 'error', role: 'alert', id: 'exercise-name-error' });
  const input = h('input', {
    id: 'exercise-name',
    type: 'text',
    required: true,
    maxlength: MAX_NAME_LENGTH,
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    placeholder: 'e.g. Dumbbell shoulder press',
    'aria-describedby': 'exercise-name-error',
    'data-autofocus': true,
    onInput: () => {
      if (!kindChosen) setKind(kindForName(input.value));
      if (!groupChosen) {
        const bank = bankGroupOf(input.value);
        group = bank === 'Cardio' ? undefined : bank;
        groupPicker.set(group);
      }
    },
  });

  const form = h(
    'form',
    {
      class: 'card stack',
      onSubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        try {
          const exercise = await addExercise(input.value, selected, kind, group);
          go({ name: 'exercise', id: exercise.id, dayId: fromDay?.id });
        } catch (err) {
          if (err instanceof DuplicateExerciseError) {
            // Already exists: put it in the chosen days rather than refusing.
            const existing = err.existing;
            await Promise.all(selected.map((id) => addExercisesToDay(id, [existing.id]))).catch(() => undefined);
            toast(`You already have “${existing.name}”. Opened it for you.`);
            go({ name: 'exercise', id: existing.id, dayId: fromDay?.id });
            return;
          }
          error.textContent = errorMessage(err);
          input.setAttribute('aria-invalid', 'true');
          input.focus();
        }
      },
    },
    h('label', { for: 'exercise-name' }, 'Exercise name'),
    input,
    error,
    groupField,
    h('p', { class: 'field-label', id: 'exercise-kind-label' }, 'Type'),
    kindButtons,
    kindHint,
    days.length
      ? [
          h('p', { class: 'field-label' }, 'Days it’s part of', h('span', { class: 'muted small' }, ' (tap any number)')),
          dayChips(days, new Set(selected), (ids) => (selected = ids)),
        ]
      : null,
    h('button', { class: 'primary', type: 'submit' }, 'Add and log first session'),
  );

  return { title: 'New exercise', back: fromDay ? { name: 'day', dayId: fromDay.id } : { name: 'all' }, body: form };
}
