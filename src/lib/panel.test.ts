import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, type TestContext } from 'node:test';
import { startGroceries } from './groceries.ts';
import { startMessages } from './messages.ts';
import { MESSAGES_STRINGS } from './messages-strings.ts';
import type { PricesFile } from './prices.ts';

// What both panels draw the same way: the cards of the figures, the button that shows the table of a
// chart and the redraw when the width changes. Each is checked on the two panels, on a stand-in of
// their page with the elements the scripts look for.

const NOW = new Date(2026, 11, 22, 12);

const PRICES: PricesFile = {
  updated: '2026-12-22',
  products: {
    'mercadona:1': { name: 'Milk', store: 'Mercadona', unit: 'ud', prices: [['2026-01-05', 1], ['2026-12-01', 1.2]] },
    'gadis:1': { name: 'Milk', store: 'Gadis', unit: 'ud', prices: [['2026-01-05', 1.5]] },
  },
};

type Listener = (event: unknown) => void;

/** Something that listens as the browser does: not any more once its signal has ended, or after one event with `once`. */
class Target {
  listeners: { type: string; listener: Listener; signal?: AbortSignal; once?: boolean }[] = [];

  addEventListener(type: string, listener: Listener, options?: { signal?: AbortSignal; once?: boolean }) {
    this.listeners.push({ type, listener, ...options });
  }

  send(type: string, event: object) {
    const heard = this.listeners.filter((l) => l.type === type && !l.signal?.aborted);
    this.listeners = this.listeners.filter((l) => !l.once || !heard.includes(l));
    heard.forEach((l) => l.listener(event));
  }
}

class FakeElement extends Target {
  textContent = '';
  value = '';
  checked = false;
  hidden = false;
  clientWidth = 600;
  scrollHeight = 0;
  clientHeight = 0;
  selectedIndex = 0;
  dateTime = '';
  drawn = 0;
  html = '';
  classList = { add() {}, toggle() {} };
  dataset: Record<string, string>;
  inside: Record<string, FakeElement>;

  constructor(dataset: Record<string, string> = {}, inside: Record<string, FakeElement> = {}) {
    super();
    this.dataset = dataset;
    this.inside = inside;
  }

  get innerHTML() {
    return this.html;
  }

  set innerHTML(html: string) {
    this.html = html;
    this.drawn++;
  }

  getAttribute() {
    return null;
  }

  setAttribute() {}

  /** Itself, a button, when it is what the selector asks for: a tag, with or without a data attribute. */
  closest(selector: string) {
    const [, tag, data] = selector.match(/^(\w+)(?:\[data-(\w+)\])?$/)!;
    return tag === 'button' && (!data || data in this.dataset) ? this : null;
  }

  querySelectorAll() {
    return [];
  }

  querySelector(selector: string) {
    return this.inside[selector] ?? new FakeElement();
  }
}

function message(status: string, created: Date) {
  const time = Object.assign(new FakeElement(), { dateTime: created.toISOString() });
  return new FakeElement({ status }, { time });
}
const MESSAGES = [message('failed', new Date(2026, 11, 20, 10)), message('sent', new Date(2026, 10, 2, 10))];

const PANELS = {
  groceries: { start: startGroceries, tables: ['basket-table', 'weeks-table'], messages: [] },
  messages: { start: (leaving: AbortSignal) => startMessages(MESSAGES_STRINGS, leaving), tables: ['weeks-table'], messages: MESSAGES },
};
type Name = keyof typeof PANELS;
const NAMES = Object.keys(PANELS) as Name[];

let left: AbortController;
beforeEach(() => {
  left = new AbortController();
});
afterEach(() => left.abort());

/** Opens a panel. Its clock only goes on when the test says so. */
async function open(test: TestContext, name: Name, { lang = 'en', messages = PANELS[name].messages } = {}) {
  test.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: NOW });
  const ids: Record<string, FakeElement> = {};
  const $ = (id: string) => (ids[id] ??= new FakeElement());
  const buttons = PANELS[name].tables.map((table) => {
    $(table).hidden = true;
    return new FakeElement({ table });
  });
  const document = Object.assign(new Target(), {
    documentElement: { dataset: {} },
    cookie: `moilolon-lang=${lang}`,
    head: {},
    title: '',
    getElementById: $,
    querySelector: (selector: string) => buttons.find((button) => button.closest(selector)) ?? null,
    querySelectorAll: (selector: string) => (selector === '.message' ? messages : []),
  });
  const window = Object.assign(new Target(), { innerWidth: 1200 });
  const globals = {
    document,
    window,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    navigator: { language: 'en' },
    location: { search: '' },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
    history: { state: null, replaceState() {} },
    fetch: async () => Response.json(PRICES),
  };
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  await PANELS[name].start(left.signal);
  return {
    $,
    buttons,
    /** A click inside a button (or outside all of them), which goes up to the document. */
    click: (button?: FakeElement) => {
      const event = { target: { closest: (selector: string) => button?.closest(selector) ?? null } };
      button?.send('click', event);
      document.send('click', event);
    },
    /** The window says its size changed: the browser, or settings.ts when it is not `isTrusted`. */
    resize: (width: number, isTrusted = true) => {
      window.innerWidth = width;
      window.send('resize', { isTrusted });
    },
    /** How many times the chart both panels have has been drawn since this was last asked. */
    redrawn: () => {
      const times = $('weeks-table').drawn;
      $('weeks-table').drawn = 0;
      return times;
    },
  };
}

describe('the cards of the figures', () => {
  it('are these in groceries', async (test) => {
    const { $ } = await open(test, 'groceries');
    assert.equal($('stats').innerHTML, [
      '<div class="card stat"><div class="label">Basket cost</div><div class="value">€1.20</div><div class="detail">each product at its cheapest store</div><div class="split"><span><span class="dot s1"></span>Mercadona €1.20</span><span><span class="dot s3"></span>Gadis €0.00</span></div></div>',
      '<div class="card stat"><div class="label">Basket change</div><div class="value">▲ €0.20</div><div class="detail">+20% since 23 Sept 26</div></div>',
      '<div class="card stat"><div class="label">Saving</div><div class="value">€0.30</div><div class="detail">against each product at its dearest store (-20%)</div></div>',
      '<div class="card stat"><div class="label">Cheapest at</div><div class="value">1</div><div class="detail">products in several stores</div><div class="split"><span><span class="dot s1"></span>Mercadona 1</span><span><span class="dot s3"></span>Gadis 0</span></div></div>',
      '<div class="card stat"><div class="label">Price changes</div><div class="value">▲ 1 · ▼ 0</div><div class="detail">since 23 Sept 26</div><div class="split"><span><span class="dot s1"></span>Mercadona ▲ 1 ▼ 0</span><span><span class="dot s3"></span>Gadis ▲ 0 ▼ 0</span></div></div>',
      '<div class="card stat"><div class="label">Products</div><div class="value">1</div><div class="detail">in 2 offers</div><div class="split"><span><span class="dot s1"></span>Mercadona 1</span><span><span class="dot s3"></span>Gadis 1</span></div></div>',
    ].join(''));
  });

  it('are these in messages', async (test) => {
    const { $ } = await open(test, 'messages');
    assert.equal($('stats').innerHTML, [
      '<div class="card stat"><div class="label">Messages</div><div class="value">2</div><div class="detail">received in all</div></div>',
      '<div class="card stat"><div class="label">Last 30 days</div><div class="value">1</div><div class="detail">messages received</div></div>',
      '<div class="card stat"><div class="label">Emails not sent</div><div class="value">1</div><div class="detail">failed or pending notifications</div><div class="split"><span><span class="dot bad"></span>Failed 1</span><span><span class="dot warn"></span>Pending 0</span></div></div>',
      '<div class="card stat"><div class="label">Last message</div><div class="value">2 days ago</div><div class="detail">20 Dec 2026, 10:00</div></div>',
    ].join(''));
  });

  it('are drawn without any message too', async (test) => {
    const { $ } = await open(test, 'messages', { messages: [] });
    assert.equal($('stats').innerHTML.match(/<div class="card stat">/g)!.length, 4);
  });
});

describe('the button of the table of a chart', () => {
  for (const name of NAMES) {
    for (const [lang, show, hide] of [['en', 'Show table', 'Hide table'], ['es', 'Ver tabla', 'Ocultar tabla']]) {
      it(`shows and hides its own table in ${name}, and says what it does next (${lang})`, async (test) => {
        const { $, buttons, click } = await open(test, name, { lang });
        const others = () => PANELS[name].tables.map((table) => $(table).hidden);
        buttons.forEach((button, i) => {
          const closed = others();
          click(button);
          assert.deepEqual(others(), closed.with(i, false));
          assert.equal(button.textContent, hide);
          click(button);
          assert.deepEqual(others(), closed);
          assert.equal(button.textContent, show);
        });
      });
    }

    it(`is the only thing that does in ${name}`, async (test) => {
      const { $, click } = await open(test, name);
      click();
      const other = new FakeElement({ value: '7' });
      click(other);
      assert.equal(other.textContent, '');
      assert.ok(PANELS[name].tables.every((table) => $(table).hidden));
    });

    // The document can outlive the page: its next visit would show and hide the table in one click
    it(`is not listened to once the visitor has left ${name}`, async (test) => {
      const { $, buttons, click } = await open(test, name);
      left.abort();
      click(buttons[0]);
      assert.equal($(PANELS[name].tables[0]).hidden, true);
    });
  }
});

describe('a change of the size of the window', () => {
  for (const name of NAMES) {
    it(`draws ${name} again once the width has stopped changing`, async (test) => {
      const { $, redrawn, resize } = await open(test, name);
      redrawn();
      $('weeks').clientWidth = 400;
      resize(1000);
      test.mock.timers.tick(149);
      resize(800);
      test.mock.timers.tick(149);
      assert.equal(redrawn(), 0);
      test.mock.timers.tick(1);
      assert.equal(redrawn(), 1);
      assert.match($('weeks').innerHTML, /^<svg viewBox="0 0 400 /);
      test.mock.timers.tick(1000);
      assert.equal(redrawn(), 0);
    });

    it(`does not draw ${name} when only the address bar of a phone has moved`, async (test) => {
      const { redrawn, resize } = await open(test, name);
      redrawn();
      resize(1200);
      test.mock.timers.tick(1000);
      assert.equal(redrawn(), 0);
      // The width that counts is the last one, not the first
      resize(800);
      test.mock.timers.tick(150);
      assert.equal(redrawn(), 1);
      resize(800);
      test.mock.timers.tick(1000);
      assert.equal(redrawn(), 0);
      resize(1200);
      test.mock.timers.tick(150);
      assert.equal(redrawn(), 1);
    });

    it(`draws ${name} with the same width when it comes from the settings`, async (test) => {
      const { redrawn, resize } = await open(test, name);
      redrawn();
      resize(1200, false);
      test.mock.timers.tick(150);
      assert.equal(redrawn(), 1);
    });

    it(`draws nothing once the visitor has left ${name}`, async (test) => {
      const { redrawn, resize } = await open(test, name);
      redrawn();
      resize(800);
      left.abort();
      test.mock.timers.tick(1000);
      resize(600);
      test.mock.timers.tick(1000);
      assert.equal(redrawn(), 0);
    });
  }

  it('keeps the filters of messages', async (test) => {
    const { $, resize } = await open(test, 'messages');
    const drawn = () => ['stats', 'weeks', 'weeks-table'].map((id) => $(id).innerHTML);
    const all = drawn();
    $('status').send('click', { target: new FakeElement({ value: 'failed' }) });
    const failed = drawn();
    failed.forEach((html, i) => assert.notEqual(html, all[i]));
    $('weeks').innerHTML = $('weeks-table').innerHTML = '';
    resize(800);
    test.mock.timers.tick(150);
    assert.deepEqual(drawn(), failed);
  });

  it('works out again which messages need the button that shows more', async (test) => {
    const [body, more] = [new FakeElement(), new FakeElement()];
    const long = message('sent', new Date(2026, 11, 20, 10));
    Object.assign(long.inside, { '.body': body, '.more': more });
    const { resize } = await open(test, 'messages', { messages: [long] });
    assert.equal(more.hidden, true);
    // Narrower, the text takes more lines than the ones that show
    Object.assign(body, { scrollHeight: 200, clientHeight: 100 });
    resize(400);
    test.mock.timers.tick(150);
    assert.equal(more.hidden, false);
    body.scrollHeight = 100;
    resize(1200);
    test.mock.timers.tick(150);
    assert.equal(more.hidden, true);
  });

  // New <img> would leave the photos blank until each one loads again
  it('leaves the products of groceries as they are', async (test) => {
    const { $, resize } = await open(test, 'groceries');
    $('products').drawn = 0;
    resize(800);
    test.mock.timers.tick(150);
    assert.equal($('products').drawn, 0);
  });
});
