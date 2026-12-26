// The settings of the visitor: language, theme, mode, menu and width. Where they come from
// (in the order that wins last): the defaults, what was saved in this browser, the cookies of
// the domain and, inside a frame opened with ?embed=1, the address.

import { isOfHome, readCookie, SETTING_COOKIES, sharedCookie } from './home.ts';

export const SETTINGS = {
  lang: ['en', 'es'],
  theme: ['cool', 'warm'],
  mode: ['auto', 'light', 'dark'],
  menu: ['top', 'side'],
  width: ['narrow', 'full'],
};

export type Options = typeof SETTINGS;
export type Settings = Record<keyof Options, string>;
export type Lang = 'en' | 'es';

export interface Embed {
  embed: boolean;
  settings: Partial<Settings>;
}

// What a page reads from its browser. Each part is null when there is nothing (or no storage).
export interface Source {
  language: string;
  cookie: string;
  search: string;
  local: string | null;
  session: string | null;
}

export interface Resolved {
  settings: Settings;
  // What the visitor saved plus the shared cookies, without the defaults or the frame's.
  stored: Partial<Settings>;
  embed: Embed;
  // True when the address carries ?embed and it must be kept for the next pages of the frame.
  persistEmbed: boolean;
}

export const LANGUAGE_NAMES = { en: 'English', es: 'Español' };
export const SWATCHES: Record<string, string[]> = {
  cool: ['#f5f6f8', '#e2e5ea', '#7d8594', '#10141c', '#2a78d6'],
  warm: ['#f6f6f4', '#e4e3de', '#86857e', '#14140f', '#2a78d6'],
};

// Both functions below are also written inline in the <head> (see layout.tsx), through their
// source: they run before the first paint so the page does not flash in another theme, and
// they must be self-contained (no reference to anything outside them).

// Works out the settings. Language and mode are shared with the other sites of
// home through two cookies of the whole domain (home.ts), which come as `names`: the language (en,
// es) and the theme (light, dark), which is the mode here. A cookie wins over what was saved for
// this site alone. The automatic mode has no cookie: choosing it removes the one of the theme.
//
// A page opened with ?embed=1 (inside Home Assistant, for instance) hides the menu, and the
// same address can fix settings for that frame: ?embed=1&lang=es&mode=dark. Both last while
// the frame is open, so the links between pages keep them. ?embed=0 undoes it.
export function resolveSettings(options: Options, source: Source, read: typeof readCookie, names: typeof SETTING_COOKIES): Resolved {
  // Keeps only the settings that exist and hold one of their values.
  const valid = (values: Record<string, unknown>) => {
    const result: Record<string, string> = {};
    Object.keys(options).forEach((key) => {
      const allowed = (options as Record<string, string[]>)[key];
      const value = values[key];
      if (typeof value === 'string' && allowed.indexOf(value) !== -1) {
        result[key] = value;
      }
    });
    return result as Partial<Settings>;
  };

  let saved: Partial<Settings> = {};
  try {
    saved = valid(JSON.parse(source.local || '{}'));
  } catch {
    // Nothing saved, or no storage
  }
  let stored = saved;
  try {
    stored = Object.assign({}, saved, valid({ lang: read(source.cookie, names.lang), mode: read(source.cookie, names.mode) }));
  } catch {
    // Without cookies only what was saved counts
  }

  const params = new URLSearchParams(source.search);
  let embed: Embed = { embed: false, settings: {} };
  let persistEmbed = false;
  if (params.has('embed')) {
    embed = { embed: params.get('embed') !== '0', settings: valid(Object.fromEntries(params)) };
    persistEmbed = true;
  } else {
    try {
      embed = JSON.parse(source.session || 'null') || embed;
    } catch {
      // Not a frame
    }
  }

  const defaults: Settings = {
    lang: (source.language || 'en').toLowerCase().indexOf('es') === 0 ? 'es' : 'en',
    theme: 'cool',
    mode: 'auto',
    menu: 'side',
    width: 'full',
  };
  const settings = Object.assign({}, defaults, stored, embed.embed ? embed.settings : {}) as Settings;
  return { settings, stored, embed, persistEmbed };
}

// Reads the browser, works the settings out and puts them on <html>. Takes `resolve` and what that
// needs as arguments so that it needs nothing outside itself.
export function bootSettings(resolve: typeof resolveSettings, options: Options, read: typeof readCookie, names: typeof SETTING_COOKIES): Resolved {
  const get = (storage: () => Storage, key: string) => {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  };
  const result = resolve(options, {
    language: navigator.language,
    cookie: document.cookie,
    search: location.search,
    local: get(() => localStorage, 'settings'),
    session: get(() => sessionStorage, 'embed'),
  }, read, names);
  if (result.persistEmbed) {
    try {
      sessionStorage.setItem('embed', JSON.stringify(result.embed));
    } catch {
      // No storage: it holds for this page only
    }
  }
  const root = document.documentElement;
  Object.keys(options).forEach((key) => {
    root.dataset[key] = result.settings[key as keyof Options];
  });
  root.dataset.embed = String(result.embed.embed);
  root.lang = result.settings.lang;
  return result;
}

// The script of the <head>.
export const settingsInitScript = `(function(){try{(${bootSettings.toString()})(${resolveSettings.toString()},${JSON.stringify(SETTINGS)},${readCookie.toString()},${JSON.stringify(SETTING_COOKIES)});}catch(e){}})();`;

// ---------------------------------------------------------------- In the page

// The settings now, applied to <html>.
export function readSettings(): Resolved {
  return bootSettings(resolveSettings, SETTINGS, readCookie, SETTING_COOKIES);
}

function shareSetting(key: string, value: string) {
  const name = (SETTING_COOKIES as Record<string, string>)[key];
  if (!isOfHome(location.hostname) || !name) {
    return;
  }
  document.cookie = sharedCookie(name, value === 'auto' ? null : value);
}

export function saveSetting(key: keyof Settings, value: string) {
  const settings = { ...readSettings().stored, [key]: value };
  try {
    localStorage.setItem('settings', JSON.stringify(settings));
  } catch {
    // No storage: it holds for this visit only
  }
  shareSetting(key, value);
  // Every text and format depends on the language: the simplest is to load again.
  if (key === 'lang') {
    location.reload();
    return;
  }
  readSettings();
  window.dispatchEvent(new Event('resize'));
}
