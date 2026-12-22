// Who is visiting, as home says. It only decides what the menu shows: the gate of a private page
// is its route, on the server.

/**
 * Whether to offer the private entries. Home is only asked when its moilolon-session cookie says
 * there may be a session, as nav.js does: a visitor without one causes no request. nav.js keeps
 * its own answer to itself, so this asks again.
 */
export async function isOwner(cookie: string, ask: typeof fetch = fetch): Promise<boolean> {
  if (!/(?:^|; )moilolon-session=/.test(cookie)) {
    return false;
  }
  try {
    const response = await ask('https://moilolon.com/api/session', { credentials: 'include' });
    return response.ok && (await response.json()).user?.role === 'owner';
  } catch {
    return false;
  }
}
