import { h } from '../dom';
import { HELP_INTRO, HELP_TOPICS, type HelpTopic } from '../help';
import { href } from '../router';
import type { View } from './view';

function topic({ id, title, intro, points }: HelpTopic, open: boolean): HTMLElement {
  return h(
    'details',
    { id: id ? `help-${id}` : undefined, open },
    h('summary', null, title),
    intro ? h('p', null, intro) : null,
    h('ul', null, ...points.map((p) => h('li', null, p))),
  );
}

/** How the app works, one folding section per topic; `openTopic` (a topic's id) starts open and in view. */
export async function helpView(openTopic?: string): Promise<View> {
  return {
    title: 'Help',
    back: { name: 'home' },
    onShow: () => (openTopic ? document.getElementById(`help-${openTopic}`)?.scrollIntoView({ block: 'start' }) : undefined),
    body: h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted' }, HELP_INTRO),
      h('div', { class: 'help-list' }, ...HELP_TOPICS.map((t) => topic(t, !!openTopic && t.id === openTopic))),
      h('a', { class: 'text-link center', href: href({ name: 'welcome' }) }, 'Show the introduction again'),
      h('a', { class: 'text-link center', href: href({ name: 'news' }) }, 'What’s new'),
      h('a', { class: 'text-link center', href: href({ name: 'privacy' }) }, 'Privacy'),
    ),
  };
}
