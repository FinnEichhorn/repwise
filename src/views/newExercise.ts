import { DuplicateExerciseError, addExercise, addExercisesToDay, listDays } from '../db';
import { errorMessage, h, toast } from '../dom';
import { MAX_NAME_LENGTH } from '../names';
import { go } from '../router';
import { dayChips } from './parts';
import type { View } from './view';

/** `dayId`: the day the user came from, ticked already and where "Back" returns. */
export async function newExerciseView(dayId?: string): Promise<View> {
  const days = await listDays();
  const fromDay = days.find((d) => d.id === dayId);
  let selected = fromDay ? [fromDay.id] : [];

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
  });

  const form = h(
    'form',
    {
      class: 'card stack',
      onSubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        try {
          const exercise = await addExercise(input.value, selected);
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
