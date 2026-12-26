// The roles of the site and the private panels of the catalogue (the public ones are in panels.ts), with
// the roles that may enter each, and what a role sees of them. Only the server reads this file: the
// proxy, /p/menu/ and the private pages. No script of the browser may import it, or its entries would
// reach everybody: public-scripts.test.ts looks for them in what is built.
//
// A new private dashboard is an entry here and its folder, whose page starts with its gate (enterPanel)
// and writes its <PrivateMenu>. The proxy, the menus and the tests take the rest from the entry.

import { getSession, requireRole } from '@moilolon/auth';
import { type Group, html, PUBLIC_MENU, type Words } from './menu-markup.ts';

/** The roles that this site knows, and how each one is called. An entry takes no role that is not here. */
export const ROLES = { owner: { en: 'Owner', es: 'Propietario' } } satisfies Record<string, Words>;
export type Role = keyof typeof ROLES;

export interface PrivateGroup<R extends string = Role> {
  title: Words;
  /** `roles`: the ones that may enter, one at least. */
  entries: (Group['entries'][number] & { roles: readonly [R, ...R[]] })[];
}
// The functions below take any catalogue, for the tests to have one with more roles
type Catalogue = readonly PrivateGroup<string>[];

/** How a role is called, or null for one that this site does not know. */
export const labelOf = (role: string | null, roles: Record<string, Words> = ROLES): Words | null => (role !== null && Object.hasOwn(roles, role) ? roles[role] : null);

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

/**
 * The panel an address belongs to: the one whose path it starts with, the longest if several do. So
 * `/p/chores/2026/` is of `/p/chores/`, and opens to the same roles.
 */
function panelAt(address: string, catalogue: Catalogue) {
  const folder = address.replace(/\/?$/, '/');
  return entriesOf(catalogue).filter((e) => folder.startsWith(e.path)).sort((a, b) => b.path.length - a.path.length).at(0);
}

/** The same, for a page: one that is of no panel gets an error, not a menu. */
export function panelOf(path: string, catalogue: Catalogue = PRIVATE_MENU) {
  const panel = panelAt(path, catalogue);
  if (!panel) {
    throw new Error(`${path} is not in the catalogue of private panels`);
  }
  return panel;
}

/**
 * Whether a role may go to an address under /p/. Where there is no panel, only a role that may enter
 * all of them: to any other, a panel that is not theirs and an address with nothing answer the same.
 */
export function mayEnter(role: string | null | undefined, address: string, catalogue: Catalogue = PRIVATE_MENU) {
  const panel = panelAt(address, catalogue);
  const asked = panel ? [panel] : entriesOf(catalogue);
  return !!role && asked.length > 0 && asked.every((e) => e.roles.includes(role));
}

/** The role that the gate of the panel at `path` asks for, given the visitor's: theirs when it may enter, or one that may. */
export function roleToEnter(role: string | null | undefined, path: string, catalogue: Catalogue = PRIVATE_MENU) {
  const { roles } = panelOf(path, catalogue);
  return role && roles.includes(role) ? role : roles[0];
}

// Who is there and who may go on, as the package says. The tests give others
const auth = { getSession, requireRole };

/**
 * The gate of the private page at `path`, the first thing it does: without a session, the sign-in;
 * with a role that may not enter, «no access». It gives the role of whoever entered.
 */
export async function enterPanel(path: string, catalogue: Catalogue = PRIVATE_MENU, { getSession, requireRole }: Pick<typeof auth, 'getSession' | 'requireRole'> = auth): Promise<{ role: string }> {
  const role = roleToEnter((await getSession())?.role, path, catalogue);
  await requireRole(role);
  return { role };
}

/**
 * The title of the private page at `path`, only for who may enter: Next writes it in the answer that
 * sends a visitor away too. As the gate, it fails for a path of no panel.
 */
export async function titleToEnter(path: string, title: string, catalogue: Catalogue = PRIVATE_MENU, { getSession }: Pick<typeof auth, 'getSession'> = auth) {
  const { roles } = panelOf(path, catalogue);
  return roles.includes((await getSession())?.role ?? '') ? title : undefined;
}

// Inside a <script>, no text may close it
const literal = (value: string) => JSON.stringify(value).replaceAll('<', '\\u003c');

/**
 * What completes the menu in the private page at `path`, with its panel marked: the menu of `role`, the
 * one of the visitor who entered. As paintMenu, it notes what it draws; and, for menu.ts, whose it is and
 * how that role is called.
 */
export function privateMenuScript(path: string, role: string, catalogue: Catalogue = PRIVATE_MENU, roles: Record<string, Words> = ROLES) {
  const panel = panelOf(path, catalogue);
  if (!panel.roles.includes(role)) {
    throw new Error(`${path} is not for the role of this visitor`);
  }
  const menu = menuOf([role], catalogue)!;
  return `(function(){var e=document.getElementById('entries');e.innerHTML=${literal(html.entries(menu, panel.path))};e.dataset.painted=${literal(JSON.stringify(menu))};e.dataset.role=${literal(role)};e.dataset.label=${literal(JSON.stringify(labelOf(role, roles)))};})();`;
}
