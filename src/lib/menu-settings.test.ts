import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { startSettings } from './menu-settings.ts';
import { SETTINGS } from './settings.ts';

// Only what the panel of the settings touches, without the rest of the menu. How a button opens its
// panel is in menu-account.test.ts
class Part extends EventTarget {
  hidden = true;
  innerHTML = '';
  dataset: Record<string, string> = {};
  setAttribute() {}
  focus() {}

  closest(selector: string) {
    return selector === 'button[data-key]' && this.dataset.key ? this : null;
  }
}

describe('the panel of the settings by itself', () => {
  let panel: Part;
  let button: Part;
  let saved: Record<string, string>;
  let done: string[];
  let root: { dataset: Record<string, string>; lang: string };
  let open: (show: boolean) => void;

  /** The options marked as chosen, in order. */
  const chosen = () => [...panel.innerHTML.matchAll(/data-value="(\w+)" class="current"/g)].map(([, value]) => value);
  const click = (target: Part) => {
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: target });
    panel.dispatchEvent(event);
  };
  const choose = (key: string, value: string) => click(Object.assign(new Part(), { dataset: { key, value } }));

  beforeEach(() => {
    [panel, button, saved, done] = [new Part(), new Part(), {}, []];
    root = { dataset: {}, lang: 'en' };
    const storage = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => (saved[key] = value) };
    const globals = {
      document: Object.assign(new EventTarget(), { cookie: '', documentElement: root, getElementById: (id: string) => (id === 'settings' ? panel : button) }),
      localStorage: storage,
      sessionStorage: { getItem: () => null },
      navigator: { language: 'en' },
      location: { search: '', hostname: 'localhost', reload: () => done.push('reload') },
      window: { dispatchEvent: (event: Event) => done.push(event.type) },
    };
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    open = startSettings();
  });

  it('is drawn when it opens, by its button or by whoever started it', () => {
    assert.equal(panel.innerHTML, '');
    button.dispatchEvent(new Event('click'));
    assert.equal(panel.hidden, false);
    assert.deepEqual(chosen(), ['en', 'cool', 'auto', 'side', 'full']);
    open(false);
    assert.equal(panel.hidden, true);
    saved.settings = '{"mode":"dark"}';
    open(true);
    assert.deepEqual(chosen(), ['en', 'cool', 'dark', 'side', 'full']);
  });

  it('has every option of every setting', () => {
    open(true);
    const options = [...panel.innerHTML.matchAll(/data-key="(\w+)" data-value="(\w+)"/g)].map(([, key, value]) => [key, value]);
    assert.deepEqual(options, Object.entries(SETTINGS).flatMap(([key, values]) => values.map((value) => [key, value])));
    assert.equal(panel.innerHTML.split('class="swatch"').length - 1, SETTINGS.theme.length, 'only the themes have their colours');
  });

  it('keeps and applies what is chosen, and marks it', () => {
    open(true);
    choose('theme', 'warm');
    assert.deepEqual(JSON.parse(saved.settings), { theme: 'warm' });
    assert.equal(root.dataset.theme, 'warm');
    assert.deepEqual(chosen(), ['en', 'warm', 'auto', 'side', 'full']);
    assert.deepEqual(done, ['resize'], 'the charts are drawn again');
    choose('lang', 'es');
    assert.deepEqual(done, ['resize', 'reload']);
  });

  it('does nothing with a click beside the options', () => {
    open(true);
    panel.innerHTML = 'as it was';
    click(new Part());
    assert.deepEqual([panel.innerHTML, saved, done], ['as it was', {}, []]);
  });
});
