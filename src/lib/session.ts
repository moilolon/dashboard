// Who is visiting, as home says. It only decides what the menu shows: the gate of a private page
// is its route, on the server.

export interface User {
  name: string;
  avatar: string | null;
  role: string | null;
}

/**
 * The visitor's session, or null. Home is only asked when its moilolon-session cookie says there
 * may be one, as nav.js does: a visitor without one causes no request. The menu asks once per
 * page, and its private entries and its account entry share the answer.
 */
export async function readSession(cookie: string, ask: typeof fetch = fetch): Promise<User | null> {
  if (!/(?:^|; )moilolon-session=/.test(cookie)) {
    return null;
  }
  try {
    const response = await ask('https://moilolon.com/api/session', { credentials: 'include' });
    return response.ok ? (await response.json()).user ?? null : null;
  } catch {
    return null;
  }
}
