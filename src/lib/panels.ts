// The catalogue of the panels: which ones there are for everybody, and the roles that have more.
//
// Every visitor downloads this file, so nothing of a private panel is here: they are in
// private-menu.ts, the part of the catalogue that only the server reads.

/**
 * The roles with a private panel. The scripts of the browser ask the server for the menu of whoever
 * has one of them, and keep it. An entry of private-menu.ts takes no role that is not here.
 */
export const ROLES = ['owner'] as const;
export type Role = typeof ROLES[number];

export interface Entry {
  title: string;
  path: string;
  icon: string;
}

/** The public panels, which everybody sees. `title` and `group` are keys of strings.ts; `icon`, of menu-markup.ts. */
export const MENU: { group: string; entries: Entry[] }[] = [
  { group: 'menu.general', entries: [{ title: 'menu.summary', path: '/', icon: 'home' }] },
  { group: 'menu.shopping', entries: [{ title: 'menu.groceries', path: '/groceries/', icon: 'basket' }] },
];
const ENTRIES = MENU.flatMap((g) => g.entries);

/** The addresses that come from the build: the ones a browser may bring before they are asked for. */
export const PUBLIC_PATHS = ENTRIES.map((e) => e.path);

/** The public entry an address belongs to: with or without its last slash or its old index.html. */
export function entryAt(path: string) {
  const folder = path.replace(/index\.html$/, '').replace(/\/?$/, '/');
  return ENTRIES.find((e) => e.path === folder);
}
