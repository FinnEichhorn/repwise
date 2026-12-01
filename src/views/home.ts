import { APP_NAME } from '../brand';
import { getSettings, saveSettings } from '../db';
import { errorMessage, h, toast } from '../dom';
import { relativeDay } from '../format';
import { href, rerender } from '../router';
import { exercisesInDay, lastTrained } from '../split';
import { allExercisesList } from './all';
import { backupBanner, loadAll, type AppData } from './parts';
import { daysEditor } from './split';
import type { View } from './view';

// The opening screen. With a split: "What are you training today?".
// Without one: first-time setup, or (if skipped) every exercise.

/** True while first-time setup is on screen, so adding the first day doesn't jump away from it. */
let settingUp = false;

async function setSkip(skip: boolean): Promise<void> {
  try {
    await saveSettings({ ...(await getSettings()), skipSplitSetup: skip });
    settingUp = !skip;
    await rerender(false);
  } catch (error) {
    toast(errorMessage(error));
  }
}

function setupView(data: AppData): View {
  settingUp = true;
  const { days, exercises } = data;
  return {
    title: APP_NAME,
    body: h(
      'div',
      { class: 'stack' },
      h(
        'section',
        { class: 'card stack' },
        h('h2', null, 'Set up your split'),
        h('p', { class: 'muted' }, 'Add the days you train, in the order you do them. Name them anything you like.'),
        daysEditor(days, exercises),
      ),
      days.length
        ? h(
            'button',
            {
              class: 'primary',
              type: 'button',
              onClick: () => {
                settingUp = false;
                void rerender(false);
              },
            },
            'Done',
          )
        : null,
      days.length ? null : h('button', { class: 'link', type: 'button', onClick: () => setSkip(true) }, 'Skip: just list all my exercises'),
    ),
  };
}

function pickerView(data: AppData): View {
  const { days, exercises, sessions, settings } = data;
  const cards = days.map((day) => {
    const count = exercisesInDay(day, exercises).length;
    const last = lastTrained(day.id, sessions);
    const meta = [
      count ? `${count} exercise${count === 1 ? '' : 's'}` : 'No exercises yet',
      last ? `last trained ${relativeDay(last).toLowerCase()}` : 'not trained yet',
    ].join(' · ');
    return h(
      'li',
      null,
      h(
        'a',
        { class: 'card day-card', href: href({ name: 'day', dayId: day.id }) },
        h('span', { class: 'day-name' }, day.name),
        h('span', { class: 'exercise-meta' }, meta),
      ),
    );
  });

  return {
    title: APP_NAME,
    body: h(
      'div',
      { class: 'stack' },
      backupBanner(settings, sessions.length),
      h('h2', { class: 'prompt' }, 'What are you training today?'),
      h('ul', { class: 'day-list' }, ...cards),
      h(
        'div',
        { class: 'row-gap' },
        h('a', { class: 'button secondary', href: href({ name: 'all' }) }, 'All exercises'),
        h('a', { class: 'button secondary', href: href({ name: 'split' }) }, 'Edit split'),
      ),
    ),
  };
}

function noSplitView(data: AppData): View {
  return {
    title: APP_NAME,
    body: h(
      'div',
      { class: 'stack' },
      backupBanner(data.settings, data.sessions.length),
      allExercisesList(data),
      h('button', { class: 'link', type: 'button', onClick: () => setSkip(false) }, 'Organise exercises into a split'),
    ),
  };
}

export async function homeView(): Promise<View> {
  const data = await loadAll();
  if (settingUp || (!data.days.length && !data.settings.skipSplitSetup)) return setupView(data);
  if (!data.days.length) return noSplitView(data);
  return pickerView(data);
}
