import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PUBLIC_MENU } from './menu-markup.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import { PRIVATE_MENU } from './private-menu.ts';
import { APP, FRAMEWORK, list, PRIVATE_TEXTS, read, searcher, SHOWN, skip, STATIC, TEXT_FILES } from './private-words.ts';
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

  // Whatever the key. What a public page shows is only known with a build
  it('have none of their texts in strings.ts, but for what a public page shows', { skip }, () => {
    const texts = PRIVATE_TEXTS.flatMap((all) => Object.values(all)).filter((text) => !SHOWN.includes(text));
    const open = [STRINGS.en, STRINGS.es].flatMap((all) => Object.entries(all));
    assert.deepEqual(open.filter(([, text]) => typeof text === 'string' && texts.includes(text)), []);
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
      assert.deepEqual(says(read(`${APP}/${file}`)), [], file);
    }
  });

  it('says nothing of a private entry in a script or a style that a public page brings', () => {
    const files = assets(pages());
    // Those of the menu are among them: the search has something to look in
    assert.ok(files.some((file) => file.endsWith('.js') && read(`${STATIC}/${file}`).includes('Supermercado')));
    for (const file of files) {
      assert.deepEqual(inStatic(file), [], file);
    }
  });

  // No page names them, but anybody can ask for them. One says what src/proxy.ts covers
  it('says nothing of a private entry in the manifests', () => {
    const manifests = list(STATIC).filter((file) => /manifest/i.test(file));
    assert.ok(manifests.some((file) => read(`${STATIC}/${file}`).includes('"/p/:path*"')));
    for (const file of manifests) {
      assert.deepEqual(inStatic(file), [], file);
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
      assert.deepEqual(found.get(file)!.filter((what) => /^(text|table): /.test(what)), [], file);
    }
    for (const file of list('public').filter((name) => /\.\w+$/.test(name))) {
      assert.deepEqual(says(read(`public/${file}`)), [], file);
    }
  });

  it('would find them where they are', () => {
    const { en, es } = MESSAGES_STRINGS;
    for (const text of ['"/p/messages/"', '\'Mensajes\'', '`Portfolio`', '<path d="m4 7 8 6 8-6"/>', `x ${en['messages.noMatch']} x`, `x ${es['messages.search']} x`, 't("messages.sent")', `{"x.a":"${en['messages.state']}"}`, `<b>${es['messages.failed']}</b>`, '"7 days"', 'x="Pending"', '`Showing the latest ${n} of ${all} messages.`']) {
      assert.ok(says(text).length > 0, text);
    }
    assert.deepEqual(says('"in the last 7 days",d[d.Pending=1]="Pending"'), []);
  });

  // Written by hand on purpose. Once a public text or a name in the code has one of these words, it is
  // looked for less strictly: this fails then, for somebody to see it first
  it('would find the words of the messages however they are written', () => {
    const coded = (text: string, before: string, digits: number, after = '') => [...text].map((c) => before + c.charCodeAt(0).toString(16).padStart(digits, '0') + after).join('');
    for (const text of ['Messages', 'Mensajes', 'Portfolio', '/p/messages/', 'contact_messages']) {
      const [start, end] = [text.slice(0, 3), text.slice(3)];
      for (const form of [text, `x${text.toUpperCase()}x`, coded(text, '\\u', 4), coded(text, '\\\\u', 4), coded(text, '\\x', 2), coded(text, '&#x', 2, ';'), coded(text, '%', 2), `"${start}"+"${end}"`, `${start}<!-- -->${end}`]) {
        assert.ok(says(form).length > 0, form);
      }
    }
    for (const file of FRAMEWORK) {
      assert.doesNotMatch(read(`${STATIC}/${file}`).replaceAll('nextjs.org/docs/messages/', ''), /messages|mensajes|portfolio/i, file);
    }
  });

  // Its name may be that of something public, and the rest of the panel is still found. The rare words are
  // ones that no product has: those of groceries/prices.json are public too
  it('would not take for a leak the common name of a later panel', () => {
    const entry = (en: string, es: string, name: string) => ({ title: { en, es }, path: `/p/${name}/`, icon: '<path d="M1 2 3 4"/>' });
    const later = searcher({
      menu: [{ title: { en: 'Home', es: 'Casa' }, entries: [entry('Settings', 'Ajustes', 'settings'), entry('Home', 'Inicio', 'home'), entry('Zephyrs', 'Ízaros', 'zephyrs')] }],
      texts: [{ 'home.title': 'What the house uses' }],
      tables: ['history'],
    });
    for (const file of pages()) {
      assert.deepEqual(later.says(read(`${APP}/${file}`)), [], file);
    }
    for (const file of assets(pages())) {
      assert.deepEqual(later.inStatic(file), [], file);
    }
    for (const text of ['"/p/settings/"', '["p","home"]', '"%2Fp%2Fhome%2F"', '"Home"', '>Inicio<', 'the zephyrs of today', 'los ízaros', 'd="M1 2 3 4"', 't("home.title")', 'What the house uses', '.from("history")']) {
      assert.ok(later.says(text).length > 0, text);
    }
  });
});
