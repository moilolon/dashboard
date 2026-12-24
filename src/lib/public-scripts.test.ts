import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { PUBLIC_MENU } from './menu-markup.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import { PRIVATE_MENU } from './private-menu.ts';

// Nothing of a private entry may reach a visitor without a session: this reads what the build made
// for everybody, and looks in it for what private-menu.ts and the texts of a private panel say. The
// words come from those files, so a new private entry is looked for too.
const APP = '.next/server/app';
const STATIC = '.next/static';
const skip = existsSync('.next/BUILD_ID') ? false : 'no build in .next: run `npm run build` first';

// The panels whose texts the server sends. A new one with a file of texts goes here.
const PRIVATE_TEXTS = [MESSAGES_STRINGS];

// What a private panel says with the same words as a public one, so finding it gives nothing away. It is
// written here by hand: taken from strings.ts, a private text put there by mistake would pass as public.
const SHARED = ['Week of', 'Semana del', 'Show table', 'Ver tabla', 'Hide table', 'Ocultar tabla', '7 days', '7 días', '30 days', '30 días'];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What must not be found, by what it is. */
function forbidden() {
  const found = new Map<string, RegExp>();
  for (const { title, entries } of PRIVATE_MENU) {
    for (const word of [title, ...entries.map((entry) => entry.title)].flatMap((words) => Object.values(words))) {
      if (!SHARED.includes(word)) {
        found.set(`title: ${word}`, new RegExp(`\\b${escaped(word)}\\b`, 'i'));
      }
    }
    for (const { path, icon } of entries) {
      const name = path.split('/').at(-2)!;
      found.set(`address: ${name}`, new RegExp(`\\b${escaped(name)}\\b`, 'i'));
      for (const [shape] of icon.matchAll(/<[^>]+>/g)) {
        found.set(`icon: ${shape}`, new RegExp(escaped(shape.match(/ d="([^"]+)"/)?.[1] ?? shape)));
      }
    }
  }
  for (const [key, value] of PRIVATE_TEXTS.flatMap((texts) => Object.values(texts)).flatMap((texts) => Object.entries(texts))) {
    found.set(`key: ${key}`, new RegExp(escaped(key)));
    // One word alone («Pending») is in the code of React too: its key is what gives it away
    if (/\s/.test(value) && !SHARED.includes(value)) {
      found.set(`text: ${value}`, new RegExp(escaped(value)));
    }
  }
  return found;
}

// The errors of Next have links to its documentation, under /docs/messages/
const says = (text: string) => [...forbidden()].filter(([, pattern]) => pattern.test(text.replaceAll('nextjs.org/docs/messages/', ''))).map(([what]) => what);

const list = (folder: string) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'));

/** The files the build made for everybody: the public pages, with all that Next keeps of each one. */
const pages = () => list(APP).filter((file) => /\.(html|rsc|body)$/.test(file));

/** The scripts and the styles that those files name, those that the scripts name, and so on. */
function assets(from: string[]) {
  const seen = new Set<string>();
  const follow = (text: string) => {
    for (const [, name] of text.matchAll(/static\/([\w./~-]+\.(?:js|css|map))\b/g)) {
      if (!seen.has(name)) {
        seen.add(name);
        follow(readFileSync(`${STATIC}/${name}`, 'utf8'));
      }
    }
  };
  from.forEach((file) => follow(readFileSync(`${APP}/${file}`, 'utf8')));
  return [...seen];
}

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
      assert.deepEqual(says(readFileSync(`${APP}/${file}`, 'utf8')), [], file);
    }
  });

  it('says nothing of a private entry in a script or a style that a public page brings', () => {
    const files = assets(pages());
    // Those of the menu are among them: the search has something to look in
    assert.ok(files.some((file) => file.endsWith('.js') && readFileSync(`${STATIC}/${file}`, 'utf8').includes('Supermercado')));
    for (const file of files) {
      assert.deepEqual(says(readFileSync(`${STATIC}/${file}`, 'utf8')), [], file);
    }
  });

  // No page names them, but anybody can ask for them. One says what src/proxy.ts covers
  it('says nothing of a private entry in the manifests', () => {
    const manifests = list(STATIC).filter((file) => /manifest/i.test(file));
    assert.ok(manifests.some((file) => readFileSync(`${STATIC}/${file}`, 'utf8').includes('"/p/:path*"')));
    for (const file of manifests) {
      assert.deepEqual(says(readFileSync(`${STATIC}/${file}`, 'utf8')), [], file);
    }
  });

  // Whoever has the address of the script of a private page can download it. Nothing gives that address
  // without a session, and the script holds no text
  it('has the script of a private page out of reach, and with no text', () => {
    const [scripts, reached] = [list(STATIC).filter((file) => file.endsWith('.js')), assets(pages())];
    const own = scripts.filter((file) => says(readFileSync(`${STATIC}/${file}`, 'utf8')).some((what) => what.startsWith('key: ')));
    assert.ok(own.length > 0);
    assert.deepEqual(own.filter((file) => reached.includes(file)), []);
    for (const file of scripts) {
      assert.deepEqual(says(readFileSync(`${STATIC}/${file}`, 'utf8')).filter((what) => what.startsWith('text: ')), [], file);
    }
  });

  it('would find them where they are', () => {
    const { en, es } = MESSAGES_STRINGS;
    for (const text of ['"/p/messages/"', '\'Mensajes\'', '`Portfolio`', '<path d="m4 7 8 6 8-6"/>', `x ${en['messages.noMatch']} x`, `x ${es['messages.search']} x`, 't("messages.sent")']) {
      assert.ok(says(text).length > 0, text);
    }
  });
});
