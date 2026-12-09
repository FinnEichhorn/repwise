import { APP_NAME } from '../brand';
import { getSettings, saveSettings } from '../db';
import { errorMessage, h, svg, toast } from '../dom';
import { NEWS, unseenNews, type NewsItem } from '../news';
import { go, href } from '../router';
import { sketchIcon } from '../sketches';
import { WELCOME_SLIDES, type WelcomePicture, type WelcomeSlide } from '../welcome';
import { markNewsSeen } from './parts';
import type { View } from './view';

// Cards that say what Repwise is for. Swipe between them or tap Next.
// Shown once on a first open (from the home screen), and again from Help.
// The same cards show what's new, opened from a home-screen banner.

/** Small drawings of the app itself, in its paper, ink and red. */
function picture(kind: WelcomePicture): HTMLElement {
  switch (kind) {
    case 'overload':
      return h(
        'div',
        { class: 'wl-mock' },
        h('div', { class: 'wl-head' }, h('strong', null, 'Bench press'), sketchIcon('lyingPress', 30)),
        h(
          'div',
          { class: 'wl-compare' },
          h('div', null, h('p', { class: 'wl-label' }, 'Last time'), h('p', { class: 'wl-big muted' }, '135 × 8')),
          h('span', { class: 'wl-arrow', 'aria-hidden': 'true' }, '→'),
          h('div', null, h('p', { class: 'wl-label' }, 'Today'), h('p', { class: 'wl-big' }, '140 × 8')),
        ),
        h('p', { class: 'wl-red' }, '▲ +5 lb, a new best'),
      );
    case 'split':
      return h(
        'div',
        { class: 'wl-mock' },
        ...([
          ['Push', 'Bench press, Shoulder press +3 more'],
          ['Pull', 'Lat pulldown, Barbell row +2 more'],
          ['Legs', 'Squat, Romanian deadlift +3 more'],
        ] as const).map(([day, list], i) =>
          h(
            'div',
            { class: 'wl-day' },
            h('span', { class: 'wl-day-n' }, String(i + 1)),
            h('span', null, h('strong', null, day), h('span', { class: 'wl-small' }, list)),
          ),
        ),
      );
    case 'logging': {
      const set = (n: number, values: string, delta: string, up: boolean, done = true) =>
        h(
          'div',
          { class: 'wl-set' },
          h('span', { class: 'wl-n' }, String(n)),
          h('span', null, values),
          h('span', { class: `wl-delta${up ? ' up' : ''}` }, delta),
          h('span', { class: `wl-tick${done ? ' done' : ''}` }, svg(
              'svg',
              { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
              svg('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }),
            )),
        );
      return h(
        'div',
        { class: 'wl-mock' },
        set(1, '140 lb × 8', '▲ +5 lb', true),
        set(2, '140 lb × 8', '▲ +1 rep', true),
        set(3, '140 lb × 7', 'Same as last time', false, false),
      );
    }
    case 'progress':
      return h(
        'div',
        { class: 'wl-mock' },
        h('div', { class: 'wl-head' }, h('strong', null, 'Estimated 1RM'), h('span', { class: 'wl-pr' }, 'PR')),
        svg(
          'svg',
          { class: 'wl-chart', viewBox: '0 0 200 70', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
          svg('path', { class: 'wl-grid', d: 'M0 17.5H200M0 35H200M0 52.5H200' }),
          svg('polyline', { class: 'wl-line', points: '4,60 36,54 68,56 100,42 132,36 164,28 196,12' }),
          // A zero-length round-capped line: stays a round dot while the chart stretches.
          svg('path', { class: 'wl-dot', d: 'M196 12h0' }),
        ),
      );
    case 'timeoff':
      return h(
        'div',
        { class: 'wl-mock' },
        h('div', { class: 'wl-head' }, h('strong', null, 'On a break since 20 Dec'), h('span', { class: 'wl-red' }, 'I’m back')),
        h(
          'div',
          { class: 'wl-compare' },
          h('div', null, h('p', { class: 'wl-label' }, 'Workouts a week'), h('p', { class: 'wl-big' }, '3.2')),
          h('div', null, h('p', { class: 'wl-label' }, 'Weeks in a row'), h('p', { class: 'wl-big' }, '9')),
        ),
        h('p', { class: 'wl-small' }, '12 days on a break not counted'),
      );
    case 'moving':
      return h(
        'div',
        { class: 'wl-mock' },
        h('div', { class: 'wl-head' }, h('span', null, '← Bench press'), h('span', { class: 'wl-small' }, '2 of 5'), h('span', null, 'Fly →')),
        h('p', { class: 'wl-label' }, 'Not saved yet'),
        h('p', { class: 'wl-red' }, 'Shoulder press →'),
      );
  }
}

/**
 * The cards with dots and Next / Skip; `finish` runs on the last button and on Skip.
 * `extra` adds something under a card's text, like a link to Help.
 */
function welcomeCards<S extends WelcomeSlide>(
  slides: readonly S[],
  finishLabel: string,
  finish: () => void,
  hint?: string,
  extra?: (slide: S) => Node | null,
): HTMLElement {
  const last = slides.length - 1;
  const slide = (s: S, i: number): HTMLElement =>
    h(
      'section',
      { class: 'welcome-slide', 'aria-roledescription': 'slide', 'aria-label': `${i + 1} of ${slides.length}` },
      picture(s.picture),
      h('h2', null, s.title),
      h('p', { class: 'muted' }, s.text),
      extra?.(s) ?? null,
    );
  const track = h('div', { class: 'welcome-track' }, ...slides.map(slide));
  const dots = slides.map((_, i) =>
    h('button', { type: 'button', class: 'welcome-dot', 'aria-label': `Card ${i + 1}`, onClick: () => show(i) }),
  );
  const next = h('button', { class: 'primary', type: 'button' }, 'Next');
  const skip = h('button', { class: 'link', type: 'button', onClick: finish }, 'Skip');
  let index = 0;

  function update(i: number): void {
    index = i;
    dots.forEach((d, n) => d.setAttribute('aria-current', String(n === i)));
    next.textContent = i === last ? finishLabel : 'Next';
    skip.hidden = i === last;
  }

  function show(i: number): void {
    track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
    update(i);
  }

  // Swiping moves the cards by itself; follow it so the dots and button keep up.
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== index) update(Math.min(last, Math.max(0, i)));
  });
  next.addEventListener('click', () => (index === last ? finish() : show(index + 1)));
  update(0);

  return h(
    'div',
    { class: 'welcome stack' },
    track,
    slides.length > 1 ? h('div', { class: 'welcome-dots' }, ...dots) : null,
    next,
    skip,
    hint ? h('p', { class: 'muted small center' }, hint) : null,
  );
}

async function markSeen(): Promise<void> {
  await saveSettings({ ...(await getSettings()), seenWelcome: true });
}

/** On a first open, in place of the home screen; Get started leads on to split setup. */
export function firstWelcome(): View {
  return {
    title: APP_NAME,
    body: welcomeCards(
      WELCOME_SLIDES,
      'Get started',
      () => {
        markSeen()
          .then(() => go({ name: 'home' }))
          .catch((error: unknown) => toast(errorMessage(error)));
      },
      'Every feature is explained in Help, on the home screen.',
    ),
  };
}

/** The same cards, opened again from Help. */
export async function welcomeView(): Promise<View> {
  return {
    title: `Welcome to ${APP_NAME}`,
    back: { name: 'help' },
    body: welcomeCards(WELCOME_SLIDES, 'Done', () => go({ name: 'help' })),
  };
}

/** What's new: the cards not seen yet, oldest first, or all of them newest first (from Help); each links to its Help topic. */
export async function newsView(): Promise<View> {
  const settings = await getSettings();
  const unseen = unseenNews(new Set(settings.seenNews));
  const items: NewsItem[] = unseen.length ? unseen : [...NEWS].reverse();
  const seen = (): void => void markNewsSeen(items.map((n) => n.id));
  return {
    title: 'What’s new',
    back: { name: 'home' },
    body: welcomeCards(
      items,
      'Got it',
      () => {
        markNewsSeen(items.map((n) => n.id)).then(() => go({ name: 'home' }));
      },
      undefined,
      (n) => h('a', { class: 'text-link', href: href({ name: 'help', topic: n.helpTopic }), onClick: seen }, 'See more in Help'),
    ),
  };
}
