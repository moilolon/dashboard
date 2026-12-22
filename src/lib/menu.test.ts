import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { renderMenu } from './menu.ts';

// Just enough of a page for renderMenu: a click goes from its target up to the document, as far
// as nobody stops it.
type Click = { target: Element; composedPath: () => Element[]; stopPropagation: () => void };

class Element {
  hidden = false;
  innerHTML = '';
  className = '';
  attributes: Record<string, string> = {};
  listeners: ((event: Click) => void)[] = [];
  parent?: Element;

  constructor(parent?: Element) {
    this.parent = parent;
  }

  addEventListener(_type: string, listener: (event: Click) => void) {
    this.listeners.push(listener);
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  closest() {
    return null;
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

  before(() => {
    panel.hidden = true;
    const ids: Record<string, Element> = { 'menu': menu, 'settings': panel, 'settings-button': button };
    Object.assign(globalThis, {
      document: Object.assign(page, {
        documentElement: { dataset: {}, lang: '' },
        cookie: '',
        head: new Element(),
        getElementById: (id: string) => ids[id],
        createElement: () => new Element(),
      }),
      location: { search: '' },
    });
    renderMenu('', 'summary');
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

  it('let their clicks reach the page, so the account menu closes', () => {
    inPage.length = 0;
    button.click();
    panel.click();
    assert.deepEqual(inPage, [button, panel]);
  });
});
