import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readRoleMenu, readSession, signOut } from './session.ts';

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
    for (const { ask } of [home(null), home({ name: 1 })]) {
      assert.equal(await readSession('moilolon-session=1', ask), null);
    }
  });

  it('is not known when home fails', async () => {
    for (const status of [401, 403, 500, 503]) {
      assert.equal(await readSession('moilolon-session=1', home(null, status).ask), undefined, String(status));
    }
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    assert.equal(await readSession('moilolon-session=1', down), undefined);
  });
});

describe('the sign-out', () => {
  it('is asked of home with the cookies of the visitor, without following its redirect, for fifteen seconds', async (test) => {
    const limit = test.mock.method(AbortSignal, 'timeout');
    const asked: unknown[] = [];
    const ask = (async (url: string, { signal, ...init }: RequestInit) => {
      asked.push([url, init, signal === limit.mock.calls[0].result]);
      return Object.defineProperties(new Response(), { type: { value: 'opaqueredirect' }, status: { value: 0 }, ok: { value: false } });
    }) as typeof fetch;
    assert.equal(await signOut(ask), true);
    assert.deepEqual(asked, [['https://moilolon.com/logout', { method: 'POST', credentials: 'include', redirect: 'manual' }, true]]);
    assert.deepEqual(limit.mock.calls.map((call) => call.arguments), [[15_000]]);
  });

  it('has failed without a redirect to read, whatever the marker cookie says', async (test) => {
    const refused = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    test.after(() => Reflect.deleteProperty(globalThis, 'document'));
    for (const cookie of ['moilolon-lang=en; moilolon-session=1', 'moilolon-lang=en']) {
      Object.defineProperty(globalThis, 'document', { value: { cookie }, configurable: true });
      for (const ask of [refused, ...[200, 403, 500].map((status) => (async () => new Response('', { status })) as typeof fetch)]) {
        assert.equal(await signOut(ask), false);
      }
    }
  });
});

describe('what the server says of a role', () => {
  const said = async (body: string, status = 200) => {
    const from = Date.now();
    const answer = await readRoleMenu((async () => new Response(body, { status })) as unknown as typeof fetch) as { at: number } | undefined;
    assert.ok(!answer || (answer.at >= from && answer.at <= Date.now()), 'with the moment it came');
    return answer && { ...answer, at: 0 };
  };

  it('is its menu, or that it has none, with its name', async () => {
    assert.deepEqual(await said('{"role":"a","label":{"en":"A","es":"A"},"menu":[1]}'), { role: 'a', label: { en: 'A', es: 'A' }, at: 0, groups: [1] });
    assert.deepEqual(await said('{"role":"a","label":null,"menu":null}', 403), { role: 'a', label: null, at: 0, groups: null });
  });

  it('is not known without a session, when the server fails, or when the body is not of its status', async () => {
    for (const [body, status] of [['{"menu":null}', 401], ['{"role":"a","label":null,"menu":[1]}', 500], ['{"role":"a","label":null,"menu":null}', 500], ['{"role":"a","label":null,"menu":null}', 200], ['{"role":"a","label":null,"menu":[1]}', 403], ['{"role":"a"}', 403], ['Forbidden', 403], ['<html>', 200], ['null', 200]] as const) {
      assert.equal(await said(body, status), undefined, `${status} ${body}`);
    }
  });
});
