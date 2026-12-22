// The menu and the settings panel. Each page says where the site root is (root) and which menu
// entry it is (current); the menu is drawn in the browser, from the language of the settings.

import { esc, page, t } from './format.ts';
import { hasSession, readSession, rememberedUser, rememberUser, type User } from './session.ts';
import { LANGUAGE_NAMES, readSettings, saveSetting, SETTINGS, SWATCHES, type Settings } from './settings.ts';

const ICONS: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  basket: '<path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  brand: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  out: '<path d="M10 4H5v16h5"/><path d="M15 8l4 4-4 4M19 12H9"/>',
};
const icon = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// The login lives in home. The paths are joined to the host, as in nav.js, so that the link check
// does not visit them: /logout only takes a POST.
const HOME = 'https://moilolon.com';
const LOGIN = `${HOME}/login`;
const LOGOUT = `${HOME}/logout`;

interface Entry {
  id: string;
  title: string;
  path: string;
  icon: string;
  // Shown only when home says the visitor is the owner
  private?: boolean;
}

// A new dashboard is an entry here, its folder and its card on the summary.
const MENU: { group: string; entries: Entry[] }[] = [
  { group: 'menu.general', entries: [{ id: 'summary', title: 'menu.summary', path: '', icon: 'home' }] },
  { group: 'menu.shopping', entries: [{ id: 'groceries', title: 'menu.groceries', path: 'groceries/', icon: 'basket' }] },
  { group: 'menu.portfolio', entries: [{ id: 'messages', title: 'menu.messages', path: 'messages/', icon: 'mail', private: true }] },
];

const isPrivate = (id: string) => MENU.some((g) => g.entries.some((e) => e.id === id && e.private));

/** The groups a visitor sees: a group shows when it has an entry they may see. */
export function visibleMenu(owner: boolean, menu = MENU) {
  return menu
    .map((g) => ({ group: g.group, entries: g.entries.filter((e) => owner || !e.private) }))
    .filter((g) => g.entries.length);
}

/** Where signing out goes: this page, or the summary when this one is private. */
export function logoutNext(current: string, root: string, address: string) {
  return isPrivate(current) ? new URL(root || './', address).href : address;
}

const loginUrl = () => `${LOGIN}?next=${encodeURIComponent(location.href)}`;

// The avatar is only ever the source of an image, and only from an https address
const avatar = (address: string | null) => address && URL.canParse(address) && new URL(address).protocol === 'https:'
  ? `<img src="${esc(address)}" alt="">`
  : icon('user');

// The width under which the stylesheet puts the bottom of the menu before the pages
const PHONE = '(max-width: 430px)';

// The keyboard follows the document, not the order of the stylesheet: on a phone the bottom of the
// menu moves before the pages there too
function followWidth(menu: HTMLElement) {
  const phone = window.matchMedia(PHONE);
  const arrange = () => {
    const bottom = document.getElementById('bottom')!;
    const focused = document.activeElement as HTMLElement | null;
    menu.insertBefore(bottom, phone.matches ? document.getElementById('entries') : null);
    // Moving an element takes the focus from it
    if (focused && bottom.contains(focused)) {
      focused.focus();
    }
  };
  phone.addEventListener('change', arrange);
  arrange();
}

// A button of the bottom of the menu and the panel it opens: a click outside closes it, and so
// only one is open at a time. Escape closes it too and goes back to the button.
function popup(button: HTMLElement, panel: HTMLElement, opening: () => void, signal?: AbortSignal) {
  const open = (show: boolean) => {
    panel.hidden = !show;
    button.setAttribute('aria-expanded', String(show));
    if (show) {
      opening();
    }
  };
  button.addEventListener('click', () => open(panel.hidden), { signal });
  document.addEventListener('click', (event) => {
    // The path was set at the click, before the panel drew its buttons again
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(button)) {
      open(false);
    }
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      open(false);
      button.focus();
    }
  }, { signal });
  return open;
}

// The account entry: a link to the sign-in, or who is signed in and the way out. `drawn` ends
// the listeners of the panel when the entry is drawn again.
function renderAccount(user: User | null, current: string, root: string, drawn: AbortSignal) {
  const slot = document.getElementById('account')!;
  const panel = document.getElementById('account-panel')!;
  // Whoever had the keyboard on the entry, or in its panel, keeps it on what replaces it
  const active = document.activeElement;
  const inPanel = !!active && panel.contains(active);
  const focused = inPanel || (!!active && active === document.getElementById('account-entry'));
  // An open panel stays open while there is somebody to show in it
  const wasOpen = !panel.hidden;
  panel.hidden = true;
  if (!user) {
    panel.innerHTML = '';
    slot.innerHTML = `<a class="item" id="account-entry" href="${esc(loginUrl())}">${icon('user')}${t('account.in')}</a>`;
    const link = document.getElementById('account-entry') as HTMLAnchorElement;
    // The address of the page may have changed since the link was drawn
    ['pointerdown', 'focus', 'click'].forEach((type) => link.addEventListener(type, () => {
      link.href = loginUrl();
    }));
    if (focused) {
      link.focus();
    }
    return;
  }

  // The name comes from GitHub
  const label = esc(t('account.of', { name: user.name }));
  slot.innerHTML = `<button class="item" id="account-entry" aria-expanded="false" aria-label="${label}" title="${label}">${avatar(user.avatar)}<span class="who">${esc(user.name)}</span></button>`;
  const button = document.getElementById('account-entry')!;
  // Home gives a name, a picture and a role: only the owner's role says something to them
  const role = user.role === 'owner' ? `<div class="role">${t('account.owner')}</div>` : '';
  panel.innerHTML = `<div class="profile"><span class="picture">${avatar(user.avatar)}</span><div class="about"><div class="name" title="${esc(user.name)}">${esc(user.name)}</div>${role}</div></div>`
    + `<form method="post" action="${LOGOUT}"><input type="hidden" name="next" id="account-next"><button type="submit">${icon('out')}${t('account.out')}</button></form>`;
  // A picture that does not load gives way to the icon, in the entry and in its panel
  for (const image of [button.querySelector('img'), panel.querySelector('img')]) {
    image?.addEventListener('error', () => {
      image.outerHTML = icon('user');
    });
  }
  const open = popup(button, panel, () => {
    (document.getElementById('account-next') as HTMLInputElement).value = logoutNext(current, root, location.href);
  }, drawn);
  if (wasOpen) {
    open(true);
  }
  if (focused) {
    (inPanel && wasOpen ? panel.querySelector('button')! : button).focus();
  }
}

const sameUser = (a: User | null, b: User | null) => a?.name === b?.name && a?.avatar === b?.avatar && a?.role === b?.role;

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

  const sections = (owner: boolean) => visibleMenu(owner).map((g) => `<div class="group">${t(g.group)}</div>` + g.entries.map((e) => `<a class="item${e.id === current ? ' current' : ''}" href="${root}${e.path || './'}">${icon(e.icon)}${t(e.title)}</a>`).join('')).join('');

  // What home said last time draws the menu at once; its answer corrects it
  const signed = hasSession(document.cookie);
  if (!signed) {
    rememberUser(null);
  }
  let user = signed ? rememberedUser() : null;

  // On a private page the server has already let only the owner in
  const onPrivate = isPrivate(current);
  const isOwner = () => onPrivate || user?.role === 'owner';
  menu.innerHTML = `<div class="brand">${icon('brand')}<moilolon-nav current="dashboard"><a href="${root || './'}">Dashboards</a></moilolon-nav></div>`
    + `<div class="entries" id="entries">${sections(isOwner())}</div>`
    + `<div class="bottom" id="bottom">
        <button class="item" id="settings-button" aria-expanded="false">${icon('settings')}${t('menu.settings')}</button>
        <span class="account-slot" id="account"></span>
        <div class="settings" id="settings" hidden></div>
        <div class="settings account" id="account-panel" hidden></div>
      </div>`;
  followWidth(menu);

  let account = new AbortController();
  renderAccount(user, current, root, account.signal);

  // Signing out forgets before the form posts, and an answer still on its way is left aside
  let leaving = false;
  document.getElementById('account-panel')!.addEventListener('submit', () => {
    leaving = true;
    rememberUser(null);
  });

  readSession(document.cookie).then((answer) => {
    // Without an answer the menu stays as it was drawn
    if (answer === undefined || leaving) {
      return;
    }
    rememberUser(answer);
    if (sameUser(answer, user)) {
      return;
    }
    const wasOwner = isOwner();
    user = answer;
    account.abort();
    account = new AbortController();
    renderAccount(user, current, root, account.signal);
    if (isOwner() !== wasOwner) {
      const entries = document.getElementById('entries')!;
      // Drawn again, its links are new ones: the keyboard goes back to the one it was on
      const focused = entries.contains(document.activeElement) ? document.activeElement!.getAttribute('href') : null;
      entries.innerHTML = sections(isOwner());
      if (focused !== null) {
        // The one it was on may be gone with the role: then, the entry of this page
        (entries.querySelector<HTMLElement>(`a[href="${focused}"]`) ?? entries.querySelector<HTMLElement>('a.current'))?.focus();
      }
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
  popup(button, panel, renderSettings);
  panel.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLElement>('button[data-key]');
    if (!b) {
      return;
    }
    saveSetting(b.dataset.key as keyof Settings, b.dataset.value!);
    renderSettings();
  });
}
