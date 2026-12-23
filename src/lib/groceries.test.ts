import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startGroceries } from './groceries.ts';

describe('groceries without the prices', () => {
  it('says so beside the filters, and turns off what needs them', async () => {
    const ids: Record<string, { textContent: string; innerHTML: string; hidden: boolean }> = {};
    const controls = [{ disabled: false }, { disabled: false }];
    const globals = {
      document: {
        documentElement: { dataset: {} },
        cookie: '',
        head: {},
        getElementById: (id: string) => (ids[id] ??= { textContent: '', innerHTML: '', hidden: true }),
        querySelectorAll: (which: string) => (which.includes('.toolbar select') && which.includes('[data-table]') ? controls : []),
      },
      MutationObserver: class {
        observe() {}
        disconnect() {}
      },
      navigator: { language: 'en' },
      location: { search: '' },
      localStorage: { getItem: () => null },
      sessionStorage: { getItem: () => null },
      fetch: async () => new Response('', { status: 500 }),
    };
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    await startGroceries(new AbortController().signal);
    assert.equal(ids.failure.hidden, false);
    assert.match(ids.failure.textContent, /could not be loaded.*filters are off/);
    assert.deepEqual(controls.map((c) => c.disabled), [true, true]);
    assert.match(ids.products.innerHTML, /could not be loaded/);
    assert.equal('stats' in ids, false, 'the figures of the build stay');
  });
});
