import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import ts from 'typescript';
import { PUBLIC_MENU } from './menu-markup.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import { PRIVATE_MENU } from './private-menu.ts';
import { APP, assertNone, COMMON, list, PRIVATE_TEXTS, read, searcher, SHOWN, skip, STATIC, TEXT_FILES } from './private-words.ts';
import { STRINGS } from './strings.ts';

// Nothing of a private entry may reach a visitor without a session: this reads what the build made
// for everybody, and looks in it for what private-menu.ts and the texts of the private panels say, and
// for the tables they read. private-words.ts says which words those are and how each is looked for.
const { says, inStatic } = searcher();

/** The files the build made for everybody: the public pages, with all that Next keeps of each one. */
const pages = () => list(APP).filter((file) => /\.(html|rsc|body)$/.test(file));

/** The scripts and the styles that those files name, those that the scripts name, and so on. */
function assets(from: string[]) {
  const seen = new Set<string>();
  const follow = (text: string) => {
    for (const [, name] of text.matchAll(/static\/([\w./~-]+\.(?:js|css|map))\b/g)) {
      if (!seen.has(name)) {
        seen.add(name);
        follow(read(`${STATIC}/${name}`));
      }
    }
  };
  from.forEach((file) => follow(read(`${APP}/${file}`)));
  return [...seen];
}

describe('the private panels', () => {
  const folders = list('src/app/p').filter((file) => file.endsWith('/page.tsx'));

  it('are the pages under /p/, one for each private entry', () => {
    assert.deepEqual(folders.map((file) => `/p/${file.replace('page.tsx', '')}`).sort(), PRIVATE_MENU.flatMap((group) => group.entries.map((entry) => entry.path)).sort());
  });

  it('take their texts from a file that is looked for in what is built', () => {
    for (const file of folders) {
      const named = [...read(`src/app/p/${file}`).matchAll(/from '[^']*\/([\w-]+)(?:\.ts)?'/g)].map(([, name]) => `${name}.ts`);
      assert.ok(named.some((name) => TEXT_FILES.includes(name)), `${file} takes its texts from no src/lib/*-strings.ts`);
    }
    assert.ok(PRIVATE_TEXTS.length > 0 && PRIVATE_TEXTS.every((texts) => Object.values(texts).every((text) => typeof text === 'string')));
  });

  // A text written there by hand is in no list, so nobody would look for a copy of it
  it('write none of their texts by hand', () => {
    const SAID = /^(title|alt|placeholder|label|content|aria-\w*(label|description|text))$/;
    for (const file of list('src/app/p').filter((name) => name.endsWith('.tsx'))) {
      const found: string[] = [];
      const visit = (node: ts.Node, said: boolean) => {
        if (ts.isJsxText(node) || (said && (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)))) {
          found.push(...(/\p{L}{2}/u.test(node.text) ? [node.text.trim()] : []));
        }
        // What is inside an element or in an attribute that is read, but for the keys and the conditions
        const inside = ts.isJsxAttribute(node) ? SAID.test(node.name.getText()) : ts.isJsxExpression(node) ? said || !ts.isJsxAttribute(node.parent) : said && !ts.isCallExpression(node) && !ts.isElementAccessExpression(node) && !ts.isBinaryExpression(node) && !ts.isJsxOpeningLikeElement(node);
        ts.forEachChild(node, (child) => visit(child, inside));
      };
      visit(ts.createSourceFile(file, read(`src/app/p/${file}`), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), false);
      assert.deepEqual(found.filter((text) => text !== 'UTC'), [], `src/app/p/${file} writes these texts by hand: put them in the src/lib/*-strings.ts of the panel`);
    }
  });

  // Whatever the key. What a public page shows is only known with a build
  it('have none of their texts in strings.ts, but for the short ones that a public page shows', { skip }, () => {
    const texts = PRIVATE_TEXTS.flatMap((all) => Object.values(all)).filter((text) => !SHOWN.includes(text));
    const open = [STRINGS.en, STRINGS.es].flatMap((all) => Object.entries(all));
    assert.deepEqual(open.filter(([, text]) => typeof text === 'string' && texts.includes(text)), [], 'strings.ts, which everybody downloads, has these texts of a private panel: take them out of it, or write another one in the panel');
    assert.ok(SHOWN.includes('Show table') && !SHOWN.includes(STRINGS.en['groceries.basketDetail'] as string));
  });
});

describe('what is built for everybody', { skip }, () => {
  it('has every public page and no private one', () => {
    const files = pages();
    for (const { path } of PUBLIC_MENU.flatMap((group) => group.entries)) {
      const name = path.replaceAll('/', '') || 'index';
      assert.ok(files.includes(`${name}.html`) && files.includes(`${name}.rsc`), path);
    }
    for (const { path } of PRIVATE_MENU.flatMap((group) => group.entries)) {
      assert.ok(!files.some((file) => `/${file}`.startsWith(path.slice(0, -1))), `${path} is not made in the build`);
    }
  });

  it('says nothing of a private entry in a page', () => {
    for (const file of pages()) {
      assertNone(says(read(`${APP}/${file}`)), file);
    }
  });

  it('says nothing of a private entry in a script or a style that a public page brings', () => {
    const files = assets(pages());
    // Those of the menu are among them: the search has something to look in
    assert.ok(files.some((file) => file.endsWith('.js') && read(`${STATIC}/${file}`).includes('Supermercado')));
    for (const file of files) {
      assertNone(inStatic(file), file);
    }
  });

  // No page names them, but anybody can ask for them. One says what src/proxy.ts covers
  it('says nothing of a private entry in the manifests', () => {
    const manifests = list(STATIC).filter((file) => /manifest/i.test(file));
    assert.ok(manifests.some((file) => read(`${STATIC}/${file}`).includes('"/p/:path*"')));
    for (const file of manifests) {
      assertNone(inStatic(file), file);
    }
  });

  // Whoever has the address of the script of a private page can download it. Nothing gives that address
  // without a session, and the script holds no text
  it('has the script of a private page out of reach, and no private text in any file', () => {
    const [files, reached] = [list(STATIC).filter((file) => /\.\w+$/.test(file)), assets(pages())];
    const found = new Map(files.map((file) => [file, inStatic(file)]));
    const scripts = files.filter((file) => file.endsWith('.js') && found.get(file)!.some((what) => what.startsWith('key: ')));
    assert.ok(scripts.length > 0);
    assert.deepEqual(scripts.filter((file) => reached.includes(file)), []);
    for (const file of files) {
      assertNone(found.get(file)!.filter((what) => /^(text|table): /.test(what)), file);
    }
    for (const file of list('public').filter((name) => /\.\w+$/.test(name))) {
      assertNone(says(read(`public/${file}`)), file);
    }
  });

  it('would find them where they are', () => {
    const { en, es } = MESSAGES_STRINGS;
    for (const text of ['"/p/messages/"', '\'Mensajes\'', '`Portfolio`', '<path d="m4 7 8 6 8-6"/>', `x ${en['messages.noMatch']} x`, `x ${es['messages.search']} x`, 't("messages.sent")', `{"x.a":"${en['messages.state']}"}`, `<b>${es['messages.failed']}</b>`, '"7 days"', 'x="Pending"', '`Showing the latest ${n} of ${all} messages.`']) {
      assert.ok(says(text).length > 0, text);
    }
    assert.deepEqual(says('"in the last 7 days",d[d.Pending=1]="Pending"'), []);
  });

  // Written by hand on purpose: with one of these words in COMMON, this fails
  it('would find the words of the messages however they are written', () => {
    const coded = (text: string, before: string, digits: number, after = '') => [...text].map((c) => before + c.charCodeAt(0).toString(16).padStart(digits, '0') + after).join('');
    for (const text of ['Messages', 'Mensajes', 'Portfolio', '/p/messages/', 'contact_messages']) {
      const [start, end] = [text.slice(0, 3), text.slice(3)];
      for (const form of [text, `x${text.toUpperCase()}x`, coded(text, '\\u', 4), coded(text, '\\\\u', 4), coded(text, '\\x', 2), coded(text, '&#x', 2, ';'), coded(text, '%', 2), `"${start}"+"${end}"`, `${start}<!-- -->${end}`]) {
        assert.ok(says(form).length > 0, form);
      }
    }
  });

  it('has in COMMON only words of the private panels', () => {
    const words = PRIVATE_MENU.flatMap((group) => [group, ...group.entries]).flatMap(({ title }) => Object.values(title)).concat(PRIVATE_MENU.flatMap((group) => group.entries.map((entry) => entry.path.split('/').at(-2)!)));
    assert.deepEqual(Object.keys(COMMON).filter((word) => !words.some((text) => text.toLowerCase() === word)), [], 'no private panel has these names: take them out of COMMON');
  });

  // A later panel with common names, and another one with a name that is only its own
  const entry = (en: string, es: string, name: string) => ({ title: { en, es }, path: `/p/${name}/`, icon: '<path d="M1 2 3 4"/>' });
  const LATER = {
    menu: [{ title: { en: 'Home', es: 'Casa' }, entries: [entry('Settings', 'Ajustes', 'settings'), entry('Zephyrs', 'Ízaros', 'zephyrs')] }],
    texts: [{ 'house.title': 'What the house uses' }],
    tables: ['history', 'boiler_readings'],
  };

  // Nothing that the site has makes a word common, or a leak would hide itself
  it('would find any word that is not in COMMON, also one that the site uses', () => {
    const { says, saysInScript } = searcher({ ...LATER, common: {} });
    for (const search of [says, saysInScript]) {
      for (const [text, what] of [['"Settings"', 'title: Settings'], ['Open the settings now', 'title: Settings'], ['{ajustes:1}', 'title: Ajustes'], ['.home{}', 'title: Home'], ['openHome', 'title: Home'], ['class="settings"', 'address: settings'], ['los ízaros', 'title: Ízaros'], ['"boiler_readings"', 'table: boiler_readings']]) {
        assert.ok(search(text).includes(what), text);
      }
    }
    assert.ok(pages().some((file) => says(read(`${APP}/${file}`)).includes('title: Settings')));
    assert.throws(() => assertNone(['title: Settings'], 'index.html'), /index\.html[^]*title: Settings[^]*write it in COMMON/);
  });

  // n8n writes them with no review: main must not turn red for one
  it('would not take a product for a leak, and would find its words anywhere else', () => {
    const { name } = Object.values(JSON.parse(read('groceries/prices.json')).products as Record<string, { name: string }>)[0];
    const { says } = searcher({ ...LATER, menu: [{ title: { en: 'Zzz', es: 'Zzz' }, entries: [entry(name, name, 'zzz')] }], common: {} });
    assert.deepEqual(says(read(`${APP}/groceries/prices.json.body`)), []);
    assert.ok(says(`"Open ${name} now"`).includes(`title: ${name}`));
  });

  it('would not take for a leak a common name that is in COMMON, and would find the rest of its panel', () => {
    const later = searcher({ ...LATER, common: { home: 'alone', casa: 'alone', settings: 'never', ajustes: 'never' } });
    for (const file of pages()) {
      assertNone(later.says(read(`${APP}/${file}`)), file);
    }
    // Next names a key of the keyboard «Home»
    for (const file of assets(pages())) {
      assert.deepEqual(later.inStatic(file).filter((what) => what !== 'title: Home'), [], file);
    }
    for (const text of ['"/p/settings/"', '["p","settings"]', '"%2Fp%2Fsettings%2F"', '"Home"', '>Home<', 'the zephyrs of today', 'd="M1 2 3 4"', 't("house.title")', 'What the house uses', '.from("history")', '"boiler_readings"']) {
      assert.ok(later.says(text).length > 0, text);
    }
    assert.deepEqual(later.says('{home:1} "Settings" "settings"'), []);
  });
});
