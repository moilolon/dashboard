// The private panels of the catalogue (the public ones are in panels.ts), with the roles that may enter
// each, and what a role sees of them. Only the server reads this file: the proxy, /p/menu/ and the
// private pages. No script of the browser may import it, or its entries would reach everybody:
// public-scripts.test.ts looks for them in what is built.
//
// A new private dashboard is an entry here and its folder, with its gate and its <PrivateMenu>. The
// proxy, the menus and the tests take the rest from the entry.

import { type Group, html, PUBLIC_MENU, type Words } from './menu-markup.ts';
import { type Role, ROLES } from './panels.ts';

export interface PrivateGroup<R extends string = Role> {
  title: Words;
  /** `roles`: the ones that may enter, one at least. */
  entries: (Group['entries'][number] & { roles: readonly [R, ...R[]] })[];
}
// The functions below take any catalogue, for the tests to have one with more roles
type Catalogue = readonly PrivateGroup<string>[];

/** The address of the messages panel, which its page marks in the menu too. */
export const MESSAGES_PATH = '/p/messages/';

export const PRIVATE_MENU: PrivateGroup[] = [
  {
    title: { en: 'Portfolio', es: 'Portfolio' },
    entries: [{ path: MESSAGES_PATH, icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>', title: { en: 'Messages', es: 'Mensajes' }, roles: ['owner'] }],
  },
];

const same = (a: Words, b: Words) => a.en === b.en && a.es === b.es;

/**
 * The whole menu of a role, or null when it sees no private entry. Of several roles, only what every
 * one of them sees. The private entries go last in the public group of their title, or in a group of
 * their own after the public ones.
 */
export function menuOf(roles: readonly string[], catalogue: Catalogue = PRIVATE_MENU, shown = PUBLIC_MENU): Group[] | null {
  const hidden = catalogue.map((g) => ({
    title: g.title,
    entries: g.entries
      .filter((e) => roles.length > 0 && roles.every((role) => e.roles.includes(role)))
      // Without its roles: the browser has no use for them
      .map(({ path, icon, title }) => ({ path, icon, title })),
  })).filter((g) => g.entries.length > 0);
  return hidden.length === 0 ? null : [
    ...shown.map((g) => ({ title: g.title, entries: [...g.entries, ...hidden.filter((h) => same(h.title, g.title)).flatMap((h) => h.entries)] })),
    ...hidden.filter((h) => !shown.some((g) => same(g.title, h.title))),
  ];
}

const entriesOf = (catalogue: Catalogue) => catalogue.flatMap((g) => g.entries);

/** The roles that may enter the panel at `path`. A page that is not in the catalogue gets an error, not a menu. */
function rolesAt(path: string, catalogue: Catalogue) {
  const entry = entriesOf(catalogue).find((e) => e.path === path);
  if (!entry) {
    throw new Error(`${path} is not in the catalogue of private panels`);
  }
  return entry.roles;
}

/**
 * Whether a role may go to an address under /p/. Where there is no panel, only a role that may enter
 * all of them: to any other, a panel that is not theirs and an address with nothing answer the same.
 */
export function mayEnter(role: string | null | undefined, address: string, catalogue: Catalogue = PRIVATE_MENU) {
  const all = entriesOf(catalogue);
  const there = all.filter((e) => e.path === address.replace(/\/?$/, '/'));
  const asked = there.length ? there : all;
  return !!role && asked.length > 0 && asked.every((e) => e.roles.includes(role));
}

/** The role that the gate of the panel at `path` asks for, given the visitor's: theirs when it may enter, or one that may. */
export function roleToEnter(role: string | null | undefined, path: string, catalogue: Catalogue = PRIVATE_MENU) {
  const roles = rolesAt(path, catalogue);
  return role && roles.includes(role) ? role : roles[0];
}

// Inside a <script>, no text may close it
const literal = (value: string) => JSON.stringify(value).replaceAll('<', '\\u003c');

/**
 * What completes the menu in a private page, with the entry at `path` marked: only the entries that
 * every role let in there sees. As paintMenu, it notes what it draws; and which roles it is for, unless
 * they are all the ones there are, which is what menu.ts takes without the note.
 */
export function privateMenuScript(path: string, catalogue: Catalogue = PRIVATE_MENU, all: readonly string[] = ROLES) {
  const roles = rolesAt(path, catalogue);
  const menu = menuOf(roles, catalogue)!;
  const note = all.every((role) => roles.includes(role)) ? '' : `e.dataset.roles=${literal(JSON.stringify(roles))};`;
  return `(function(){var e=document.getElementById('entries');e.innerHTML=${literal(html.entries(menu, path))};e.dataset.painted=${literal(JSON.stringify(menu))};${note}})();`;
}
