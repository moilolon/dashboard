import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderMenu } from './menu.ts';

// Just enough of a page for renderMenu: a click goes from its target up to the document, as far
// as nobody stops it.
type Click = { target: Element; composedPath: () => Element[]; stopPropagation: () => void };

class Element {
  hidden = false;
  children: Element[] = [];
  dataset: Record<string, string> = {};
  private html = '';
  className = '';
  attributes: Record<string, string> = {};
  listeners: ((event: Click) => void)[] = [];
  parent?: Element;

  constructor(parent?: Element) {
    this.parent = parent;
    parent?.children.push(this);
  }

  get innerHTML() {
    return this.html;
  }

  // As in a browser, writing it takes out what was inside
  set innerHTML(html: string) {
    this.html = html;
    this.children.splice(0).forEach((child) => {
      child.parent = undefined;
    });
  }

  addEventListener(_type: string, listener: (event: Click) => void) {
    this.listeners.push(listener);
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  // Only for the selector of the menu: an option of the settings
  closest(selector: string) {
    return selector === 'button[data-key]' && this.dataset.key ? this : null;
  }

  appendChild() {}

  click() {
    const path: Element[] = [this];
    while (path.at(-1)!.parent) {
      path.push(path.at(-1)!.parent!);
    }
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const event = { target: this as Element, composedPath: () => path, stopPropagation: stop };
    for (const element of path) {
      element.listeners.forEach((listener) => listener(event));
      if (stopped) {
        break;
      }
    }
  }
}

describe('the settings of the menu', () => {
  const page = new Element();
  const menu = new Element(page);
  const panel = new Element(menu);
  const button = new Element(menu);
  const elsewhere = new Element(page);
  // The account button of nav.js, which closes its menu on any click outside that reaches the page
  const inPage: Element[] = [];

  const saved: Record<string, string> = {};

  before(() => {
    panel.hidden = true;
    const ids: Record<string, Element> = { 'menu': menu, 'settings': panel, 'settings-button': button };
    const globals = {
      localStorage: { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => (saved[key] = value) },
      sessionStorage: { getItem: () => null },
      window: { dispatchEvent: () => true },
      document: Object.assign(page, {
        documentElement: { dataset: {}, lang: '' },
        cookie: '',
        head: new Element(),
        getElementById: (id: string) => ids[id],
        createElement: () => new Element(),
      }),
      location: { search: '', hostname: 'localhost' },
    };
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    renderMenu('', 'summary');
    // They are what the menu's markup makes, so they hang from it once it is written
    panel.parent = menu;
    button.parent = menu;
    page.addEventListener('click', (event) => inPage.push(event.target));
  });

  it('open and close with their button', () => {
    button.click();
    assert.equal(panel.hidden, false);
    assert.equal(button.attributes['aria-expanded'], 'true');
    button.click();
    assert.equal(panel.hidden, true);
    assert.equal(button.attributes['aria-expanded'], 'false');
  });

  it('stay open on a click inside and close on one outside', () => {
    button.click();
    panel.click();
    assert.equal(panel.hidden, false);
    elsewhere.click();
    assert.equal(panel.hidden, true);
  });

  it('stay open when choosing an option redraws them under the click', () => {
    button.click();
    const option = new Element(panel);
    option.dataset = { key: 'mode', value: 'dark' };
    option.click();
    assert.equal(option.parent, undefined, 'the panel was drawn again');
    assert.equal(JSON.parse(saved.settings).mode, 'dark');
    assert.match(panel.innerHTML, /data-value="dark" class="current"/);
    assert.equal(panel.hidden, false);
    button.click();
  });

  it('let their clicks reach the page, so the account menu closes', () => {
    inPage.length = 0;
    button.click();
    panel.click();
    assert.deepEqual(inPage, [button, panel]);
  });
});
