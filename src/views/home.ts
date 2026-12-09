import { APP_NAME } from '../brand';
import { getSettings, saveSettings } from '../db';
import { arrowIcon } from '../icons';
import { errorMessage, h, toast } from '../dom';
import { lastTrainedLabel } from '../format';
import { href, rerender } from '../router';
import { exercisesInDay, lastTrained } from '../split';
import { allExercisesList } from './all';
import { backupBanner, breakBanner, loadAll, newsBanner, summaryBanner, type AppData } from './parts';
import { daysEditor, savePendingDay } from './split';
import { shouldWelcome } from '../welcome';
import { firstWelcome } from './welcome';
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
              onClick: async () => {
                // A name typed but not yet added is saved, not thrown away.
                if (!(await savePendingDay())) return;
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

/** "Tuesday · 1 December" */
function longDate(now = new Date()): string {
  const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' });
  const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `${weekday} · ${day}`;
}

function pickerView(data: AppData): View {
  const { days, exercises, sessions, settings } = data;
  const cards = days.map((day, i) => {
    const count = exercisesInDay(day, exercises).length;
    const note = lastTrainedLabel(lastTrained(day, sessions, days));
    const meta = count ? `${count} exercise${count === 1 ? '' : 's'}` : 'No exercises yet';
    return h(
      'li',
      null,
      h(
        'a',
        { class: 'day-row', href: href({ name: 'day', dayId: day.id }) },
        h('span', { class: 'day-num', 'aria-hidden': 'true' }, String(i + 1)),
        h(
          'span',
          { class: 'day-text' },
          h('span', { class: 'day-name' }, day.name),
          h('span', { class: 'day-last' }, note),
          h('span', { class: 'exercise-meta' }, meta),
        ),
        arrowIcon(),
      ),
    );
  });

  return {
    title: APP_NAME,
    body: h(
      'div',
      { class: 'stack' },
      breakBanner(settings),
      newsBanner(settings, sessions),
      summaryBanner(settings, sessions),
      backupBanner(settings, sessions.length),
      h(
        'div',
        { class: 'today' },
        h('span', { class: 'vertical-label', 'aria-hidden': 'true' }, 'Today'),
        h('div', null, h('p', { class: 'eyebrow' }, longDate()), h('h2', { class: 'prompt' }, 'What are you training today?')),
      ),
      h('ol', { class: 'day-list' }, ...cards),
      h(
        'div',
        { class: 'home-footer' },
        h(
          'div',
          { class: 'text-link-rows' },
          h(
            'span',
            { class: 'text-links' },
            h('a', { class: 'text-link', href: href({ name: 'history' }) }, 'History'),
            h('a', { class: 'text-link', href: href({ name: 'volume' }) }, 'Volume'),
            h('a', { class: 'text-link', href: href({ name: 'weight' }) }, 'Weight tracker'),
          ),
          h(
            'span',
            { class: 'text-links' },
            h('a', { class: 'text-link', href: href({ name: 'split' }) }, 'Edit split'),
            h('a', { class: 'text-link', href: href({ name: 'all' }) }, 'All exercises'),
            h('a', { class: 'text-link', href: href({ name: 'help' }) }, 'Help'),
          ),
        ),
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
      breakBanner(data.settings),
      newsBanner(data.settings, data.sessions),
      summaryBanner(data.settings, data.sessions),
      backupBanner(data.settings, data.sessions.length),
      allExercisesList(data),
      h(
        'div',
        { class: 'text-link-rows' },
        h(
          'span',
          { class: 'text-links' },
          data.sessions.length ? h('a', { class: 'text-link', href: href({ name: 'history' }) }, 'History') : null,
          data.sessions.length ? h('a', { class: 'text-link', href: href({ name: 'volume' }) }, 'Volume') : null,
          h('a', { class: 'text-link', href: href({ name: 'weight' }) }, 'Weight tracker'),
        ),
        h('span', { class: 'text-links' }, h('a', { class: 'text-link', href: href({ name: 'help' }) }, 'Help')),
      ),
      h('button', { class: 'link', type: 'button', onClick: () => setSkip(false) }, 'Organise exercises into a split'),
    ),
  };
}

export async function homeView(): Promise<View> {
  const data = await loadAll();
  if (shouldWelcome(data)) return firstWelcome();
  if (settingUp || (!data.days.length && !data.settings.skipSplitSetup)) return setupView(data);
  if (!data.days.length) return noSplitView(data);
  return pickerView(data);
}
