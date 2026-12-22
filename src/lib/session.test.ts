import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOwner } from './session.ts';

// What home's /api/session answers, and how many times it was asked
const home = (user: unknown, status = 200) => {
  const asked: { url: string; credentials?: string }[] = [];
  const ask = (async (url: string, init?: RequestInit) => {
    asked.push({ url, credentials: init?.credentials });
    return new Response(JSON.stringify({ user }), { status });
  }) as typeof fetch;
  return { ask, asked };
};

describe('the private entry of the menu', () => {
  it('asks nothing without the moilolon-session cookie', async () => {
    const { ask, asked } = home({ role: 'owner' });
    assert.equal(await isOwner('moilolon-lang=es; not-moilolon-session=1', ask), false);
    assert.equal(asked.length, 0);
  });

  it('is shown to the owner, asked once with their cookies', async () => {
    const { ask, asked } = home({ role: 'owner' });
    assert.equal(await isOwner('moilolon-lang=es; moilolon-session=1', ask), true);
    assert.deepEqual(asked, [{ url: 'https://moilolon.com/api/session', credentials: 'include' }]);
  });

  it('is not shown to another role, to nobody or when home fails', async () => {
    for (const { ask } of [home({ role: 'viewer' }), home(null), home({ role: 'owner' }, 500)]) {
      assert.equal(await isOwner('moilolon-session=1', ask), false);
    }
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    assert.equal(await isOwner('moilolon-session=1', down), false);
  });
});
