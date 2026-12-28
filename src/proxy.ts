// With its .js, for messages.test.ts to import this file in Node
import { type NextRequest, NextResponse } from 'next/server.js';
import { createRouteClient, safeNext, updateSession } from '@moilolon/auth';
import { LOGIN, NO_ACCESS_PATH } from './lib/home.ts';
import { mayEnter } from './lib/private-menu.ts';

// Runs on what hangs from /p, where every private page is: Next writes the matcher in a file that
// anybody can download, so it names none of them. It renews the session before the page runs, and
// tells it which address was asked for, for the ?next= of the sign-in. It also sends away whoever may
// not enter there, as the catalogue of private panels says, with no body: the redirect of the page
// itself comes with one that Next writes, where the scripts and the styles of the page are named. The
// page checks the session again by itself (enterPanel) and lets nobody in on the word of this. The
// public pages and prices.json stay out of the matcher: they come from the build, with no function. It
// lives in src/ beside app/: Next ignores it at the root.
export async function proxy(request: NextRequest) {
  const response = await updateSession(request);
  // The menu is asked for by a script, and says by itself who may have it
  if (/^\/p\/menu\/?$/.test(request.nextUrl.pathname)) {
    return response;
  }
  const role = await verifiedRole(request, response);
  if (mayEnter(role, request.nextUrl.pathname)) {
    return response;
  }
  const login = new URL(process.env.AUTH_LOGIN_URL?.trim() || LOGIN);
  const next = safeNext(request.nextUrl.href);
  if (role === undefined && next) {
    login.searchParams.set('next', next);
  }
  const away = NextResponse.redirect(role === undefined ? login : new URL(NO_ACCESS_PATH, login));
  away.headers.set('Cache-Control', 'private, no-store');
  away.headers.set('Vary', 'Cookie');
  // What the renewal changed in the cookies goes along
  response.headers.getSetCookie().forEach((cookie) => away.headers.append('Set-Cookie', cookie));
  return away;
}

// The headers with which the page would run, as updateSession left them in its response: the cookies
// after the renewal, and whether Supabase was out of reach or refused it. The redirect takes none of
// them: the cookies go in it as Set-Cookie
const FORWARDED = 'x-middleware-request-';

/** The role in a token whose signature was verified (null without one), or undefined without a session. */
async function verifiedRole(request: NextRequest, response: NextResponse): Promise<string | null | undefined> {
  const headers = new Headers([...response.headers].filter(([name]) => name.startsWith(FORWARDED)).map(([name, value]): [string, string] => [name.slice(FORWARDED.length), value]));
  if (headers.has('x-moilolon-auth-unreachable')) {
    return undefined;
  }
  try {
    const { data } = await createRouteClient(new Request(request.url, { headers }), response).auth.getClaims();
    return data?.claims.sub ? (data.claims.user_role as string | undefined) || null : undefined;
  } catch {
    return undefined;
  }
}

// Next.js reads the matcher without running the file, so it is written out.
// src/lib/messages.test.ts checks it against the package's authMatcher.
export const config = { matcher: ['/p/:path*'] };
