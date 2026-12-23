// What the build writes of a page, so that its first paint has the size it ends up with: the texts
// and the figures of the day, in both languages. The stylesheet shows the one of <html data-lang>,
// as in the menu, and the script of the page draws the same again with its own data.

import { ago, day, fmt, setLanguage, t } from './format.ts';
import type { Lang } from './settings.ts';
import { STRINGS } from './strings.ts';

/** What `draw` gives in each language. */
export function inBoth(draw: () => string) {
  const html = (['en', 'es'] as const).map((lang) => {
    setLanguage(lang);
    return `<span data-lang-text="${lang}">${draw()}</span>`;
  }).join('');
  setLanguage('en');
  return html;
}

/** The text of a key in Spanish: the options of a list cannot carry two languages. */
export function inSpanish(key: string, values = {}) {
  setLanguage('es');
  const text = t(key, values);
  setLanguage('en');
  return text;
}

/** When the prices were updated. The build cannot know the day of the visit: paintPage() does. */
export const agoMark = (date: string) => `<span data-ago="${date}">${ago(date)}</span>`;
export const updatedMark = (date: string) => t('groceries.updated', { when: agoMark(date), date: fmt.longDate.format(day(date)) });

type Words = Record<Lang, { today: string; yesterday: string; days: string }>;
const wordsOf = (lang: Lang) => ({ today: STRINGS[lang]['time.today'], yesterday: STRINGS[lang]['time.yesterday'], days: STRINGS[lang]['time.daysAgo'] });
const WORDS = { en: wordsOf('en'), es: wordsOf('es') } as Words;

// Puts what depends on the visitor before the first paint: how long ago the update was, and in
// Spanish the options and the placeholder. Written inline in the page through its source: it must be self-contained.
export function paintPage(words: Words) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  document.querySelectorAll<HTMLElement>('[data-ago]').forEach((el) => {
    const days = Math.round((today - Date.parse(el.dataset.ago!)) / 86400000);
    const text = words[el.closest<HTMLElement>('[data-lang-text]')!.dataset.langText as Lang];
    el.textContent = days <= 0 ? text.today : days === 1 ? text.yesterday : text.days.replace('{n}', String(days));
  });
  if (document.documentElement.lang === 'es') {
    document.querySelectorAll<HTMLElement>('[data-es]').forEach((el) => {
      el.textContent = el.dataset.es!;
    });
    document.querySelectorAll<HTMLInputElement>('[data-es-placeholder]').forEach((el) => {
      el.placeholder = el.dataset.esPlaceholder!;
    });
  }
}

/** The script at the end of a page made in the build. */
export const pagePaintScript = `(function(){try{(${paintPage.toString()})(${JSON.stringify(WORDS)});}catch(e){}})();`;
