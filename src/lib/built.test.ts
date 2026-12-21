import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// The script of the <head> comes from the source of compiled functions (settings.ts). This runs
// the one that came out of `npm run build`, so a change in how the build writes them is seen.
const PAGES = ['.next/server/app/index.html', '.next/server/app/groceries.html'];
const built = PAGES.every((page) => existsSync(page));

describe('the script of the head, as built', { skip: built ? false : 'no build in .next: run `npm run build` first' }, () => {
  for (const page of PAGES) {
    it(`sets the settings on <html> in ${page}`, () => {
      const html = readFileSync(page, 'utf8');
      const script = [...html.matchAll(/<script>([^<]*)<\/script>/g)].map((m) => m[1]).find((code) => code.includes('moilolon-'));
      assert.ok(script, 'the page has the inline script of the settings');

      const root = { dataset: {} as Record<string, string>, lang: '' };
      const session = new Map<string, string>();
      const env = {
        navigator: { language: 'es-ES' },
        document: { documentElement: root, cookie: 'moilolon-theme=dark' },
        location: { search: '?embed=1&theme=warm' },
        localStorage: { getItem: () => JSON.stringify({ width: 'narrow' }) },
        sessionStorage: { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value) },
      };
      new Function(...Object.keys(env), script)(...Object.values(env));
      assert.deepEqual(root.dataset, { lang: 'es', theme: 'warm', mode: 'dark', menu: 'side', width: 'narrow', embed: 'true' });
      assert.equal(root.lang, 'es');
    });
  }
});
