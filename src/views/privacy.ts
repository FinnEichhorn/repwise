import { h } from '../dom';
import { GITHUB_PRIVACY_URL, PRIVACY_CONTACT, PRIVACY_INTRO, PRIVACY_SECTIONS, PRIVACY_UPDATED } from '../privacy';
import type { View } from './view';

/** The privacy policy: every section open, so it reads as one page. */
export async function privacyView(): Promise<View> {
  const sections = PRIVACY_SECTIONS.map(({ title, paragraphs }) =>
    h('section', { class: 'card stack' }, h('h2', null, title), ...paragraphs.map((p) => h('p', null, p))),
  );
  return {
    title: 'Privacy',
    back: { name: 'settings' },
    body: h(
      'div',
      { class: 'stack' },
      h('p', { class: 'muted' }, PRIVACY_INTRO),
      ...sections,
      h(
        'section',
        { class: 'card stack' },
        h('h2', null, 'Contact'),
        h('p', null, 'Questions about privacy? Email:'),
        h('a', { class: 'text-link', href: `mailto:${PRIVACY_CONTACT}` }, PRIVACY_CONTACT),
      ),
      h('a', { class: 'text-link center', href: GITHUB_PRIVACY_URL, target: '_blank', rel: 'noopener' }, 'GitHub’s privacy statement'),
      h('p', { class: 'muted center' }, `Last updated ${PRIVACY_UPDATED}`),
    ),
  };
}
