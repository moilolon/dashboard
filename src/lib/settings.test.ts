import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readCookie, SETTING_COOKIES } from './home.ts';
import { resolveSettings, saveSetting, SETTINGS, settingsInitScript, type Source } from './settings.ts';
import { STRINGS } from './strings.ts';

const source = (extra: Partial<Source> = {}): Source => ({ language: 'en-US', cookie: '', search: '', local: null, session: null, ...extra });
const resolve = (from: Source) => resolveSettings(SETTINGS, from, readCookie, SETTING_COOKIES);

describe('resolveSettings', () => {
  it('starts from the defaults, with the language of the browser', () => {
    assert.deepEqual(resolve(source()).settings, { lang: 'en', theme: 'cool', mode: 'auto', menu: 'side', width: 'full' });
    assert.equal(resolve(source({ language: 'es-ES' })).settings.lang, 'es');
  });

  it('keeps what was saved, only the valid values', () => {
    const local = JSON.stringify({ theme: 'warm', mode: 'purple', width: 'narrow', other: 1 });
    const { settings } = resolve(source({ local }));
    assert.equal(settings.theme, 'warm');
    assert.equal(settings.mode, 'auto');
    assert.equal(settings.width, 'narrow');
  });

  it('lets the cookies of the domain win over what was saved', () => {
    const local = JSON.stringify({ lang: 'en', mode: 'light' });
    const cookie = 'a=1; moilolon-lang=es; moilolon-theme=dark';
    const { settings, stored } = resolve(source({ local, cookie }));
    assert.equal(settings.lang, 'es');
    assert.equal(settings.mode, 'dark');
    assert.deepEqual(stored, { lang: 'es', mode: 'dark' });
  });

  it('lets a frame fix its own settings, and keeps them for its next pages', () => {
    const local = JSON.stringify({ mode: 'light' });
    const first = resolve(source({ local, search: '?embed=1&lang=es&mode=dark&width=narrow&x=1' }));
    assert.equal(first.embed.embed, true);
    assert.equal(first.persistEmbed, true);
    assert.deepEqual([first.settings.lang, first.settings.mode, first.settings.width], ['es', 'dark', 'narrow']);

    const next = resolve(source({ local, session: JSON.stringify(first.embed) }));
    assert.equal(next.persistEmbed, false);
    assert.deepEqual([next.settings.lang, next.settings.mode], ['es', 'dark']);

    // ?embed=0 undoes it
    const off = resolve(source({ local, search: '?embed=0&mode=dark', session: JSON.stringify(first.embed) }));
    assert.equal(off.embed.embed, false);
    assert.equal(off.settings.mode, 'light');
  });

  it('survives a broken storage', () => {
    const { settings } = resolve(source({ local: '{nope', session: '{nope' }));
    assert.equal(settings.theme, 'cool');
  });
});

describe('the script of the head', () => {
  it('sets the settings on <html> with the same logic', () => {
    const root = { dataset: {} as Record<string, string>, lang: '' };
    const session = new Map<string, string>();
    const env = {
      navigator: { language: 'es-ES' },
      document: { documentElement: root, cookie: 'moilolon-theme=dark' },
      location: { search: '?embed=1&theme=warm' },
      localStorage: { getItem: () => JSON.stringify({ width: 'narrow' }) },
      sessionStorage: { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value) },
    };
    new Function(...Object.keys(env), settingsInitScript)(...Object.values(env));
    assert.deepEqual(root.dataset, { lang: 'es', theme: 'warm', mode: 'dark', menu: 'side', width: 'narrow', embed: 'true' });
    assert.equal(root.lang, 'es');
    assert.ok(session.get('embed'));
  });
});

describe('a setting that is saved', () => {
  /** What saving it writes in the cookies, at a host. */
  const saved = (hostname: string, key: Parameters<typeof saveSetting>[0], value: string) => {
    const written: string[] = [];
    const env = {
      navigator: { language: 'en' },
      document: {
        documentElement: { dataset: {} },
        get cookie() {
          return '';
        },
        set cookie(text: string) {
          written.push(text);
        },
      },
      location: { hostname, search: '', reload() {} },
      localStorage: { getItem: () => null, setItem() {} },
      sessionStorage: { getItem: () => null },
      window: { dispatchEvent() {} },
    };
    const before = Object.keys(env).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
    try {
      Object.entries(env).forEach(([name, part]) => Object.defineProperty(globalThis, name, { value: part, configurable: true }));
      saveSetting(key, value);
    } finally {
      before.forEach(([name, was]) => (was ? Object.defineProperty(globalThis, name, was) : Reflect.deleteProperty(globalThis, name)));
    }
    return written;
  };

  it('goes to the cookie of the domain when it is the language or the mode, and leaves it with the automatic one', () => {
    const here = 'dashboard.moilolon.com';
    assert.deepEqual(saved(here, 'lang', 'es'), ['moilolon-lang=es; domain=.moilolon.com; path=/; max-age=31536000; samesite=lax; secure']);
    assert.deepEqual(saved(here, 'mode', 'dark'), ['moilolon-theme=dark; domain=.moilolon.com; path=/; max-age=31536000; samesite=lax; secure']);
    assert.deepEqual(saved(here, 'mode', 'auto'), ['moilolon-theme=; domain=.moilolon.com; path=/; max-age=0; samesite=lax; secure']);
    assert.deepEqual(saved(here, 'width', 'narrow'), []);
  });

  it('writes no cookie at another host', () => {
    for (const host of ['localhost', 'dashboard.vercel.app', 'not-moilolon.com', 'moilolon.com.example']) {
      assert.deepEqual(saved(host, 'mode', 'dark'), [], host);
    }
  });
});

describe('the texts', () => {
  it('have the same keys in English and Spanish', () => {
    assert.deepEqual(Object.keys(STRINGS.es).sort(), Object.keys(STRINGS.en).sort());
  });
});
