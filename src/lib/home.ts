// What this site knows of home, the site where the visitor signs in: its addresses, and the cookies it
// shares with every site of its domain. They are written here and nowhere else in src/ (home.test.ts),
// so that a change in home is a change in this file.
//
// Every visitor downloads this file: nothing of a private panel is here.

const HOST = 'moilolon.com';
// The paths are joined to the host, as home's nav.js does, so that the link check does not visit them:
// the one of the sign-out only takes a POST
const HOME = `https://${HOST}`;
export const LOGIN = `${HOME}/login`;
export const LOGOUT = `${HOME}/logout`;
/** Who is signed in. */
export const SESSION_API = `${HOME}/api/session`;
/** The switcher of the sites. */
export const NAV_SCRIPT = `${HOME}/nav.js`;
/** Where whoever is signed in and may not see a page goes: a path of the site that has the sign-in. */
export const NO_ACCESS_PATH = '/no-access';

/** The cookie that says there is a session, and which one. */
export const SESSION_COOKIE = 'moilolon-session';
/** The cookies that share a setting between the sites, by the setting they are here. */
export const SETTING_COOKIES = { lang: 'moilolon-lang', mode: 'moilolon-theme' };

/** Whether a site shares the cookies of home. */
export const isOfHome = (hostname: string) => hostname === HOST || hostname.endsWith(`.${HOST}`);

/**
 * The value of a cookie, or null without it. It is also written inline in the page (settings.ts and
 * menu-markup.ts), which gives it the name: it must be self-contained.
 */
export function readCookie(cookies: string, name: string): string | null {
  return cookies.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1] ?? null;
}

/** A cookie for every site of home, for a year, as document.cookie takes it; without a value, what removes it. */
export const sharedCookie = (name: string, value: string | null) =>
  `${name}=${value ?? ''}; domain=.${HOST}; path=/; max-age=${value === null ? 0 : 31536000}; samesite=lax; secure`;

// What home wrote in the cookie of the session, for every session, before it gave each its own mark. A
// browser from then may still hold it, and what it kept then has no mark beside it.
export const UNMARKED = '1';

/**
 * The mark of the session of this browser, or null without one: the value of its cookie, the only
 * thing of the session that a script can read. Home gives each session its own, which stays when the
 * token is renewed.
 */
export const sessionMark = (cookies: string) => readCookie(cookies, SESSION_COOKIE);

export const hasSession = (cookies: string) => sessionMark(cookies) !== null;
