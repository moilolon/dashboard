// The language of the page, its texts and the formats of dates, money and changes. The menu
// and each page call setup() in the browser, after the settings are applied to <html>.

import { type Lang, readSettings } from './settings.ts';
import { STRINGS, type Values } from './strings.ts';

export const page = {
  lang: 'en' as Lang,
  locale: 'en-GB',
  embed: false,
};

const formats = (locale: string) => ({
  money: new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }),
  percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }),
  longDate: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
  shortDate: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: '2-digit' }),
  dayMonth: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
  dateTime: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
});

export const fmt = formats(page.locale);

export function setLanguage(lang: Lang) {
  page.lang = lang;
  page.locale = lang === 'es' ? 'es-ES' : 'en-GB';
  Object.assign(fmt, formats(page.locale));
}

// Reads the settings, applies them to <html> and sets the language and the formats.
export function setup() {
  const { settings, embed } = readSettings();
  page.embed = embed.embed;
  setLanguage(settings.lang as Lang);
}

export type Texts = Record<Lang, Record<string, string>>;

// Adds the texts that the server sent with a private page: strings.ts, which is public, has none.
export function addTexts(texts: Texts) {
  Object.assign(STRINGS.en, texts.en);
  Object.assign(STRINGS.es, texts.es);
}

// The text of a key in the current language, with its {placeholders} filled in.
export function t(key: string, values: Values = {}): string {
  const text = STRINGS[page.lang][key] ?? STRINGS.en[key] ?? key;
  if (typeof text === 'function') {
    return text(values);
  }
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

// Fills in the texts written in the page: data-i18n for the content, data-i18n-label for
// aria-label and data-i18n-placeholder for the placeholder. data-es is the Spanish of an option the
// build wrote (both.ts) and data-ago a date it could not say how long ago was: a page reached without
// a load does not run the script that puts them.
export function applyTexts() {
  if (page.lang === 'es') {
    document.querySelectorAll<HTMLElement>('[data-es]').forEach((el) => {
      el.textContent = el.dataset.es!;
    });
  }
  document.querySelectorAll<HTMLElement>(`[data-lang-text="${page.lang}"] [data-ago]`).forEach((el) => {
    el.textContent = ago(el.dataset.ago!);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n!);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nLabel!));
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder!));
  });
}

// Puts the title of the page in the language of the visitor and keeps it there: Next writes the
// title of the metadata (in English) into <title> when it hydrates, which can happen after
// the page has translated it. It ends with the page: the next one has its own title.
export function keepTitle(key: string, leaving: AbortSignal) {
  const wanted = t(key);
  const apply = () => {
    if (document.title !== wanted) {
      document.title = wanted;
    }
  };
  apply();
  const observer = new MutationObserver(apply);
  observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  leaving.addEventListener('abort', () => observer.disconnect());
}

export const day = (text: string) => new Date(text + 'T12:00:00');
export const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const esc = (text: unknown) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!);
export const $ = (id: string) => document.getElementById(id)!;

// The Monday of the week of a date
export function monday(date: string) {
  return minusDays(date, (day(date).getDay() + 6) % 7);
}

export function minusDays(date: string, days: number) {
  const d = day(date);
  d.setDate(d.getDate() - days);
  return iso(d);
}

export function ago(date: string) {
  const days = Math.round((day(iso(new Date())).getTime() - day(date).getTime()) / 86400000);
  if (days <= 0) {
    return t('time.today');
  }
  if (days === 1) {
    return t('time.yesterday');
  }
  return t('time.daysAgo', { n: days });
}

// A rise or a fall, always with an arrow and a figure besides the colour.
export function change(before: number | null | undefined, now: number | null | undefined, relativeOnly = false) {
  if (before == null || now == null || before === now) {
    return '';
  }
  const up = now > before;
  const relative = before ? fmt.percent.format((now - before) / before) : '';
  const text = relativeOnly && relative ? relative : `${fmt.money.format(now - before)}${relative ? ' · ' + relative : ''}`;
  return `<span class="change ${up ? 'up' : 'down'}"><span class="arrow">${up ? '▲' : '▼'}</span>${text}</span>`;
}
