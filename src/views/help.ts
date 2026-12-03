import { h } from '../dom';
import { HELP_INTRO, HELP_TOPICS, type HelpTopic } from '../help';
import { href } from '../router';
import type { View } from './view';

function topic({ title, intro, points }: HelpTopic): HTMLElement {
  return h(
    'details',
    null,
    h('summary', null, title),
    intro ? h('p', null, intro) : null,
    h('ul', null, ...points.map((p) => h('li', null, p))),
  );
}

/** How the app works, one folding section per topic. */
export async function helpView(): Promise<View> {
  return {
    title: 'Help',
    back: { name: 'home' },
    body: h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted' }, HELP_INTRO),
      h('div', { class: 'help-list' }, ...HELP_TOPICS.map(topic)),
      h('a', { class: 'text-link center', href: href({ name: 'welcome' }) }, 'Show the introduction again'),
      h('a', { class: 'text-link center', href: href({ name: 'privacy' }) }, 'Privacy'),
    ),
  };
}
