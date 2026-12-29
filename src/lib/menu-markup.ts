// What the menu is made of, and its HTML. The build writes it into every page (Menu.tsx), so that
// it is in the first paint; the script beside it completes it with what this browser remembers of
// the visitor, and menu.ts gives it life and corrects it.
//
// Every text is written in both languages and the stylesheet shows the one of <html data-lang>.
//
// Which panels there are is in panels.ts. Every visitor downloads this file, so nothing of a private
// entry is here, nor the name of a role: those are in private-menu.ts, on the server, which gives each
// role its own (/p/menu/). That menu is then kept in the browser (session.ts), and the script draws it
// from there.

import { LOGIN, readCookie, SESSION_COOKIE, UNMARKED } from './home.ts';
import { entryAt, MENU } from './panels.ts';
import { rememberedKeys, toUser, UNKNOWN, type User } from './session.ts';
import type { Lang } from './settings.ts';
import { STRINGS } from './strings.ts';

const ICONS: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  basket: '<path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  brand: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  unknown: '<circle cx="10" cy="8" r="4"/><path d="M2 21a8 8 0 0 1 11-7.4"/><path d="M16.5 15.5a2.3 2.3 0 1 1 3.4 2c-.8.5-1.1.9-1.1 1.7M18.8 22v.01"/>',
  out: '<path d="M10 4H5v16h5"/><path d="M15 8l4 4-4 4M19 12H9"/>',
};
export const icon = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

export type Words = Record<Lang, string>;

// A group with all it needs to be drawn, as the server gives them to a role and the browser keeps them
export interface Group {
  title: Words;
  entries: { path: string; icon: string; title: Words }[];
}

// What the server said of a role: how it is called, null when the site has no name for it, and its whole
// menu, null when it has no private entry. `at` is when it said so
export interface RoleMenu {
  role: string;
  label: Words | null;
  at: number;
  groups: Group[] | null;
}

const words = (key: string): Words => ({ en: STRINGS.en[key] as string, es: STRINGS.es[key] as string });

/** The menu of everybody. */
export const PUBLIC_MENU: Group[] = MENU.map((g) => ({
  title: words(g.group),
  entries: g.entries.map((e) => ({ path: e.path, icon: ICONS[e.icon], title: words(e.title) })),
}));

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

  // Whether something is some groups: only paths of this site and the plain shapes of an icon
  const named = (words?: Partial<Words> | null) => !!words && typeof words.en === 'string' && typeof words.es === 'string';
  const areGroups = (value: unknown) => {
    const titled = (part: { title?: Partial<Words> } | null) => !!part && named(part.title);
    const matches = (part: unknown, shape: RegExp) => typeof part === 'string' && shape.test(part);
    const shapes = /^(<(path|circle|rect)( (d|cx|cy|r|rx|x|y|width|height)="[\w .-]*")+\/>)+$/;
    return Array.isArray(value) && value.length > 0 && value.every((g) => titled(g) && Array.isArray(g.entries)
      && g.entries.every((e: Group['entries'][number]) => titled(e) && matches(e.path, /^\/([\w-]+\/)*$/) && matches(e.icon, shapes)));
  };

  // What the server said of a role, or what a browser kept of it: null when it does not have its shape, as
  // the menu that browsers kept before, which was only the groups
  const toRoleMenu = (value: unknown): RoleMenu | null => {
    const { role, label, at, groups } = (value ?? {}) as RoleMenu;
    return typeof role === 'string' && (label === null || named(label)) && Number.isFinite(at) && (groups === null || areGroups(groups))
      ? { role, label, at, groups }
      : null;
  };

  return { esc, text, avatar, entries, account, toRoleMenu };
}
export const html = htmlParts();

// Completes the menu the build wrote, before the first paint: the sign-in that comes back here or,
// with the session cookie, who was last signed in and the menu of their role, if they were kept in
// this same session. The menu is only drawn when its role is the one home said. What it draws is noted
// in data-painted, for menu.ts to take it as it is; what is of another session, menu.ts forgets. When home
// could not tell the session the last time, the entry says that and names nobody, and the menu is drawn all
// the same. With a session but nothing remembered of it, or of its role, <html> says so (data-visitor), and
// the bar at the top keeps the room of what home may answer.
export function paintMenu(parts: typeof html, readUser: typeof toUser, read: typeof readCookie, cookie: string, keys: typeof rememberedKeys, unmarked: string, label: Words, unknown: { name: string; entry: Words }, userIcon: string) {
  const root = document.documentElement;
  const slot = document.getElementById('account')!;
  if (root.dataset.embed === 'true') {
    return;
  }
  slot.querySelector('a')!.href += `?next=${encodeURIComponent(location.href)}`;
  const mark = read(document.cookie, cookie);
  if (mark === null) {
    return;
  }
  const kept = (key: string) => JSON.parse(localStorage.getItem(key) || 'null');
  const user = (localStorage.getItem(keys.session) ?? unmarked) === mark ? readUser(kept(keys.account)) : null;
  const unchecked = localStorage.getItem(keys.unchecked) === mark;
  if (unchecked) {
    slot.innerHTML = unknown.entry[root.lang as Lang];
    slot.dataset.painted = unknown.name;
  }
  if (!user) {
    root.dataset.visitor = 'unknown';
    return;
  }
  if (!unchecked) {
    slot.innerHTML = parts.account(user, label[root.lang as Lang], userIcon);
    slot.dataset.painted = JSON.stringify(user);
  }
  if (!user.role) {
    return;
  }
  const menu = parts.toRoleMenu(kept(keys.menu));
  if (menu?.role !== user.role) {
    root.dataset.visitor = 'unknown';
  } else if (menu.groups) {
    const entries = document.getElementById('entries')!;
    const current = entries.querySelector('a.current');
    entries.innerHTML = parts.entries(menu.groups, current ? current.getAttribute('href')! : '');
    entries.dataset.painted = JSON.stringify(menu.groups);
  }
}

// The account entry of a session that home could not tell, in a page in each language
const unknownIn = (lang: Lang) => {
  const label = html.esc(`${words('account.title')[lang]}: ${words('account.unknown')[lang]}`);
  return `<button type="button" class="item" id="account-entry" aria-expanded="false" aria-label="${label}" title="${label}">${icon('unknown')}${html.text(words('account.title'))}</button>`;
};
export const unknownHtml: Words = { en: unknownIn('en'), es: unknownIn('es') };

/** The script that goes right after the menu, in every page. */
export const menuPaintScript = `(function(){try{(${paintMenu.toString()})((${htmlParts.toString()})(),${toUser.toString()},${readCookie.toString()},${JSON.stringify(SESSION_COOKIE)},${JSON.stringify(rememberedKeys)},${JSON.stringify(UNMARKED)},${JSON.stringify(words('account.of'))},${JSON.stringify({ name: UNKNOWN, entry: unknownHtml })},${JSON.stringify(icon('user'))});}catch(e){}})();`;

export const signInHtml = (address: string) => `<a class="item" id="account-entry" href="${html.esc(address)}">${icon('user')}${html.text(words('account.in'))}</a>`;

/** The menu of a page, as anybody gets it. A private page completes it after its gate (PrivateMenu.tsx). */
export function menuMarkup(path: string) {
  return `<div class="brand">${icon('brand')}<moilolon-nav current="dashboard"><a href="/">Dashboards</a></moilolon-nav></div>`
    + `<div class="entries" id="entries">${html.entries(PUBLIC_MENU, entryAt(path)?.path ?? '')}</div>`
    + '<div class="bottom" id="bottom">'
    + `<button type="button" class="item" id="settings-button" aria-expanded="false">${icon('settings')}${html.text(words('menu.settings'))}</button>`
    + `<span class="account-slot" id="account">${signInHtml(LOGIN)}</span>`
    + '<div class="settings" id="settings" hidden></div>'
    + '<div class="settings account" id="account-panel" hidden></div>'
    + '</div>';
}
