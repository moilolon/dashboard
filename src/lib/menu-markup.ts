// What the menu is made of, and its HTML. The build writes it into every page (Menu.tsx), so that
// it is in the first paint; the script beside it completes it with what this browser remembers of
// the visitor, and menu.ts gives it life and corrects it.
//
// Every text is written in both languages and the stylesheet shows the one of <html data-lang>.
//
// A private entry is never in the HTML of a public page, not even in that script: once home has
// said that the visitor is the owner, their menu is kept in the browser (session.ts), and the
// script draws it from there.

import { rememberedKeys, toUser, type User } from './session.ts';
import type { Lang } from './settings.ts';
import { STRINGS } from './strings.ts';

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
export const icon = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// The login lives in home. The paths are joined to the host, as in nav.js, so that the link check
// does not visit them: /logout only takes a POST.
const HOME = 'https://moilolon.com';
export const LOGIN = `${HOME}/login`;
export const LOGOUT = `${HOME}/logout`;

export interface Entry {
  id: string;
  title: string;
  path: string;
  icon: string;
  // Shown only when home says the visitor is the owner
  private?: boolean;
}

// A new dashboard is an entry here, its folder and its card on the summary.
const MENU: { group: string; entries: Entry[] }[] = [
  { group: 'menu.general', entries: [{ id: 'summary', title: 'menu.summary', path: '/', icon: 'home' }] },
  { group: 'menu.shopping', entries: [{ id: 'groceries', title: 'menu.groceries', path: '/groceries/', icon: 'basket' }] },
  { group: 'menu.portfolio', entries: [{ id: 'messages', title: 'menu.messages', path: '/messages/', icon: 'mail', private: true }] },
];
const ENTRIES = MENU.flatMap((g) => g.entries);

/** The addresses that come from the build: the ones a browser may bring before they are asked for. */
export const PUBLIC_PATHS = ENTRIES.filter((e) => !e.private).map((e) => e.path);

/** The entry an address belongs to: with or without its last slash or its old index.html. */
export function entryAt(path: string) {
  const folder = path.replace(/index\.html$/, '').replace(/\/?$/, '/');
  return ENTRIES.find((e) => e.path === folder);
}

/** The groups a visitor sees: a group shows when it has an entry they may see. */
export function visibleMenu(owner: boolean, menu = MENU) {
  return menu
    .map((g) => ({ group: g.group, entries: g.entries.filter((e) => owner || !e.private) }))
    .filter((g) => g.entries.length);
}

type Words = Record<Lang, string>;

// The groups with all they need to be drawn, as the browser keeps the owner's
export interface Group {
  title: Words;
  entries: { path: string; icon: string; title: Words }[];
}

const words = (key: string): Words => ({ en: STRINGS.en[key] as string, es: STRINGS.es[key] as string });
export const groupsFor = (owner: boolean): Group[] => visibleMenu(owner).map((g) => ({
  title: words(g.group),
  entries: g.entries.map((e) => ({ path: e.path, icon: ICONS[e.icon], title: words(e.title) })),
}));

/** The owner's menu, as it is kept in their browser. */
export const OWNER_MENU = JSON.stringify(groupsFor(true));

// The two functions below are also written inline in the page, through their source, as the ones
// of settings.ts: they must be self-contained (no reference to anything outside them).

// The parts of the menu that more than one place draws.
export function htmlParts() {
  const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!);
  const text = (title: Words) => `<span data-lang-text="en">${esc(title.en)}</span><span data-lang-text="es">${esc(title.es)}</span>`;
  const svg = (shapes: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shapes}</svg>`;

  // The avatar is only ever the source of an image, and only from an https address
  const avatar = (address: string | null, otherwise: string) => {
    try {
      if (address && new URL(address).protocol === 'https:') {
        return `<img src="${esc(address)}" alt="">`;
      }
    } catch {
      // Not an address
    }
    return otherwise;
  };

  const entries = (groups: Group[], current: string) => groups.map((g) => `<div class="group">${text(g.title)}</div>`
    + g.entries.map((e) => `<a class="item${e.path === current ? ' current' : ''}" href="${esc(e.path)}"${e.path === current ? ' aria-current="page"' : ''}>${svg(e.icon)}${text(e.title)}</a>`).join('')).join('');

  // Who is signed in. The name comes from GitHub; `label` has its place in {name}
  const account = (user: User, label: string, otherwise: string) => {
    const named = esc(label.replace('{name}', () => user.name));
    return `<button type="button" class="item" id="account-entry" aria-expanded="false" aria-label="${named}" title="${named}">${avatar(user.avatar, otherwise)}<span class="who">${esc(user.name)}</span></button>`;
  };

  // The menu a browser kept, or null when it does not have its shape: only paths of this site and
  // the plain shapes of an icon
  const toGroups = (value: unknown): Group[] | null => {
    const titled = (part: { title?: Partial<Words> } | null) => !!part && !!part.title && typeof part.title.en === 'string' && typeof part.title.es === 'string';
    const matches = (part: unknown, shape: RegExp) => typeof part === 'string' && shape.test(part);
    const shapes = /^(<(path|circle|rect)( (d|cx|cy|r|rx|x|y|width|height)="[\w .-]*")+\/>)+$/;
    const valid = Array.isArray(value) && value.length > 0 && value.every((g) => titled(g) && Array.isArray(g.entries)
      && g.entries.every((e: Group['entries'][number]) => titled(e) && matches(e.path, /^\/([\w-]+\/)*$/) && matches(e.icon, shapes)));
    return valid ? value : null;
  };

  return { esc, text, avatar, entries, account, toGroups };
}
export const html = htmlParts();

// Completes the menu the build wrote, before the first paint: the sign-in that comes back here or,
// with the session cookie, who was last signed in and the owner's entries. What it draws is noted
// in data-painted, for menu.ts to take it as it is. With a session but nothing remembered of it, <html>
// says so (data-visitor), and the bar at the top keeps the room of what home may answer.
export function paintMenu(parts: typeof html, readUser: typeof toUser, keys: typeof rememberedKeys, label: Words, userIcon: string) {
  const root = document.documentElement;
  const slot = document.getElementById('account')!;
  if (root.dataset.embed === 'true') {
    return;
  }
  slot.querySelector('a')!.href += `?next=${encodeURIComponent(location.href)}`;
  if (!/(?:^|; )moilolon-session=/.test(document.cookie)) {
    return;
  }
  const kept = (key: string) => JSON.parse(localStorage.getItem(key) || 'null');
  const user = readUser(kept(keys.account));
  if (!user) {
    root.dataset.visitor = 'unknown';
    return;
  }
  slot.innerHTML = parts.account(user, label[root.lang as Lang], userIcon);
  slot.dataset.painted = JSON.stringify(user);
  const groups = user.role === 'owner' && parts.toGroups(kept(keys.menu));
  if (groups) {
    const entries = document.getElementById('entries')!;
    const current = entries.querySelector('a.current');
    entries.innerHTML = parts.entries(groups, current ? current.getAttribute('href')! : '');
    entries.dataset.painted = JSON.stringify(groups);
  } else if (user.role === 'owner') {
    root.dataset.visitor = 'unknown';
  }
}

/** The script that goes right after the menu, in every page. */
export const menuPaintScript = `(function(){try{(${paintMenu.toString()})((${htmlParts.toString()})(),${toUser.toString()},${JSON.stringify(rememberedKeys)},${JSON.stringify(words('account.of'))},${JSON.stringify(icon('user'))});}catch(e){}})();`;

export const signInHtml = (address: string) => `<a class="item" id="account-entry" href="${html.esc(address)}">${icon('user')}${html.text(words('account.in'))}</a>`;

/** The menu of a page, as anybody gets it. A private page is only written for the owner. */
export function menuMarkup(path: string) {
  const entry = entryAt(path);
  return `<div class="brand">${icon('brand')}<moilolon-nav current="dashboard"><a href="/">Dashboards</a></moilolon-nav></div>`
    + `<div class="entries" id="entries">${html.entries(groupsFor(!!entry?.private), entry?.path ?? '')}</div>`
    + '<div class="bottom" id="bottom">'
    + `<button type="button" class="item" id="settings-button" aria-expanded="false">${icon('settings')}${html.text(words('menu.settings'))}</button>`
    + `<span class="account-slot" id="account">${signInHtml(LOGIN)}</span>`
    + '<div class="settings" id="settings" hidden></div>'
    + '<div class="settings account" id="account-panel" hidden></div>'
    + '</div>';
}
