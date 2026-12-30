import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { popup } from './menu-popup.ts';

// Only what a button and its panel touch, without the rest of the menu
class Part extends EventTarget {
  hidden = false;
  attributes: Record<string, string> = {};

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  focus() {
    page.activeElement = this;
  }
}

let page: EventTarget & { activeElement?: Part };
const as = (part: Part) => part as unknown as HTMLElement;

/** Something that happens in a part and goes up to the page. */
function happen(type: string, part: EventTarget, more: { key?: string } = {}) {
  const path = part === page ? [page] : [part, page];
  path.forEach((target) => target.dispatchEvent(Object.assign(new Event(type), { composedPath: () => path }, more)));
}

beforeEach(() => {
  page = new EventTarget();
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true });
});

describe('a button and its panel', () => {
  let button: Part;
  let panel: Part;
  let openings: number;
  const state = () => [!panel.hidden, button.attributes['aria-expanded'], openings];
  const start = (signal?: AbortSignal) => popup(as(button), as(panel), () => openings++, signal);

  beforeEach(() => {
    [button, panel, openings] = [new Part(), new Part(), 0];
    panel.hidden = true;
  });

  it('open and close with the button, and say each time that it opens', () => {
    start();
    for (const expected of [[true, 'true', 1], [false, 'false', 1], [true, 'true', 2]]) {
      happen('click', button);
      assert.deepEqual(state(), expected);
    }
  });

  it('close with a click outside and not with one inside', () => {
    start();
    happen('click', button);
    happen('click', panel);
    assert.deepEqual(state(), [true, 'true', 1]);
    happen('click', new Part());
    assert.deepEqual(state(), [false, 'false', 1]);
  });

  it('close with Escape, which goes back to the button only if they were open', () => {
    start();
    happen('keydown', page, { key: 'Escape' });
    assert.equal(page.activeElement, undefined);
    happen('click', button);
    happen('keydown', page, { key: 'Tab' });
    assert.equal(panel.hidden, false);
    happen('keydown', page, { key: 'Escape' });
    assert.deepEqual(state(), [false, 'false', 1]);
    assert.equal(page.activeElement, button);
  });

  it('are opened and closed by whoever started them', () => {
    const open = start();
    open(true);
    assert.deepEqual(state(), [true, 'true', 1]);
    open(false);
    assert.deepEqual(state(), [false, 'false', 1]);
  });

  it('say each time that they close, and not when they were closed', () => {
    let closings = 0;
    const open = popup(as(button), as(panel), () => {}, undefined, () => closings++);
    happen('click', new Part());
    open(false);
    assert.equal(closings, 0);
    for (const close of [() => happen('click', button), () => happen('click', new Part()), () => happen('keydown', page, { key: 'Escape' }), () => open(false)]) {
      const before: number = closings;
      open(true);
      close();
      assert.equal(closings, before + 1);
    }
  });

  it('hear nothing more once their signal ends', () => {
    const drawn = new AbortController();
    const open = start(drawn.signal);
    open(true);
    drawn.abort();
    happen('click', button);
    happen('click', new Part());
    happen('keydown', page, { key: 'Escape' });
    assert.deepEqual(state(), [true, 'true', 1]);
  });
});
