import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { agoMark } from './both.ts';
import { applyTexts, iso, minusDays, setLanguage } from './format.ts';

describe('the texts of a page reached without a load', () => {
  afterEach(() => setLanguage('en'));

  // Only the full load runs the script that corrects the day of the build
  it('say how long ago the update was on the day of the visit', () => {
    const date = minusDays(iso(new Date()), 2);
    for (const [lang, expected] of [['en', '2 days ago'], ['es', 'hace 2 días']] as const) {
      const mark = { dataset: { ago: agoMark(date).match(/data-ago="([^"]+)"/)![1] }, textContent: 'as built' };
      const querySelectorAll = (which: string) => (which === `[data-lang-text="${lang}"] [data-ago]` ? [mark] : []);
      Object.defineProperty(globalThis, 'document', { value: { querySelectorAll }, configurable: true });
      setLanguage(lang);
      applyTexts();
      assert.equal(mark.textContent, expected);
    }
  });
});
