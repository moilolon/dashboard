// Who is visiting, as home says. It only decides what the menu shows: the gate of a private page
// is its route, on the server.

import { hasSession, LOGOUT, SESSION_API, sessionMark, UNMARKED } from './home.ts';

export interface User {
  name: string;
  avatar: string | null;
  role: string | null;
}

/** A visitor with a session of which home could not say whose it is, which is not nobody. */
export const UNKNOWN = 'unknown';

// Where the last answer of home is kept, and what the server of this site said of its role. In
// localStorage, so that a new tab and the next visit have it too. The mark of the session they belong
// to goes beside them: they are only read in that session, and forgotten when a page is next opened
// in another one or in none. `unchecked` is the mark of the session that home could not tell the last
// time it was asked, if it could not: until it can, nothing says who the visitor is.
export const rememberedKeys = { account: 'account', menu: 'menu', session: 'session', unchecked: 'unchecked' };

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
      const unchecked = isUnchecked(mark);
      rememberUser(null);
      if (unchecked) {
        rememberUnchecked(mark);
      }
    }
  } catch {
    // No storage: nothing was kept
  }
}

/** Whether home could not tell the session of `mark` the last time that any tab asked. */
export function isUnchecked(mark: string | null) {
  try {
    return mark !== null && localStorage.getItem(rememberedKeys.unchecked) === mark;
  } catch {
    // No storage: nothing was kept
    return false;
  }
}

/** Keeps that home could not tell the session of `mark`. What was kept of the visitor stays for when it can. */
export function rememberUnchecked(mark: string | null) {
  try {
    if (mark !== null) {
      localStorage.setItem(rememberedKeys.unchecked, mark);
    }
  } catch {
    // No storage: every page finds it out by itself
  }
}

/** What was kept of the role of the visitor in the session of `mark`, by any tab, as it was written. */
export function rememberedMenu(mark: string | null): unknown {
  try {
    return (localStorage.getItem(rememberedKeys.session) ?? UNMARKED) === mark ? JSON.parse(localStorage.getItem(rememberedKeys.menu) ?? 'null') : null;
  } catch {
    // No storage, or not what was kept
    return null;
  }
}

/**
 * Keeps who the visitor is, the mark of their session and what is known of their role, if anything; or
 * forgets it all with null. Either way nothing says any more that home could not tell the session.
 */
export function rememberUser(user: User | null, mark: string | null = null, menu: string | null = null) {
  try {
    for (const [key, value] of [[rememberedKeys.account, user && JSON.stringify(user)], [rememberedKeys.menu, menu], [rememberedKeys.session, user && mark], [rememberedKeys.unchecked, null]] as const) {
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
 * not say, whatever its error. Home is only asked when the cookie of the session says there may be one, as nav.js
 * does: a visitor without one causes no request. The menu asks once per page shown.
 */
export async function readSession(cookie: string, ask: typeof fetch = fetch): Promise<User | null | undefined> {
  if (!hasSession(cookie)) {
    return null;
  }
  try {
    const response = await ask(SESSION_API, { credentials: 'include' });
    return response.ok ? toUser((await response.json()).user) : undefined;
  } catch {
    return undefined;
  }
}

// A sign-out with no answer by then has failed, and can be tried again
const SIGN_OUT_WAIT = 15_000;

/**
 * Asks home to sign out, and says whether it did. It is asked from the page and not with the form, so
 * that a failure does not leave it. Home answers a redirect, which is not followed. This page can only
 * read that if home lets it (CORS); otherwise it gets the same error as when home does not answer. Then
 * the marker cookie tells: every sign-out that home does takes it away, with an answer to read or not.
 */
export async function signOut(ask: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await ask(LOGOUT, { method: 'POST', credentials: 'include', redirect: 'manual', signal: AbortSignal.timeout(SIGN_OUT_WAIT) });
    if (response.type === 'opaqueredirect') {
      return true;
    }
  } catch {
    // No answer, or one that this page may not read
  }
  return sessionMark(document.cookie) === null;
}

/**
 * What the server of this site, which checks the session by itself, says of the role of the visitor: which
 * one it is, how it is called and its whole menu, or null when it has no private entry. With the moment
 * it came. It is undefined when the server could not say, or not in ten seconds: the pages shown
 * meanwhile wait for this call, and a later one has to be able to ask again.
 */
export async function readRoleMenu(ask: typeof fetch = fetch): Promise<unknown> {
  try {
    const response = await ask('/p/menu/', { signal: AbortSignal.timeout(10_000) });
    const none = response.status === 403;
    if (!response.ok && !none) {
      return undefined;
    }
    const { role, label, menu } = await response.json();
    // A menu comes with a 200, and that there is none with a 403
    return none === (menu === null) ? { role, label, at: Date.now(), groups: menu } : undefined;
  } catch {
    return undefined;
  }
}
