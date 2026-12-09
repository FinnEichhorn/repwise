import '@fontsource/noto-serif/latin-400.css';
import '@fontsource/noto-serif/latin-600.css';
import '@fontsource/noto-serif/latin-700.css';
import './style.css';
import { APP_NAME } from './brand';
import { errorMessage, h } from './dom';
import { backIcon, settingsIcon } from './icons';
import { href, parseRoute, setRenderer, type Route } from './router';
import { allView } from './views/allView';
import { dayView } from './views/day';
import { exerciseView } from './views/exercise';
import { historyView } from './views/history';
import { summaryView } from './views/summary';
import { volumeView } from './views/volume';
import { weightView } from './views/weight';
import { homeView } from './views/home';
import { newExerciseView } from './views/newExercise';
import { settingsView } from './views/settings';
import { helpView } from './views/help';
import { privacyView } from './views/privacy';
import { newsView, welcomeView } from './views/welcome';
import { splitDayView, splitView } from './views/split';
import { getSettings } from './db';
import { applyTheme } from './theme';
import { isNative } from './native';
import { resumeRest } from './views/restTimer';
import type { View } from './views/view';

const app = document.getElementById('app')!;

function load(route: Route): Promise<View> {
  switch (route.name) {
    case 'home':
      return homeView();
    case 'all':
      return allView();
    case 'history':
      return historyView();
    case 'summary':
      return summaryView(route.from && route.to ? { from: route.from, to: route.to } : undefined);
    case 'volume':
      return volumeView();
    case 'weight':
      return weightView();
    case 'help':
      return helpView(route.topic);
    case 'privacy':
      return privacyView();
    case 'welcome':
      return welcomeView();
    case 'news':
      return newsView();
    case 'day':
      return dayView(route.dayId);
    case 'exercise':
      return exerciseView(route.id, route.dayId, route.swapFor);
    case 'new':
      return newExerciseView(route.dayId);
    case 'split':
      return splitView();
    case 'splitDay':
      return splitDayView(route.dayId);
    case 'settings':
      return settingsView();
  }
}

function shell(view: View, route: Route): HTMLElement[] {
  // The opening screen shows the brand: a red seal and the name.
  const isHome = route.name === 'home';
  const title = isHome
    ? h('h1', { tabindex: -1, class: 'brand' }, h('span', { class: 'seal', 'aria-hidden': 'true' }, 'R'), view.title)
    : h('h1', { tabindex: -1 }, view.title);
  const header = h(
    'header',
    { class: `appbar${isHome ? ' home' : ''}` },
    view.back ? h('a', { class: 'icon-button', href: href(view.back), 'aria-label': 'Back' }, backIcon()) : null,
    title,
    isHome ? h('a', { class: 'icon-button', href: href({ name: 'settings' }), 'aria-label': 'Settings' }, settingsIcon()) : null,
    view.action
      ? h('a', { class: 'button primary appbar-action', href: href(view.action.route), 'aria-label': view.action.name }, view.action.label)
      : null,
    // Every other screen gets the seal, top right: one tap back home. Unsaved sets are kept.
    isHome
      ? null
      : h(
          'a',
          { class: 'icon-button home-link', href: href({ name: 'home' }), 'aria-label': `${APP_NAME} home` },
          h('span', { class: 'seal', 'aria-hidden': 'true' }, 'R'),
        ),
  );
  return [header, h('main', { id: 'main' }, view.body)];
}

let renderCount = 0;

async function render(keepScroll: boolean): Promise<void> {
  const ticket = ++renderCount;
  const route = parseRoute(location.hash);
  const scrollY = window.scrollY;
  let view: View;
  try {
    view = await load(route);
  } catch (error) {
    console.error(error);
    view = {
      title: 'Something went wrong',
      back: { name: 'home' },
      body: h(
        'div',
        { class: 'empty' },
        h('p', null, errorMessage(error)),
        h('button', { class: 'secondary', type: 'button', onClick: () => location.reload() }, 'Reload'),
      ),
    };
  }
  if (ticket !== renderCount) return; // a newer navigation already won
  app.replaceChildren(...shell(view, route));
  document.title = route.name === 'home' ? APP_NAME : `${view.title} · ${APP_NAME}`;
  if (keepScroll) {
    window.scrollTo(0, scrollY);
  } else {
    window.scrollTo(0, 0);
    const target = app.querySelector<HTMLElement>('[data-autofocus]') ?? app.querySelector<HTMLElement>('h1');
    target?.focus({ preventScroll: true });
  }
  view.onShow?.();
}

setRenderer(render);
window.addEventListener('hashchange', () => void render(false));
void render(false);

// ---- Offline support and updates ----

function isTyping(): boolean {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
}

/** Reloads into the new version now, or at the next screen change if the user is typing. */
function reloadWhenIdle(): void {
  console.info(`${APP_NAME}: reloading into the new version${isTyping() ? ' at the next screen change' : ''}`);
  if (!isTyping()) {
    location.reload();
    return;
  }
  window.addEventListener('hashchange', () => location.reload(), { once: true });
}

async function setUpServiceWorker(): Promise<void> {
  const hadController = !!navigator.serviceWorker.controller;
  const registration = await navigator.serviceWorker.register('./sw.js');

  // First install: the worker claims the page and nothing needs reloading.
  // Later installs: switch once the new version is ready.
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    reloadWhenIdle();
  });

  const activate = (worker: ServiceWorker | null | undefined) => {
    if (!worker || !navigator.serviceWorker.controller) return;
    console.info(`${APP_NAME}: new version ready, switching over`);
    worker.postMessage('SKIP_WAITING');
  };
  // The new version may be waiting, still installing, or found later.
  const watch = (worker: ServiceWorker | null) => {
    if (!worker) return;
    if (worker.state === 'installed') activate(worker);
    else worker.addEventListener('statechange', () => worker.state === 'installed' && activate(worker));
  };
  watch(registration.waiting);
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));
}

// The iOS app carries its files inside it and updates through the App Store, so it has no service worker.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  window.addEventListener('load', () => {
    setUpServiceWorker().catch((error: unknown) => console.warn('Offline mode unavailable:', error));
  });
}

resumeRest();

// index.html applied the remembered theme before the first paint; this
// catches up if that copy is missing or stale (cleared storage, a restore).
getSettings()
  .then((settings) => applyTheme(settings.theme ?? 'auto'))
  .catch(() => {
    // The theme is cosmetic: on failure the page keeps what index.html chose.
  });
