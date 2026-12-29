// For the tests that look for private words in what is built or served: which words those are, and how
// each one is looked for. They come from the catalogue (the roles too), the texts of the private panels
// and the tables that are read, so a new panel or role needs no edit here, unless its name is a common
// word (COMMON). No code of the site imports this file.

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { SETTING_COOKIES } from './home.ts';
import { PUBLIC_MENU, type Words } from './menu-markup.ts';
import { PRIVATE_MENU, ROLES } from './private-menu.ts';
import { STRINGS } from './strings.ts';

/**
 * The titles, groups and addresses of the private panels, and the names and labels of the roles, in small
 * letters, that the site or Next also use for something else. Any other is looked for anywhere. This list
 * is written by hand on purpose: worked out from what the site says, a word that leaked would count as a
 * common one. A word goes in it only with the owner's yes.
 *
 * - `alone`: the title is only looked for as a whole text («Home» between quotes or tags).
 * - `never`: it is not looked for, as a public page says that very text («Settings»). Nor is a text of the
 *   panel that is only that word.
 *
 * Of its address, both leave the whole of it (`/p/home/`). Its icon, its tables and the rest of its texts
 * are always looked for.
 */
type Common = Record<string, 'alone' | 'never'>;
export const COMMON: Common = {};

export const APP = '.next/server/app';
export const STATIC = '.next/static';
export const skip = existsSync('.next/BUILD_ID') ? false : 'no build in .next: run `npm run build` first';

export const list = (folder: string) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'));
export const read = (file: string) => readFileSync(file, 'utf8');
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The files the build made for everybody: the public pages, with all that Next keeps of each one. */
export const pages = () => list(APP).filter((file) => /\.(html|rsc|body)$/.test(file));

/** The scripts and the styles that some texts name, those that the scripts name, and so on. */
function named(texts: string[]) {
  const seen = new Set<string>();
  const follow = (text: string) => {
    for (const [, name] of text.matchAll(/static\/([\w./~-]+\.(?:js|css|map))\b/g)) {
      if (!seen.has(name)) {
        seen.add(name);
        follow(read(`${STATIC}/${name}`));
      }
    }
  };
  texts.forEach(follow);
  return [...seen];
}

/** The same, of the files of some pages. */
export const assets = (from: string[]) => named(from.map((file) => read(`${APP}/${file}`)));

/**
 * The scripts and the styles that only the private page at `path` brings, and no public one: as Next notes
 * them for its server, in a script that nobody is served.
 */
export function privateAssets(path: string) {
  const noted: { __RSC_MANIFEST?: Record<string, { entryJSFiles: object; entryCSSFiles: object }> } = {};
  runInNewContext(read(`${APP}${path}page_client-reference-manifest.js`), noted);
  const { entryJSFiles, entryCSSFiles } = noted.__RSC_MANIFEST![`${path}page`];
  const everybody = assets(pages());
  return named([JSON.stringify([entryJSFiles, entryCSSFiles])]).filter((file) => !everybody.includes(file));
}

// The texts of the private panels: every <panel>-strings.ts. public-scripts.test.ts checks that each
// private page takes its texts from one of them
export const TEXT_FILES = list('src/lib').filter((file) => /^[\w-]+-strings\.ts$/.test(file));
export const PRIVATE_TEXTS: Record<string, string>[] = (await Promise.all(TEXT_FILES.map((file) => import(`./${file}`))))
  .flatMap((file) => Object.values(file)).flatMap((texts) => Object.values(texts as object));

/** The tables and the functions of the database that the site names: only its private panels read any. */
export const TABLES = [...new Set(list('src').filter((file) => /(?<!\.test)\.tsx?$/.test(file))
  .flatMap((file) => [...read(`src/${file}`).matchAll(/(?<!\bArray)\.(?:from|rpc)\(\s*['"`]([\w.]+)['"`]/g)].map(([, name]) => name)))];

/** The source of the public pages, by file: those in src/app and all that they import. */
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
  return [...seen];
}
const SOURCE = publicSource();

// The texts of strings.ts whose key the public pages name
const NAMED = [STRINGS.en, STRINGS.es].flatMap((texts) => Object.entries(texts))
  .flatMap(([key, text]) => (typeof text === 'string' && SOURCE.some(([, code]) => [`'${key}'`, `"${key}"`].some((name) => code.includes(name))) ? [text] : []));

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
      cookie: `${SETTING_COOKIES.lang}=${lang}`,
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
// page: one written there by hand is a leak too. And only a text of one or two words may be of both: a
// longer one says something of the panel, and is a leak wherever it is.
const seen = skip ? new Set<string>() : await onScreen();
export const SHOWN = NAMED.filter((text) => seen.has(text) && text.split(/\s+/).length < 3);

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&' };
const char = (code: string, base: number) => (parseInt(code, base) <= 0x10ffff ? String.fromCodePoint(parseInt(code, base)) : '');

/** Some code or markup as it reads: nothing escaped (as HTML, in a script or in an address), and together what was split in two. */
function unescaped(text: string) {
  let [before, now] = ['', text];
  // One thing may be escaped inside another: the data of a page is a text of a script
  for (let i = 0; i < 4 && now !== before; i++) {
    before = now;
    now = now
      .replace(/\\+u\{([\da-f]+)\}|\\+u([\da-f]{4})|\\+x([\da-f]{2})/gi, (_, a, b, c) => char(a ?? b ?? c, 16))
      .replace(/&#x([\da-f]+);/gi, (_, code) => char(code, 16))
      .replace(/&#(\d+);/g, (_, code) => char(code, 10))
      .replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ENTITIES[name])
      .replace(/(?:%[\da-f]{2})+/gi, (all) => {
        try {
          return decodeURIComponent(all);
        } catch {
          return all;
        }
      })
      .replace(/\\+(?=["'`/])/g, '')
      .replaceAll('<!-- -->', '')
      .replace(/(["'`])\s*\+\s*["'`]/g, '');
  }
  return now.normalize('NFC');
}

// What is not the site's: the errors of Next have links to its documentation, under /docs/messages/,
// and its code has the names of enums (`e[e.Pending=1]="Pending"`)
const own = (text: string) => text.replaceAll('nextjs.org/docs/messages/', '').replace(/\.(\w+)=\d+\]="\1"/g, '');
/** What is searched of some text: it as it is written, and as it reads. */
export const readings = (text: string) => own(`${text}\n${unescaped(text)}`);

// With the letters of every language: for \b, «É» is not one. A capital after a small letter starts a
// word too (`openHome`), and one after the word ends it (`homeOpen`, `HomePanel`)
function word(text: string) {
  const [small, capital] = [text[0].toLowerCase(), text[0].toUpperCase()].map((first) => escaped(first + text.slice(1)));
  return new RegExp(`(?i:(?<![\\p{L}\\p{N}])${escaped(text)}(?![\\p{L}\\p{N}]))|(?<=\\p{Ll})${capital}(?!\\p{Ll})|(?<![\\p{L}\\p{N}])(?:${small}|${capital})(?=\\p{Lu})`, 'u');
}
// The name or the label of a role, whole. Not inside a longer name, as `ownerDocument`, which is of every
// browser, and `ownerStack`, of Next, unless it ends it (`isOwner`)
function roleWord(text: string) {
  const capital = escaped(text[0].toUpperCase() + text.slice(1));
  return new RegExp(`(?i:(?<![\\p{L}\\p{N}])${escaped(text)}(?![\\p{L}\\p{N}]))|(?<=\\p{Ll})${capital}(?![\\p{L}\\p{N}])`, 'u');
}
/** A text by itself: between quotes or tags. */
const whole = (text: string) => new RegExp(`["'\`>]\\s*${escaped(text)}\\s*["'\`<\\\\]`);

// What n8n writes of the products (names, categories, images) is public and has no review: a product with
// a private word must not turn main red. Each of those texts, whole, is left out of what is searched. In
// the data of a page the tag before a name is escaped (`\u003cb\u003eName`)
const products = new Set<string>();
JSON.parse(read('groceries/prices.json'), (key, value) => {
  // The keys of the products too (`gadis:3530114`), but not the names of the fields
  [key.includes(':') ? key : '', value].filter((text) => typeof text === 'string' && /\p{L}{3}/u.test(text)).forEach((text) => products.add(text).add(JSON.stringify(text).slice(1, -1)));
  return value;
});
const PRODUCT = new RegExp(`(?<=["'\`>]|\\\\u003e)(?:${[...products].map(escaped).join('|')})(?=["'\`<\\\\])`, 'g');

export interface Panels {
  menu: readonly { title: Words; entries: readonly { path: string; icon: string; title: Words }[] }[];
  texts: readonly Record<string, string>[];
  tables: readonly string[];
  /** The roles, by name, with the label of each. */
  roles: Record<string, Words>;
  common: Common;
}

/** What must not be found, by what it is. In a script a word is looked for as such: the code of the libraries has any of them inside another («files» in `polyfillFiles`). */
function forbidden({ menu, texts, tables, roles, common }: Panels, script: boolean) {
  const found = new Map<string, RegExp>();
  const add = (what: string, text: string, otherwise: RegExp, inScript = word) => {
    const how = common[text.toLowerCase()];
    if (how !== 'never') {
      found.set(`${what}: ${text}`, how ? otherwise : script ? inScript(text) : new RegExp(escaped(text), 'iu'));
    }
  };
  for (const { title, entries } of menu) {
    // A private entry may go in a public group, whose name says nothing of it
    const shared = PUBLIC_MENU.some((group) => group.title.en === title.en && group.title.es === title.es);
    for (const text of [...(shared ? [] : [title]), ...entries.map((entry) => entry.title)].flatMap((words) => Object.values(words))) {
      add('title', text, whole(text));
    }
    for (const { path, icon } of entries) {
      const parts = path.split('/').filter(Boolean);
      // Whole, or in the pieces that the router makes of it (`"p","home"`)
      const address = new RegExp(`(?<![\\w-])${parts.map(escaped).join('["\'`,\\s/]{1,5}')}(?![\\w-])`, 'i');
      found.set(`address: ${path}`, address);
      add('address', parts.at(-1)!, address);
      for (const [shape] of icon.matchAll(/<[^>]+>/g)) {
        found.set(`icon: ${shape}`, new RegExp(escaped(shape.match(/ d="([^"]+)"/)?.[1] ?? shape)));
      }
    }
  }
  for (const text of new Set(Object.entries(roles).flatMap(([role, label]) => [role, ...Object.values(label)]))) {
    add('role', text, whole(text), roleWord);
  }
  // A name of one word («history») is one that any code has: it is looked for where a table is named
  for (const table of tables) {
    const asked = new RegExp(`(?:\\.(?:from|rpc)\\(\\s*["'\`]|/v1/(?:rpc/)?)${escaped(table)}(?!\\w)`);
    if (table.includes('_')) {
      add('table', table, asked);
    } else {
      found.set(`table: ${table}`, asked);
    }
  }
  for (const [key, value] of texts.flatMap((all) => Object.entries(all))) {
    found.set(`key: ${key}`, new RegExp(escaped(key)));
    if (SHOWN.includes(value) || common[value.toLowerCase()] === 'never') {
      continue;
    }
    // One word alone («Failed»), or a few that are part of a public text («7 days»), are looked for as
    // a whole text
    const short = (text: string) => !/\s/.test(text) || NAMED.some((name) => name.includes(text));
    found.set(`text: ${value}`, short(value) ? whole(value) : new RegExp(escaped(value)));
    // Its {placeholders} may be something else by then: what is between them says enough
    for (const piece of value.split(/\{\w+\}/).map((part) => part.trim())) {
      if (piece !== value && piece.split(/\s+/).length > 2 && !short(piece)) {
        found.set(`text: ${piece}`, new RegExp(escaped(piece)));
      }
    }
  }
  return [...found];
}

/** Something private that was found, and what is around it: that tells a leak from a common word. */
interface Find {
  what: string;
  around: string;
}

/** Looks for the private things of some panels, those of the site if not given, in a text or in a file of .next/static. */
export function searcher(panels: Panels = { menu: PRIVATE_MENU, texts: PRIVATE_TEXTS, tables: TABLES, roles: ROLES, common: COMMON }) {
  const [page, script] = [forbidden(panels, false), forbidden(panels, true)];
  const search = (text: string, patterns: typeof page): Find[] => {
    const all = readings(text).replace(PRODUCT, '');
    return patterns.flatMap(([what, pattern]) => {
      const match = pattern.exec(all);
      return match ? [{ what, around: all.slice(Math.max(0, match.index - 40), match.index + match[0].length + 40).replace(/\s+/g, ' ') }] : [];
    });
  };
  return {
    says: (text: string) => search(text, page).map(({ what }) => what),
    saysInScript: (text: string) => search(text, script).map(({ what }) => what),
    inPage: (text: string) => search(text, page),
    inStatic: (file: string) => search(read(`${STATIC}/${file}`), file.endsWith('.js') ? script : page),
  };
}

/** Fails if something private was found in a file, and says where and what to do. */
export function assertNone(found: Find[], file: string) {
  assert.deepEqual(found, [], `${file} is public and has private things in it:
  ${found.map(({ what, around }) => `${what}   in   …${around}…`).join('\n  ')}
If one got there by mistake, it is a leak: take it out of the public pages, or of strings.ts.
If a title, an address or a role is a common word that the site or Next use for something else, write it in COMMON (src/lib/private-words.ts), in small letters: { word: 'alone' }, or 'never' if it still fails (it also covers a text that is only that word). A word goes there only with the owner's yes: it is no longer looked for, and a later leak of it would not be seen.
If it is anything else (a whole address, an icon, a text, a key or a table), change its name in the private panel.
`);
}

/** Whether some HTML says a text: anywhere when it has several words, and by itself when it is only one. */
export const saysText = (html: string, text: string) => (/\s/.test(text) ? new RegExp(escaped(text)) : whole(text)).test(readings(html));
