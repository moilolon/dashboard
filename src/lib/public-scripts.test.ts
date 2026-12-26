import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { PUBLIC_MENU } from './menu-markup.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import { PRIVATE_MENU } from './private-menu.ts';
import { STRINGS } from './strings.ts';

// Nothing of a private entry may reach a visitor without a session: this reads what the build made
// for everybody, and looks in it for what private-menu.ts and the texts of the private panels say.
// Everything it looks for comes from those files, so a new private panel is looked for too.
const APP = '.next/server/app';
const STATIC = '.next/static';
const skip = existsSync('.next/BUILD_ID') ? false : 'no build in .next: run `npm run build` first';

const list = (folder: string) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'));
const read = (file: string) => readFileSync(file, 'utf8');
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The texts of the private panels: every <panel>-strings.ts. A test below checks that each private
// page takes its texts from one of them.
const TEXT_FILES = list('src/lib').filter((file) => /^[\w-]+-strings\.ts$/.test(file));
const PRIVATE_TEXTS: Record<string, string>[] = (await Promise.all(TEXT_FILES.map((file) => import(`./${file}`))))
  .flatMap((file) => Object.values(file)).flatMap((texts) => Object.values(texts as object));

/** The source of the public pages: their files in src/app and all that those import. */
function publicSource() {
  const seen = new Map<string, string>();
  const follow = (file: string) => {
    if (seen.has(file)) {
      return;
    }
    seen.set(file, read(file));
    for (const [, name] of seen.get(file)!.matchAll(/(?:from|import) '([@.][^']*)'/g)) {
      const base = name.startsWith('@/') ? join('src', name.slice(2)) : join(dirname(file), name);
      const found = ['', '.ts', '.tsx'].map((end) => base + end).find((path) => /\.tsx?$/.test(path) && existsSync(path));
      if (found) {
        follow(found);
      }
    }
  };
  list('src/app').filter((file) => /\.tsx?$/.test(file) && !file.startsWith('p/')).forEach((file) => follow(join('src/app', file)));
  seen.delete(join('src/lib/strings.ts'));
  return [...seen.values()].join('\n');
}

// The texts of strings.ts whose key the public pages name
const source = publicSource();
const NAMED = [STRINGS.en, STRINGS.es].flatMap((texts) => Object.entries(texts))
  .flatMap(([key, text]) => (typeof text === 'string' && [`'${key}'`, `"${key}"`].some((name) => source.includes(name)) ? [text] : []));

/** What can be read in some markup: the text of its elements, and that of the attributes that say something. */
function readable(html: string) {
  const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  return [/>([^<]+)</g, /\s(?:aria-label|placeholder|title|alt|data-es|data-es-placeholder)="([^"]*)"/g]
    .flatMap((piece) => [...markup.matchAll(piece)].map(([, text]) => text.trim()));
}

/** Runs the script of a page on a stand-in of it, and notes what the script writes there. */
async function draw(run: (leaving: AbortSignal) => unknown, markup: string, lang: string, note: (text: string) => void) {
  const element = (dataset: Record<string, string> = {}): object => {
    const children: Record<string, object> = {};
    return {
      dataset,
      value: '',
      selectedIndex: 0,
      clientWidth: 600,
      classList: { toggle() {}, add() {}, remove() {} },
      set textContent(text: string) {
        note(text);
      },
      set innerHTML(html: string) {
        readable(`>${html}<`).forEach(note);
      },
      setAttribute: (_name: string, text: string) => note(text),
      querySelector: (selector: string) => (children[selector] ??= element()),
      querySelectorAll: () => [],
      addEventListener() {},
    };
  };
  const ids: Record<string, object> = {};
  const clicks: ((event: unknown) => void)[] = [];
  // The elements with a data-* attribute, as the build wrote them
  const having = (attribute: string) => [...markup.matchAll(new RegExp(`\\s${attribute}="([^"]*)"`, 'g'))]
    .map(([, value]) => element({ [attribute.slice(5).replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())]: value }));
  const globals = {
    document: {
      documentElement: { dataset: {} },
      cookie: `moilolon-lang=${lang}`,
      head: {},
      set title(text: string) {
        note(text);
      },
      getElementById: (id: string) => (ids[id] ??= element()),
      querySelector: () => null,
      querySelectorAll: (selector: string) => having(selector.match(/^\[(data-[\w-]+)\]$/)?.[1] ?? 'data-none'),
      addEventListener: (type: string, listener: (event: unknown) => void) => type === 'click' && clicks.push(listener),
    },
    window: { innerWidth: 1200, addEventListener() {} },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    navigator: { language: lang },
    location: { search: '' },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
    history: { state: null, replaceState() {} },
    fetch: async () => new Response(read('groceries/prices.json')),
  };
  const before = Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  const leaving = new AbortController();
  try {
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    await run(leaving.signal);
    // Every table is opened and closed
    const buttons = having('data-table');
    for (const button of [...buttons, ...buttons]) {
      clicks.forEach((click) => click({ target: { closest: (selector: string) => (selector === 'button[data-table]' ? button : null) } }));
    }
  } finally {
    leaving.abort();
    for (const [name, descriptor] of before) {
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        Reflect.deleteProperty(globalThis, name);
      }
    }
  }
}

/** What can be read in the public pages: what the build wrote, and what the script that each boot.tsx starts draws, in both languages. */
async function onScreen() {
  const texts = new Set<string>();
  const note = (text: string) => texts.add(text);
  for (const boot of list('src/app').filter((file) => file.endsWith('boot.tsx') && !file.startsWith('p/'))) {
    const [, start, script] = read(`src/app/${boot}`).match(/import \{ (start\w+) \} from '@\/lib\/([\w-]+)'/)!;
    const markup = read(`${APP}/${dirname(boot) === '.' ? 'index' : dirname(boot)}.html`);
    readable(markup).forEach(note);
    const run = (await import(`./${script}.ts`))[start];
    for (const lang of ['en', 'es']) {
      await draw(run, markup, lang, note);
    }
  }
  return texts;
}

// The texts that a public page really shows. A panel may say the same («Show table»), and finding
// those words gives nothing away. It is not enough for a text to be in strings.ts, nor for its key to
// be named: a private one put there by mistake is what this looks for. Nor is it enough to be in a
// page: one written there by hand is a leak too.
const seen = skip ? new Set<string>() : await onScreen();
const SHOWN = NAMED.filter((text) => seen.has(text));

/** What must not be found, by what it is. */
function forbidden() {
  const found = new Map<string, RegExp>();
  for (const { title, entries } of PRIVATE_MENU) {
    // A private entry may go in a public group, whose name says nothing of it
    const shared = PUBLIC_MENU.some((group) => group.title.en === title.en && group.title.es === title.es);
    for (const word of [...(shared ? [] : [title]), ...entries.map((entry) => entry.title)].flatMap((words) => Object.values(words))) {
      // Never let through, whatever the public pages say
      found.set(`title: ${word}`, new RegExp(`\\b${escaped(word)}\\b`, 'i'));
    }
    for (const { path, icon } of entries) {
      const name = path.split('/').at(-2)!;
      found.set(`address: ${name}`, new RegExp(`\\b${escaped(name)}\\b`, 'i'));
      for (const [shape] of icon.matchAll(/<[^>]+>/g)) {
        found.set(`icon: ${shape}`, new RegExp(escaped(shape.match(/ d="([^"]+)"/)?.[1] ?? shape)));
      }
    }
  }
  for (const [key, value] of PRIVATE_TEXTS.flatMap((texts) => Object.entries(texts))) {
    found.set(`key: ${key}`, new RegExp(escaped(key)));
    if (SHOWN.includes(value)) {
      continue;
    }
    // One word alone («Failed»), or a few that are part of a public text («7 days»), are looked for as
    // a whole text: between quotes or tags
    const whole = !/\s/.test(value) || NAMED.some((text) => text.includes(value));
    found.set(`text: ${value}`, new RegExp(whole ? `["'\`>]\\s*${escaped(value)}\\s*["'\`<\\\\]` : escaped(value)));
  }
  return found;
}
const FORBIDDEN = [...forbidden()];

// What is not the site's: the errors of Next have links to its documentation, under /docs/messages/,
// and its code has the names of enums (`e[e.Pending=1]="Pending"`)
const own = (text: string) => text.replaceAll('nextjs.org/docs/messages/', '').replace(/\.(\w+)=\d+\]="\1"/g, '');
const says = (text: string) => {
  const mine = own(text);
  return FORBIDDEN.filter(([, pattern]) => pattern.test(mine)).map(([what]) => what);
};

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
      assert.deepEqual(says(read(`${STATIC}/${file}`)), [], file);
    }
  });

  // No page names them, but anybody can ask for them. One says what src/proxy.ts covers
  it('says nothing of a private entry in the manifests', () => {
    const manifests = list(STATIC).filter((file) => /manifest/i.test(file));
    assert.ok(manifests.some((file) => read(`${STATIC}/${file}`).includes('"/p/:path*"')));
    for (const file of manifests) {
      assert.deepEqual(says(read(`${STATIC}/${file}`)), [], file);
    }
  });

  // Whoever has the address of the script of a private page can download it. Nothing gives that address
  // without a session, and the script holds no text
  it('has the script of a private page out of reach, and no private text in any file', () => {
    const [files, reached] = [list(STATIC).filter((file) => /\.\w+$/.test(file)), assets(pages())];
    const found = new Map(files.map((file) => [file, says(read(`${STATIC}/${file}`))]));
    const scripts = files.filter((file) => file.endsWith('.js') && found.get(file)!.some((what) => what.startsWith('key: ')));
    assert.ok(scripts.length > 0);
    assert.deepEqual(scripts.filter((file) => reached.includes(file)), []);
    for (const file of files) {
      assert.deepEqual(found.get(file)!.filter((what) => what.startsWith('text: ')), [], file);
    }
    for (const file of list('public').filter((name) => /\.\w+$/.test(name))) {
      assert.deepEqual(says(read(`public/${file}`)), [], file);
    }
  });

  it('would find them where they are', () => {
    const { en, es } = MESSAGES_STRINGS;
    for (const text of ['"/p/messages/"', '\'Mensajes\'', '`Portfolio`', '<path d="m4 7 8 6 8-6"/>', `x ${en['messages.noMatch']} x`, `x ${es['messages.search']} x`, 't("messages.sent")', `{"x.a":"${en['messages.state']}"}`, `<b>${es['messages.failed']}</b>`, '"7 days"', 'x="Pending"']) {
      assert.ok(says(text).length > 0, text);
    }
    assert.deepEqual(says('"in the last 7 days",d[d.Pending=1]="Pending"'), []);
  });
});
