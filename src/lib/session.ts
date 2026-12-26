// Who is visiting, as home says. It only decides what the menu shows: the gate of a private page
// is its route, on the server.

import { hasSession, SESSION_API, UNMARKED } from './home.ts';

export interface User {
  name: string;
  avatar: string | null;
  role: string | null;
}

// Where the last answer of home is kept, and the menu that goes with it when its role has one. In
// localStorage, so that a new tab and the next visit have it too. The mark of the session they belong
// to goes beside them: they are only read in that session, and forgotten when a page is next opened
// in another one or in none.
export const rememberedKeys = { account: 'account', menu: 'menu', session: 'session' };

// What home answers and what was kept are both read through this: only what the menu shows, or
// nobody when it does not have that shape. It is also written inline in the page (menu-markup.ts):
// it must be self-contained.
export function toUser(value: unknown): User | null {
  const { name, avatar, role } = (value ?? {}) as Record<string, unknown>;
  const optional = (part: unknown) => part === null || typeof part === 'string';
  return typeof name === 'string' && optional(avatar) && optional(role)
    ? { name, avatar: avatar as string | null, role: role as string | null }
    : null;
}

/** The visitor home last spoke of, to draw the menu before it answers. */
export function rememberedUser(): User | null {
  try {
    return toUser(JSON.parse(localStorage.getItem(rememberedKeys.account) ?? 'null'));
  } catch {
    // No storage, or not what was kept
    return null;
  }
}

/** Forgets what was kept in a session that is not the one of `mark`. */
export function forgetOthers(mark: string | null) {
  try {
    if ((localStorage.getItem(rememberedKeys.session) ?? UNMARKED) !== mark) {
      rememberUser(null);
    }
  } catch {
    // No storage: nothing was kept
  }
}

/** Keeps who the visitor is, the mark of their session and the menu of their role, if it has one; or forgets it all with null. */
export function rememberUser(user: User | null, mark: string | null = null, menu: string | null = null) {
  try {
    for (const [key, value] of [[rememberedKeys.account, user && JSON.stringify(user)], [rememberedKeys.menu, menu], [rememberedKeys.session, user && mark]] as const) {
      if (value) {
        localStorage.setItem(key, value);
      } else {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // No storage: the menu waits for home on every page
  }
}

/**
 * The visitor's session: who they are, null when there is nobody, or undefined when home could
 * not say. Home is only asked when the cookie of the session says there may be one, as nav.js
 * does: a visitor without one causes no request. The menu asks once per page shown.
 */
export async function readSession(cookie: string, ask: typeof fetch = fetch): Promise<User | null | undefined> {
  if (!hasSession(cookie)) {
    return null;
  }
  try {
    const response = await ask(SESSION_API, { credentials: 'include' });
    if (response.status === 401 || response.status === 403) {
      return null;
    }
    return response.ok ? toUser((await response.json()).user) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The menu of the visitor's role, private entries included, from the server of this site, which checks
 * the session by itself: null when it says the role has none, or undefined when it could not say.
 */
export async function readOwnerMenu(ask: typeof fetch = fetch): Promise<unknown> {
  try {
    const response = await ask('/p/menu/');
    if (response.status === 403) {
      return null;
    }
    return response.ok ? (await response.json()).menu : undefined;
  } catch {
    return undefined;
  }
}
