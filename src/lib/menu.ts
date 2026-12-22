// The menu and the settings panel. Each page says where the site root is (root) and which menu
// entry it is (current); the menu is drawn in the browser, from the language of the settings.

import { page, t } from './format.ts';
import { isOwner } from './session.ts';
import { LANGUAGE_NAMES, readSettings, saveSetting, SETTINGS, SWATCHES, type Settings } from './settings.ts';

const ICONS: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  basket: '<path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  brand: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
};
const icon = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// A new dashboard is an entry here, its folder and its card on the summary.
const MENU = [
  { group: 'menu.general', entries: [{ id: 'summary', title: 'menu.summary', path: '', icon: 'home' }] },
  { group: 'menu.shopping', entries: [{ id: 'groceries', title: 'menu.groceries', path: 'groceries/', icon: 'basket' }] },
];

// Only for the owner: it is added once home says so. On the page itself the server has already.
const PRIVATE = { group: 'menu.private', entries: [{ id: 'messages', title: 'menu.messages', path: 'messages/', icon: 'mail' }] };

export function renderMenu(root: string, current: string) {
  const menu = document.getElementById('menu');
  if (!menu) {
    return;
  }

  // Embedded there is no menu: the other pages get a link back to the summary.
  if (page.embed) {
    if (current !== 'summary') {
      document.querySelector('.page')!.insertAdjacentHTML('afterbegin', `<a class="back" href="${root || './'}">${icon('back')}${t('summary.back')}</a>`);
    }
    return;
  }

  menu.className = 'menu';
  // The name of the site is the switcher shared with the other sites under moilolon.com.
  // Its script comes from there; until it loads, or if it does not, the link shows.
  const nav = document.createElement('script');
  nav.defer = true;
  nav.src = 'https://moilolon.com/nav.js';
  document.head.appendChild(nav);

  const section = (g: typeof PRIVATE) => `<div class="group">${t(g.group)}</div>` + g.entries.map((e) => `<a class="item${e.id === current ? ' current' : ''}" href="${root}${e.path || './'}">${icon(e.icon)}${t(e.title)}</a>`).join('');

  menu.innerHTML = `<div class="brand">${icon('brand')}<moilolon-nav current="dashboard"><a href="${root || './'}">Dashboards</a></moilolon-nav></div>`
    + MENU.map(section).join('')
    + `<div class="bottom">
        <button class="item" id="settings-button" aria-expanded="false">${icon('settings')}${t('menu.settings')}</button>
        <moilolon-account></moilolon-account>
        <div class="settings" id="settings" hidden></div>
      </div>`;

  const owner = current === 'messages' ? Promise.resolve(true) : isOwner(document.cookie);
  owner.then((yes) => {
    if (yes) {
      menu.querySelector('.bottom')!.insertAdjacentHTML('beforebegin', section(PRIVATE));
    }
  });

  const panel = document.getElementById('settings')!;
  const button = document.getElementById('settings-button')!;
  const renderSettings = () => {
    const settings = readSettings().settings;
    panel.innerHTML = Object.entries(SETTINGS).map(([key, options]) => `<div class="label">${t(`settings.${key}`)}</div><div class="button-group">${options.map((value) => {
      const swatch = key === 'theme' ? `<span class="swatch">${SWATCHES[value].map((c) => `<i style="background:${c}"></i>`).join('')}</span>` : '';
      const text = key === 'lang' ? LANGUAGE_NAMES[value as keyof typeof LANGUAGE_NAMES] : t(`settings.${value}`);
      return `<button data-key="${key}" data-value="${value}" class="${settings[key as keyof Settings] === value ? 'current' : ''}">${swatch}${text}</button>`;
    }).join('')}</div>`).join('');
  };
  button.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) {
      renderSettings();
    }
  });
  panel.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLElement>('button[data-key]');
    if (!b) {
      return;
    }
    saveSetting(b.dataset.key as keyof Settings, b.dataset.value!);
    renderSettings();
  });
  document.addEventListener('click', (event) => {
    // The path was set at the click, before the panel drew its buttons again
    const path = event.composedPath();
    if (path.includes(panel) || path.includes(button)) {
      return;
    }
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  });
}
