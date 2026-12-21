import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveSettings, SETTINGS, settingsInitScript, type Source } from './settings.ts';
import { STRINGS } from './strings.ts';

const source = (extra: Partial<Source> = {}): Source => ({ language: 'en-US', cookie: '', search: '', local: null, session: null, ...extra });

describe('resolveSettings', () => {
  it('starts from the defaults, with the language of the browser', () => {
    assert.deepEqual(resolveSettings(SETTINGS, source()).settings, { lang: 'en', theme: 'cool', mode: 'auto', menu: 'side', width: 'full' });
    assert.equal(resolveSettings(SETTINGS, source({ language: 'es-ES' })).settings.lang, 'es');
  });

  it('keeps what was saved, only the valid values', () => {
    const local = JSON.stringify({ theme: 'warm', mode: 'purple', width: 'narrow', other: 1 });
    const { settings } = resolveSettings(SETTINGS, source({ local }));
    assert.equal(settings.theme, 'warm');
    assert.equal(settings.mode, 'auto');
    assert.equal(settings.width, 'narrow');
  });

  it('lets the cookies of the domain win over what was saved', () => {
    const local = JSON.stringify({ lang: 'en', mode: 'light' });
    const cookie = 'a=1; moilolon-lang=es; moilolon-theme=dark';
    const { settings, stored } = resolveSettings(SETTINGS, source({ local, cookie }));
    assert.equal(settings.lang, 'es');
    assert.equal(settings.mode, 'dark');
    assert.deepEqual(stored, { lang: 'es', mode: 'dark' });
  });

  it('lets a frame fix its own settings, and keeps them for its next pages', () => {
    const local = JSON.stringify({ mode: 'light' });
    const first = resolveSettings(SETTINGS, source({ local, search: '?embed=1&lang=es&mode=dark&width=narrow&x=1' }));
    assert.equal(first.embed.embed, true);
    assert.equal(first.persistEmbed, true);
    assert.deepEqual([first.settings.lang, first.settings.mode, first.settings.width], ['es', 'dark', 'narrow']);

    const next = resolveSettings(SETTINGS, source({ local, session: JSON.stringify(first.embed) }));
    assert.equal(next.persistEmbed, false);
    assert.deepEqual([next.settings.lang, next.settings.mode], ['es', 'dark']);

    // ?embed=0 undoes it
    const off = resolveSettings(SETTINGS, source({ local, search: '?embed=0&mode=dark', session: JSON.stringify(first.embed) }));
    assert.equal(off.embed.embed, false);
    assert.equal(off.settings.mode, 'light');
  });

  it('survives a broken storage', () => {
    const { settings } = resolveSettings(SETTINGS, source({ local: '{nope', session: '{nope' }));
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

describe('the texts', () => {
  it('have the same keys in English and Spanish', () => {
    assert.deepEqual(Object.keys(STRINGS.es).sort(), Object.keys(STRINGS.en).sort());
  });
});
