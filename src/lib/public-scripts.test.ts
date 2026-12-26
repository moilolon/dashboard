import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import ts from 'typescript';
import { PUBLIC_MENU } from './menu-markup.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import { panelOf, PRIVATE_MENU, ROLES } from './private-menu.ts';
import { APP, assertNone, COMMON, list, type Panels, PRIVATE_TEXTS, read, searcher, SHOWN, skip, STATIC, TEXT_FILES } from './private-words.ts';
import { STRINGS } from './strings.ts';

// Nothing of a private entry may reach a visitor without a session: this reads what the build made
// for everybody, and looks in it for what private-menu.ts (the roles too) and the texts of the private
// panels say, and for the tables they read. private-words.ts says which words those are and how each is
// looked for.
const { says, inPage, inStatic } = searcher();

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

/** The words of COMMON that hide nothing today: no public file has them. One left behind would hide a later leak. */
function unused(common: typeof COMMON, menu: Panels['menu'] = PRIVATE_MENU, roles: Panels['roles'] = ROLES) {
  const { says, inStatic } = searcher({ menu, texts: [], tables: [], roles, common: {} });
  const files = [...assets(pages()), ...list(STATIC).filter((file) => /manifest/i.test(file))];
  const found = new Set([...pages().flatMap((file) => says(read(`${APP}/${file}`))), ...files.flatMap((file) => inStatic(file).map(({ what }) => what))].map((what) => what.replace(/^\w+: /, '').toLowerCase()));
  return Object.keys(common).filter((word) => !found.has(word));
}

/** The texts that the code of a page writes by hand, but for the ways that CLAUDE.md lists as limits. */
function writtenByHand(code: string) {
  const SAID = /^(title|alt|placeholder|label|content|aria-\w*(label|description|text))$/;
  const { AmpersandAmpersandToken, BarBarToken, QuestionQuestionToken, PlusToken } = ts.SyntaxKind;
  const found: string[] = [];
  const visit = (node: ts.Node, said: boolean) => {
    if (ts.isJsxText(node) || (said && (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)))) {
      found.push(...(/\p{L}{2}/u.test(node.text) ? [node.text.trim()] : []));
    }
    if (ts.isBinaryExpression(node)) {
      // Of `n > 0 && 'Open'` only the right side is shown, and of `a === 'b'` none
      const { kind } = node.operatorToken;
      visit(node.left, said && (kind === PlusToken || kind === BarBarToken || kind === QuestionQuestionToken));
      visit(node.right, said && (kind === PlusToken || kind === BarBarToken || kind === QuestionQuestionToken || kind === AmpersandAmpersandToken));
      return;
    }
    // What is inside an element or in an attribute that is read, but for the keys and the conditions
    const inside = ts.isJsxAttribute(node) ? SAID.test(node.name.getText()) : ts.isJsxExpression(node) ? said || !ts.isJsxAttribute(node.parent) : said && !ts.isCallExpression(node) && !ts.isElementAccessExpression(node) && !ts.isJsxOpeningLikeElement(node);
    ts.forEachChild(node, (child) => visit(child, inside));
  };
  visit(ts.createSourceFile('page.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), false);
  return found.filter((text) => text !== 'UTC');
}

/** Whether the page that a file exports starts with its gate, awaited: `const { role } = await enterPanel(…)`. */
function startsWithGate(code: string) {
  const page = ts.createSourceFile('page.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX).statements
    .find((node) => ts.isFunctionDeclaration(node) && !!node.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.DefaultKeyword)) as ts.FunctionDeclaration | undefined;
  return /^const \{ role \} = await enterPanel\(/.test(page?.body?.statements.at(0)?.getText() ?? '');
}

describe('the private panels', () => {
  const folders = list('src/app/p').filter((file) => file.endsWith('/page.tsx'));

  it('have a page each, and any other page under /p/ is of one of them', () => {
    const paths = folders.map((file) => `/p/${file.replace('page.tsx', '')}`);
    assert.deepEqual(PRIVATE_MENU.flatMap((group) => group.entries.map((entry) => entry.path)).filter((path) => !paths.includes(path)), [], 'these entries have no page');
    paths.forEach((path) => panelOf(path));
  });

  // The proxy is not the gate, and a page under the one of a panel is in no list
  it('start every page with its gate', () => {
    assert.deepEqual(folders.filter((file) => !startsWithGate(read(`src/app/p/${file}`))), [], 'these pages do not start with const { role } = await enterPanel(PATH)');
  });

  it('would find a page that does not start with its gate, whatever its parameters', () => {
    const gate = 'const { role } = await enterPanel(PATH);';
    for (const params of ['', 'props: Props', '{ params }: { params: Promise<{ year: string }> }']) {
      const page = (body: string) => `async function Other() { ${gate} }\nexport default async function Page(${params}) {\n${body}\n}`;
      assert.ok(startsWithGate(page(`// First\n${gate}\nreturn role;`)), params);
      for (const body of ['return null;', `// ${gate}\nreturn null;`, `const read = await readAll();\n${gate}`, gate.replace('await ', ''), `if (open) { ${gate} }`]) {
        assert.ok(!startsWithGate(page(body)), `${params}: ${body}`);
      }
    }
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
    for (const file of list('src/app/p').filter((name) => name.endsWith('.tsx'))) {
      assert.deepEqual(writtenByHand(read(`src/app/p/${file}`)), [], `src/app/p/${file} writes these texts by hand: put them in the src/lib/*-strings.ts of the panel`);
    }
  });

  it('would find a text written by hand, and would not take for one what is not shown', () => {
    const page = (inside: string) => `export default function Page() { return <main>${inside}</main>; }`;
    for (const inside of ['<p>Only us</p>', '<p>{n ? \'Only us\' : t(\'a.b\')}</p>', '<p>{`Only us ${n}`}</p>', '<p>{n > 0 && \'Only us\'}</p>', '<p>{n ?? \'Only us\'}</p>', '<p>{n || \'Only us\'}</p>', '<p>{\'Only us \' + n}</p>', '<p>{n + \' Only us\'}</p>', '<img alt="Only us"/>', '<i aria-label={n && \'Only us\'}/>']) {
      assert.deepEqual(writtenByHand(page(inside)), ['Only us'], inside);
    }
    assert.deepEqual(writtenByHand(page('<p className={n && \'open\'} id="only-us">{t(\'only.us\')} · {all[\'only.us\']} {n === \'open\' && m} {n === \'open\' ? m : n} {(n ? \'open\' : \'\') && m} {n} UTC</p>')), []);
  });

  // Whatever the key. What a public page shows is only known with a build
  it('have none of their texts in strings.ts, but for the short ones that a public page shows', { skip }, () => {
    const texts = PRIVATE_TEXTS.flatMap((all) => Object.values(all)).filter((text) => !SHOWN.includes(text) && COMMON[text.toLowerCase()] !== 'never');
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
      assertNone(inPage(read(`${APP}/${file}`)), file);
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
    const scripts = files.filter((file) => file.endsWith('.js') && found.get(file)!.some(({ what }) => what.startsWith('key: ')));
    assert.ok(scripts.length > 0);
    assert.deepEqual(scripts.filter((file) => reached.includes(file)), []);
    for (const file of files) {
      assertNone(found.get(file)!.filter(({ what }) => /^(text|table|role): /.test(what)), file);
    }
    for (const file of list('public').filter((name) => /\.\w+$/.test(name))) {
      assertNone(inPage(read(`public/${file}`)), file);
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

  // In no file at all: not even in the script of a private page, which whoever has its address can download
  it('says the name and the label of no role, in any file', () => {
    const roles = Object.entries(ROLES).flatMap(([role, label]) => [role, ...Object.values(label)]);
    const { inPage, inStatic } = searcher({ menu: [], texts: [], tables: [], roles: ROLES, common: COMMON });
    assert.ok(['owner', 'Owner', 'Propietario'].every((text) => roles.includes(text) && inPage(`"${text}"`).length > 0));
    for (const file of pages()) {
      assertNone(inPage(read(`${APP}/${file}`)), file);
    }
    for (const file of list(STATIC).filter((name) => /\.\w+$/.test(name))) {
      assertNone(inStatic(file), file);
    }
  });

  it('would find a role however it is written, but in a longer name that starts with it', () => {
    const later = searcher({ ...LATER, common: {} });
    for (const [search, name, label] of [[searcher().saysInScript, 'owner', 'Propietario'], [later.saysInScript, 'family', 'Familia']] as const) {
      const [first, rest] = [name[0].toUpperCase() + name.slice(1), name.slice(1)];
      for (const text of [`{${name}:1}`, `{"${name}":1}`, `["${name}"]`, `role==="${name}"`, `role===\`${name}\``, `"${first}"`, `>${first}<`, `is${first}(a)`, `{is${first}:1}`, `"menu.${name}"`, `_${name}`, name.toUpperCase(), `"${name[0]}"+"${rest}"`]) {
        assert.ok(search(text).includes(`role: ${name}`), text);
      }
      for (const text of [`"${label}"`, `{es:'${label}'}`, `the ${label.toLowerCase()} of`]) {
        assert.ok(search(text).includes(`role: ${label}`), text);
      }
      // The limit: what React and Next say (`ownerDocument`, `ownerStack`) is written so
      for (const text of [`a.${name}Document`, `{${name}Stack:g}`, `${name}s`, `down${name}`]) {
        assert.deepEqual(search(text).filter((what) => what.startsWith('role: ')), [], text);
      }
    }
    // In a page, also there
    assert.ok(says('a.ownerDocument').includes('role: owner') && later.says('familyStack').includes('role: family'));
  });

  it('has in COMMON only words of the private panels and of the roles', () => {
    const words = PRIVATE_MENU.flatMap((group) => [group, ...group.entries]).flatMap(({ title }) => Object.values(title)).concat(PRIVATE_MENU.flatMap((group) => group.entries.map((entry) => entry.path.split('/').at(-2)!)), Object.entries(ROLES).flatMap(([role, label]) => [role, ...Object.values(label)]));
    assert.deepEqual(Object.keys(COMMON).filter((word) => !words.some((text) => text.toLowerCase() === word)), [], 'no private panel nor role has these names: take them out of COMMON');
  });

  it('has in COMMON no word that nothing public has', () => {
    assert.deepEqual(unused(COMMON), [], 'no public file has these words any more: take them out of COMMON, or a later leak of them would not be seen');
  });

  // A later panel with common names, and another one with a name that is only its own
  const entry = (en: string, es: string, name: string) => ({ title: { en, es }, path: `/p/${name}/`, icon: '<path d="M1 2 3 4"/>' });
  const LATER = {
    menu: [{ title: { en: 'Home', es: 'Casa' }, entries: [entry('Settings', 'Ajustes', 'settings'), entry('Zephyrs', 'Ízaros', 'zephyrs')] }],
    texts: [{ 'house.title': 'What the house uses' }],
    tables: ['history', 'boiler_readings'],
    roles: { family: { en: 'Family', es: 'Familia' } },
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
    // Where it is tells a leak from a common word
    assert.throws(() => assertNone(searcher({ ...LATER, common: {} }).inPage(`${'x'.repeat(90)}35:"End",36:"Home",\n37:"ArrowLeft"${'x'.repeat(90)}`), 'index.html'), /index\.html[^]*title: Home {3}in {3}…x{1,40}35:"End",36:"Home", 37:"ArrowLeft"x{1,40}…\n[^]*write it in COMMON[^]*the owner's yes/);
  });

  // n8n writes them with no review: main must not turn red for one
  it('would not take a product for a leak, and would find its words anywhere else', () => {
    const { name } = Object.values(JSON.parse(read('groceries/prices.json')).products as Record<string, { name: string }>)[0];
    const { says } = searcher({ ...LATER, menu: [{ title: { en: 'Zzz', es: 'Zzz' }, entries: [entry(name, name, 'zzz')] }], common: {} });
    assert.deepEqual(says(read(`${APP}/groceries/prices.json.body`)), []);
    for (const text of [`"Open ${name} now"`, `"Open ${name}"`]) {
      assert.ok(says(text).includes(`title: ${name}`), text);
    }
    // As in the page, and in the data that the page carries
    const [first] = name.split(' ');
    const panel = searcher({ ...LATER, menu: [{ title: { en: 'Zzz', es: 'Zzz' }, entries: [entry(first, first, 'zzz')] }], common: {} });
    const inData = (text: string) => `"<b>${text}</b>",\\"\\u003cb\\u003e${text}\\u003c/b\\u003e now\\"`;
    assert.deepEqual(panel.says(inData(name)), []);
    assert.deepEqual(panel.says(inData(`${first} of the house`)), [`title: ${first}`]);
  });

  it('would not take for a leak a common name that is in COMMON, and would find the rest of its panel', () => {
    const later = searcher({ ...LATER, common: { home: 'alone', casa: 'alone', settings: 'never', ajustes: 'never', family: 'alone' } });
    // The data of a page of Next has `fontFamily`
    for (const file of pages()) {
      assertNone(later.inPage(read(`${APP}/${file}`)), file);
    }
    // Next names a key of the keyboard «Home»
    for (const file of assets(pages())) {
      assert.deepEqual(later.inStatic(file).filter(({ what }) => what !== 'title: Home'), [], file);
    }
    for (const text of ['"/p/settings/"', '["p","settings"]', '"%2Fp%2Fsettings%2F"', '"Home"', '>Home<', 'the zephyrs of today', 'd="M1 2 3 4"', 't("house.title")', 'What the house uses', '.from("history")', '"boiler_readings"', '"family"', '>Family<', 'the familia of today']) {
      assert.ok(later.says(text).length > 0, text);
    }
    assert.deepEqual(later.says('{home:1} "Settings" "settings"'), []);
  });

  it('would not look for a text of the panel that is only a word with `never` in COMMON', () => {
    const texts = [{ 'house.title': 'Home', 'house.detail': 'Home of the boiler' }];
    const found = (common: typeof COMMON) => searcher({ ...LATER, texts, common }).says('36:"Home"');
    assert.deepEqual(found({ home: 'never' }), []);
    assert.deepEqual(found({ home: 'alone' }), ['title: Home', 'text: Home']);
    assert.deepEqual(searcher({ ...LATER, texts, common: { home: 'never' } }).says('"Home of the boiler"'), ['text: Home of the boiler']);
  });

  it('would find a word of COMMON that is no longer needed', () => {
    assert.deepEqual(unused({ settings: 'never', zephyrs: 'never', family: 'alone', familia: 'alone' }, LATER.menu, LATER.roles), ['zephyrs', 'familia']);
  });

  it('would find a name of code that starts with a private word', () => {
    const later = searcher({ ...LATER, common: {} });
    for (const [search, text, what] of [[searcher().saysInScript, '{messagesOpen:1}', 'title: Messages'], [later.saysInScript, '{zephyrsOpen:1}', 'title: Zephyrs'], [later.saysInScript, '"ZephyrsPanel"', 'title: Zephyrs']] as const) {
      assert.ok(search(text).includes(what), text);
    }
    assert.deepEqual(later.saysInScript('{zephyrsopen:1,Zephyrsopen:1}'), []);
  });
});
