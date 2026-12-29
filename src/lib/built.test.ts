import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { setLanguage } from './format.ts';
import { builtGroceries } from './groceries.ts';
import { icon } from './menu-markup.ts';
import { preparePrices } from './prices.ts';
import { labelOf, menuOf, PRIVATE_MENU } from './private-menu.ts';
import { summaryParts } from './summary.ts';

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

const PRIVATE = PRIVATE_MENU.flatMap((group) => group.entries);
// By hand and with a plain search, apart from public-scripts.test.ts, which looks for every panel: a
// mistake in one is seen in the other
const MESSAGES_WORDS = ['messages', 'mensajes', 'portfolio', 'm4 7 8 6 8-6'];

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

    it(`says nothing of the messages in ${path}`, () => {
      const html = read();
      const styles = [...html.matchAll(/href="\/_next\/([^"]+\.css)"/g)].map((m) => readFileSync(`.next/${m[1]}`, 'utf8'));
      assert.ok(styles.length > 0);
      for (const text of [html, readFileSync(page.replace(/html$/, 'rsc'), 'utf8'), ...styles]) {
        assert.deepEqual(MESSAGES_WORDS.filter((word) => text.toLowerCase().includes(word)), [], 'a public page has these words of the messages: take them out of it');
      }
    });

    it(`gives its script in ${path} nothing of the roles`, () => {
      const script = read().match(/<script id="menu-paint">([\s\S]*?)<\/script>/)![1];
      assert.ok(script.endsWith('</svg>");}catch(e){}})();'), script.slice(-200));
    });

    it(`is completed by its script in ${path} with what the browser remembers`, () => {
      const script = read().match(/<script id="menu-paint">([\s\S]*?)<\/script>/)![1];
      const link = { href: 'https://moilolon.com/login' };
      const slot = { innerHTML: '', dataset: {} as Record<string, string>, querySelector: () => link };
      const entries = { innerHTML: '', dataset: {}, querySelector: () => ({ getAttribute: () => path }) };
      const kept: Record<string, string> = { account: '{"name":"Ana <b>","avatar":"https://example.com/a.png","role":"owner"}', menu: JSON.stringify({ role: 'owner', label: labelOf('owner'), at: 1, groups: menuOf(['owner']) }) };
      const root = { dataset: { embed: 'false' } as Record<string, string>, lang: 'es' };
      const run = (cookie: string) => {
        const document = { cookie, documentElement: root, getElementById: (id: string) => (id === 'account' ? slot : entries) };
        new Function('document', 'location', 'localStorage', script)(document, { href: `https://dashboard.moilolon.com${path}` }, { getItem: (key: string) => kept[key] ?? null });
      };
      run('');
      assert.equal(link.href, `https://moilolon.com/login?next=${encodeURIComponent(`https://dashboard.moilolon.com${path}`)}`);
      assert.equal(slot.innerHTML + entries.innerHTML, '');
      assert.equal(root.dataset.visitor, undefined);
      // A session nobody has spoken of yet: the bar is told, and nothing else is drawn or kept
      const { account, menu } = kept;
      delete kept.account;
      run('moilolon-session=1');
      assert.equal(root.dataset.visitor, 'unknown');
      assert.equal(slot.innerHTML + entries.innerHTML, '');
      delete root.dataset.visitor;
      kept.account = account;
      delete kept.menu;
      run('moilolon-session=1');
      assert.equal(root.dataset.visitor, 'unknown', 'an owner whose entries are not kept');
      // What was kept before it said its role: the page takes it as nothing
      delete root.dataset.visitor;
      kept.menu = JSON.stringify(menuOf(['owner']));
      run('moilolon-session=1');
      assert.equal(root.dataset.visitor, 'unknown');
      assert.equal(entries.innerHTML, '');
      // Nor is it drawn for a role that is not the one it is of, whatever they are called
      delete root.dataset.visitor;
      kept.menu = menu.replace('"role":"owner"', '"role":"another"');
      run('moilolon-session=1');
      assert.equal(root.dataset.visitor, 'unknown');
      assert.equal(entries.innerHTML, '');
      // And of one with no private panel there is nothing to wait for
      delete root.dataset.visitor;
      kept.menu = '{"role":"owner","label":null,"at":1,"groups":null}';
      run('moilolon-session=1');
      assert.equal(root.dataset.visitor, undefined);
      assert.equal(entries.innerHTML, '');
      kept.menu = menu;
      run('moilolon-session=1');
      assert.equal(root.dataset.visitor, undefined);
      assert.match(slot.innerHTML, /aria-label="Cuenta de Ana &lt;b&gt;".*<img src="https:\/\/example\.com\/a\.png" alt="">/);
      for (const { path } of PRIVATE.filter((entry) => entry.roles.includes('owner'))) {
        assert.ok(entries.innerHTML.includes(`href="${path}"`), path);
      }
      assert.match(entries.innerHTML, new RegExp(`class="item current" href="${path}"`));
      // While home could not tell the session, the entry names nobody and the menu stays
      slot.innerHTML = entries.innerHTML = '';
      kept.unchecked = '1';
      run('moilolon-session=1');
      assert.match(slot.innerHTML, /aria-label="Cuenta: No se ha podido comprobar tu sesión"/);
      assert.doesNotMatch(slot.innerHTML, /Ana|<img/);
      assert.equal(slot.dataset.painted, 'unknown');
      assert.match(entries.innerHTML, /class="item current"/);
      // Kept in one session, it is drawn in that one alone
      for (const [mark, drawn] of [['b2', false], ['a1', true]] as const) {
        slot.innerHTML = entries.innerHTML = '';
        delete root.dataset.visitor;
        kept.session = 'a1';
        run(`moilolon-session=${mark}`);
        assert.equal(slot.innerHTML !== '' && entries.innerHTML !== '', drawn);
        assert.equal(slot.innerHTML + entries.innerHTML === '', !drawn);
        assert.equal(root.dataset.visitor, drawn ? undefined : 'unknown');
      }
    });
  }
});

// The first paint has the size the page ends up with: what its script draws is already there
describe('the content of the public pages, as built', { skip: built ? false : 'no build in .next: run `npm run build` first' }, () => {
  const prices = preparePrices(JSON.parse(readFileSync('groceries/prices.json', 'utf8')));
  const plain = (html: string) => html.replaceAll('<!-- -->', '');

  it('is what the scripts draw, in both languages', () => {
    const [summary, groceries] = PAGES.map((page) => plain(readFileSync(page, 'utf8')));
    const { stats } = builtGroceries(prices);
    for (const lang of ['en', 'es'] as const) {
      setLanguage(lang);
      const parts = summaryParts(prices);
      for (const part of [parts.headline, parts.alerts, parts.value, parts.sub, parts.lines]) {
        assert.ok(summary.includes(`<span data-lang-text="${lang}">${part}</span>`), part);
      }
      assert.ok(summary.includes(`<span class="dot ${parts.status}" id="groceries-dot"></span>`));
      assert.ok(groceries.includes(`<span data-lang-text="${lang}">${stats()}</span>`));
    }
    setLanguage('en');
  });

  it('has the icon of the menu in the card of groceries', () => {
    const summary = readFileSync(PAGES[0], 'utf8');
    assert.ok(summary.includes(`id="groceries-card"><div class="head">${icon('basket')}<h2><span data-lang-text="en">Groceries</span>`));
  });

  it('has the link back to the summary in groceries, for when it is embedded', () => {
    const [summary, groceries] = PAGES.map((page) => readFileSync(page, 'utf8'));
    assert.match(groceries, /<main class="page"><a class="back" href="\/"><svg.*?<\/svg><span data-lang-text="en">Summary<\/span><span data-lang-text="es">Resumen<\/span><\/a>/);
    assert.doesNotMatch(summary, /class="back"/);
  });

  it('is waited for, and put in the day and the language of the visit', () => {
    for (const page of PAGES) {
      const html = readFileSync(page, 'utf8');
      assert.match(html, /<link rel="expect" href="#page-paint" blocking="render"\/>/);
      const script = html.match(/<script id="page-paint">([\s\S]*?)<\/script>/)![1];
      const run = (lang: string, daysAgo: number) => {
        const date = new Date();
        date.setDate(date.getDate() - daysAgo);
        const iso = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
        const ago = { dataset: { ago: iso }, textContent: '', closest: () => ({ dataset: { langText: lang } }) };
        const option = { dataset: { es: 'Por nombre' }, textContent: 'By name' };
        const search = { dataset: { esPlaceholder: 'Buscar' }, placeholder: 'Search' };
        new Function('document', script)({ documentElement: { lang }, querySelectorAll: (which: string) => ({ '[data-ago]': [ago], '[data-es]': [option], '[data-es-placeholder]': [search] })[which] });
        return [ago.textContent, option.textContent, search.placeholder];
      };
      assert.deepEqual(run('en', 0), ['today', 'By name', 'Search']);
      assert.deepEqual(run('es', 1), ['ayer', 'Por nombre', 'Buscar']);
      assert.deepEqual(run('es', 5), ['hace 5 días', 'Por nombre', 'Buscar']);
    }
  });
});
