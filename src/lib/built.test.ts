import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { OWNER_MENU } from './menu-markup.ts';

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

// What a public page sends to anybody: its HTML, what the router brings of it and its stylesheets
describe('the menu of the public pages, as built', { skip: built ? false : 'no build in .next: run `npm run build` first' }, () => {
  for (const [page, path] of [[PAGES[0], '/'], [PAGES[1], '/groceries/']]) {
    const read = () => readFileSync(page, 'utf8');

    it(`is in the HTML of ${path}, whole and with its entry marked`, () => {
      const html = read();
      const menu = html.slice(html.indexOf('<aside id="menu"'), html.indexOf('</aside>'));
      assert.deepEqual([...menu.matchAll(/<a class="(item[^"]*)" href="(\/[^"]*)"/g)].map((m) => [m[2], m[1].includes('current')]), [['/', path === '/'], ['/groceries/', path === '/groceries/']]);
      for (const text of ['Summary', 'Resumen', 'Groceries', 'Supermercado', 'Settings', 'Ajustes', 'Sign in', 'Entrar', '<moilolon-nav']) {
        assert.ok(menu.includes(text), text);
      }
      assert.match(html, /<\/aside><script id="menu-paint">/, 'its script comes right after it');
      assert.match(html, /<link rel="expect" href="#menu-paint" blocking="render"\/>/);
    });

    it(`says nothing of a private entry in ${path}`, () => {
      const html = read();
      const styles = [...html.matchAll(/href="\/_next\/([^"]+\.css)"/g)].map((m) => readFileSync(`.next/${m[1]}`, 'utf8'));
      assert.ok(styles.length > 0);
      // Its name in both languages, its path, its group and its icon
      for (const text of [html, readFileSync(page.replace(/html$/, 'rsc'), 'utf8'), ...styles]) {
        assert.doesNotMatch(text, /messages|mensajes|portfolio|m4 7 8 6 8-6/i);
      }
    });

    it(`is completed by its script in ${path} with what the browser remembers`, () => {
      const script = read().match(/<script id="menu-paint">([\s\S]*?)<\/script>/)![1];
      const link = { href: 'https://moilolon.com/login' };
      const slot = { innerHTML: '', dataset: {} as Record<string, string>, querySelector: () => link };
      const entries = { innerHTML: '', dataset: {}, querySelector: () => ({ getAttribute: () => path }) };
      const kept: Record<string, string> = { account: '{"name":"Ana <b>","avatar":"https://example.com/a.png","role":"owner"}', menu: OWNER_MENU };
      const run = (cookie: string) => {
        const document = { cookie, documentElement: { dataset: { embed: 'false' }, lang: 'es' }, getElementById: (id: string) => (id === 'account' ? slot : entries) };
        new Function('document', 'location', 'localStorage', script)(document, { href: `https://dashboard.moilolon.com${path}` }, { getItem: (key: string) => kept[key] ?? null });
      };
      run('');
      assert.equal(link.href, `https://moilolon.com/login?next=${encodeURIComponent(`https://dashboard.moilolon.com${path}`)}`);
      assert.equal(slot.innerHTML + entries.innerHTML, '');
      run('moilolon-session=1');
      assert.match(slot.innerHTML, /aria-label="Cuenta de Ana &lt;b&gt;".*<img src="https:\/\/example\.com\/a\.png" alt="">/);
      assert.match(entries.innerHTML, /href="\/messages\/"/);
      assert.match(entries.innerHTML, new RegExp(`class="item current" href="${path}"`));
    });
  }
});
