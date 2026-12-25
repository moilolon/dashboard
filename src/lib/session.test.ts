import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasSession, readSession, sessionMark } from './session.ts';

const OWNER = { name: 'Ana', avatar: null, role: 'owner' };

// What home's /api/session answers, and how many times it was asked
const home = (user: unknown, status = 200) => {
  const asked: { url: string; credentials?: string }[] = [];
  const ask = (async (url: string, init?: RequestInit) => {
    asked.push({ url, credentials: init?.credentials });
    return new Response(JSON.stringify({ user }), { status });
  }) as typeof fetch;
  return { ask, asked };
};

describe('the mark of the session', () => {
  it('is the value of the moilolon-session cookie, and null without it', () => {
    assert.equal(sessionMark('moilolon-lang=es; moilolon-session=a1; other=2'), 'a1');
    assert.equal(sessionMark('moilolon-session=1'), '1');
    for (const cookie of ['', 'moilolon-lang=es', 'not-moilolon-session=a1']) {
      assert.equal(sessionMark(cookie), null, cookie);
      assert.equal(hasSession(cookie), false, cookie);
    }
  });
});

describe('the session', () => {
  it('asks nothing without the moilolon-session cookie', async () => {
    const { ask, asked } = home(OWNER);
    assert.equal(await readSession('moilolon-lang=es; not-moilolon-session=1', ask), null);
    assert.equal(asked.length, 0);
  });

  it('is what home answers, asked once with the visitor\'s cookies', async () => {
    const { ask, asked } = home(OWNER);
    assert.deepEqual(await readSession('moilolon-lang=es; moilolon-session=1', ask), OWNER);
    assert.deepEqual(asked, [{ url: 'https://moilolon.com/api/session', credentials: 'include' }]);
  });

  it('is nobody when home says so, or answers with something else than a user', async () => {
    for (const { ask } of [home(null), home({ name: 1 }), home(OWNER, 401)]) {
      assert.equal(await readSession('moilolon-session=1', ask), null);
    }
  });

  it('is not known when home fails', async () => {
    assert.equal(await readSession('moilolon-session=1', home(OWNER, 500).ask), undefined);
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    assert.equal(await readSession('moilolon-session=1', down), undefined);
  });
});
