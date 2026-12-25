// Who is visiting, as home says. It only decides what the menu shows: the gate of a private page
// is its route, on the server.

export interface User {
  name: string;
  avatar: string | null;
  role: string | null;
}

// Where the last answer of home is kept, and the menu that goes with it when it is the owner's. In
// localStorage, so that a new tab and the next visit have it too. The mark of the session they belong
// to goes beside them: they are only read in that session, and forgotten when a page is next opened
// in another one or in none.
export const rememberedKeys = { account: 'account', menu: 'menu', session: 'session' };

// What home wrote in moilolon-session, for every session, before it gave each its own mark. A browser
// from then may still hold it, and what it kept then has no mark beside it.
export const UNMARKED = '1';

/**
 * The mark of the session of this browser, or null without one: the value of home's moilolon-session
 * cookie, the only thing of the session that a script can read. Home gives each session its own, which
 * stays when the token is renewed. It is also written inline in the page (menu-markup.ts): it must be
 * self-contained.
 */
export function sessionMark(cookie: string): string | null {
  return cookie.match(/(?:^|; )moilolon-session=([^;]*)/)?.[1] ?? null;
}

export const hasSession = (cookie: string) => sessionMark(cookie) !== null;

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

/** Keeps who the visitor is, the mark of their session and, for the owner, their menu; or forgets it all with null. */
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
 * not say. Home is only asked when its moilolon-session cookie says there may be one, as nav.js
 * does: a visitor without one causes no request. The menu asks once per page shown.
 */
export async function readSession(cookie: string, ask: typeof fetch = fetch): Promise<User | null | undefined> {
  if (!hasSession(cookie)) {
    return null;
  }
  try {
    const response = await ask('https://moilolon.com/api/session', { credentials: 'include' });
    if (response.status === 401 || response.status === 403) {
      return null;
    }
    return response.ok ? toUser((await response.json()).user) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The owner's menu, private entries included, from the server of this site, which checks the session
 * by itself: null when it says the visitor is not the owner, or undefined when it could not say.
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
