import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { startGroceries } from './groceries.ts';
import type { Point, PricesFile, RawOffer } from './prices.ts';

// What the visitor reads on the page for a set of prices worked out by hand. The page is a stand-in
// with the elements the script looks for; "today" is the date of the prices, never the real one.

const offer = (name: string, store: string, category: string, prices: Point[], extra: Partial<RawOffer> = {}): RawOffer => ({ name, store, category, unit: 'ud', prices, ...extra });

// A Tuesday. 90 days before is 2026-09-23, 30 days before 2026-11-22 and a year before 2025-12-22
const FILE: PricesFile = {
  updated: '2026-12-22',
  products: {
    'mercadona:1': offer('Milk', 'Mercadona', 'Dairy', [['2026-01-05', 1], ['2026-09-22', 1.05], ['2026-12-01', 1.2]]),
    'gadis:1': offer('Milk', 'Gadis', 'Dairy', [['2025-06-02', 1.1], ['2026-01-05', 1.5]], { article: 'Leche entera Larsa' }),
    // Compared by litre: 6.00 at Mercadona (2 litres), 4.00 at Gadis
    'mercadona:2': offer('Oil', 'Mercadona', 'Pantry', [['2026-01-05', 12]], { ref: [6, 'l'] }),
    'gadis:2': offer('Oil', 'Gadis', 'Pantry', [['2026-01-05', 5.5], ['2026-10-14', 4]], { ref: [4, 'l'] }),
    'gadis:3': offer('Atún', 'Gadis', '', [['2026-01-05', 3], ['2026-12-15', 2.7]]),
    // New: its first price is not a change
    'mercadona:4': offer('Bread', 'Mercadona', 'Pantry', [['2026-11-10', 0.8]]),
    'mercadona:5': offer('Apples', 'Mercadona', 'Fruit', [['2026-02-02', 2], ['2026-09-23', 2.8]], { unit: 'kg' }),
    'gadis:5': offer('Apples', 'Gadis', 'Fruit', [['2026-03-02', 2]], { unit: 'kg' }),
    'gadis:6': offer('Old', 'Gadis', 'Pantry', [['2024-01-01', 50], ['2026-12-20', 90]], { active: false }),
  },
};

const OPTIONS: Record<string, string[]> = {
  category: ['', 'Dairy', 'Fruit', 'Pantry', '-'],
  cheapest: ['', 'Mercadona', 'Gadis'],
  sort: ['gap', 'change', 'price', 'name'],
};
const BUTTONS: Record<string, Record<string, string>[]> = {
  period: ['30', '90', '365', '0'].map((days) => ({ days })),
  store: ['', 'Mercadona', 'Gadis'].map((store) => ({ store })),
};

class FakeElement {
  textContent = '';
  innerHTML = '';
  value = '';
  checked = false;
  hidden = false;
  open = false;
  clientWidth = 600;
  classes = new Set<string>();
  classList = { toggle: (name: string, on: boolean) => (on ? this.classes.add(name) : this.classes.delete(name)), contains: (name: string) => this.classes.has(name) };
  listeners: Record<string, (event: unknown) => void> = {};
  buttons: FakeElement[];
  id: string;
  dataset: Record<string, string>;

  constructor(id = '', dataset: Record<string, string> = {}) {
    this.id = id;
    this.dataset = dataset;
    this.buttons = (BUTTONS[id] ?? []).map((data) => new FakeElement('', data));
  }

  get selectedIndex() {
    return OPTIONS[this.id].indexOf(this.value);
  }

  set selectedIndex(i: number) {
    this.value = OPTIONS[this.id][i];
  }

  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners[type] = listener;
  }

  querySelectorAll() {
    return this.buttons;
  }

  querySelector() {
    return new FakeElement();
  }

  showModal() {
    this.open = true;
  }
}

/** The texts of some markup, a line per piece that `per` separates. */
const texts = (html: string, per: RegExp) => html.split(per).slice(1).map((part) => part.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());

/** Opens the page as if the visitor came back to it with these filters. */
async function open(filters: Record<string, unknown> = {}, search = '') {
  const ids: Record<string, FakeElement> = {};
  const $ = (id: string) => (ids[id] ??= new FakeElement(id));
  const onWindow: Record<string, (event: unknown) => void> = {};
  const history = {
    state: { groceries: filters } as { groceries: Record<string, unknown> },
    replaceState(state: { groceries: Record<string, unknown> }) {
      history.state = state;
    },
  };
  const globals = {
    document: { documentElement: { dataset: {} }, cookie: '', head: {}, title: '', getElementById: $, querySelectorAll: () => [], addEventListener() {} },
    window: { innerWidth: 1200, addEventListener: (type: string, listener: (event: unknown) => void) => (onWindow[type] = listener) },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    navigator: { language: 'en' },
    location: { search },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
    history,
    fetch: async () => Response.json(FILE),
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  await startGroceries(new AbortController().signal);
  return {
    $,
    history,
    onWindow,
    stats: () => texts($('stats').innerHTML, /<div class="card stat">/),
    products: () => [...$('products').innerHTML.matchAll(/data-name="([^"]*)"/g)].map((m) => m[1]),
    card: (name: string) => texts($('products').innerHTML, /<article /).find((text) => text.includes(` ${name} `))!,
    rows: (table: string) => texts($(table).innerHTML.split('<tbody>')[1], /<tr>/),
    press: (group: string, value: string) => {
      const button = $(group).buttons.find((b) => Object.values(b.dataset)[0] === value);
      $(group).listeners.click({ target: { closest: () => button } });
    },
    choose: (id: string, value: string | boolean) => {
      Object.assign($(id), typeof value === 'boolean' ? { checked: value } : { value });
      $(id).listeners[id === 'search' ? 'input' : 'change']({});
    },
  };
}

type Page = Awaited<ReturnType<typeof open>>;
const ALL = ['Apples', 'Atún', 'Bread', 'Milk', 'Oil'];
const named = async (filters: Record<string, unknown>) => (await open({ sort: 'name', ...filters })).products();

describe('the figures of groceries', () => {
  it('with no filter are those of the last 90 days', async () => {
    assert.deepEqual((await open()).stats(), [
      'Basket cost €10.70 each product at its cheapest store Mercadona €2.00 Gadis €8.70',
      'Basket change ▼ €1.65 -13.4% since 23 Sept 26',
      'Saving €3.10 against each product at its dearest store (-22.5%)',
      'Cheapest at 3 products in several stores Mercadona 1 Gadis 2',
      'Price changes ▲ 1 · ▼ 2 since 23 Sept 26 Mercadona ▲ 1 ▼ 0 Gadis ▲ 0 ▼ 2',
      'Products 5 in 8 offers Mercadona 4 Gadis 4',
    ]);
  });

  it('follow the period, except what it all costs today', async () => {
    const of = async (days: number) => (await open({ days })).stats();
    const [cost, , saving, cheapest, , products] = (await open()).stats();
    const expected: [number, string, string][] = [
      [30, 'Basket change ▼ €0.15 -1.4% since 22 Nov 26', 'Price changes ▲ 1 · ▼ 1 since 22 Nov 26 Mercadona ▲ 1 ▼ 0 Gadis ▲ 0 ▼ 1'],
      [365, 'Basket change ▼ €1.60 -13% since 22 Dec 25', 'Price changes ▲ 3 · ▼ 2 since 22 Dec 25 Mercadona ▲ 2 ▼ 0 Gadis ▲ 1 ▼ 2'],
      [0, 'Basket change ▼ €1.60 -13% since 2 Jun 25', 'Price changes ▲ 3 · ▼ 2 since 2 Jun 25 Mercadona ▲ 2 ▼ 0 Gadis ▲ 1 ▼ 2'],
    ];
    for (const [days, change, changes] of expected) {
      assert.deepEqual(await of(days), [cost, change, saving, cheapest, changes, products], `${days} days`);
    }
  });

  it('are those of the products the filters leave', async () => {
    assert.deepEqual((await open({ category: 'Pantry' })).stats(), [
      'Basket cost €4.80 each product at its cheapest store Mercadona €0.80 Gadis €4.00',
      'Basket change ▼ €1.50 -23.8% since 23 Sept 26',
      'Saving €2.00 against each product at its dearest store (-29.4%)',
      'Cheapest at 1 products in several stores Mercadona 0 Gadis 1',
      'Price changes ▲ 0 · ▼ 1 since 23 Sept 26 Mercadona ▲ 0 ▼ 0 Gadis ▲ 0 ▼ 1',
      'Products 2 in 3 offers Mercadona 2 Gadis 1',
    ]);
  });

  it('say when the basket went up or did not change', async () => {
    assert.equal((await open({ category: 'Dairy' })).stats()[1], 'Basket change ▲ €0.15 +14.3% since 23 Sept 26');
    assert.equal((await open({ category: 'Fruit' })).stats()[1], 'Basket change No change since 23 Sept 26');
  });

  it('are nothing when no product is left', async () => {
    const page = await open({ text: 'nothing' });
    assert.deepEqual(page.stats().map((s) => s.split(' ').slice(0, 4).join(' ')), ['Basket cost €0.00 each', 'Basket change No change', 'Saving €0.00 against each', 'Cheapest at 0 products', 'Price changes ▲ 0', 'Products 0 in 0']);
    assert.match(page.$('products').innerHTML, /No product matches the filters/);
  });
});

describe('the filters of groceries', () => {
  it('leave every product that is in the catalogue when there is none', async () => {
    assert.deepEqual(await named({}), ALL);
  });

  it('by store, with the offers of the others', async () => {
    assert.deepEqual(await named({ store: 'Mercadona' }), ['Apples', 'Bread', 'Milk', 'Oil']);
    assert.deepEqual(await named({ store: 'Gadis' }), ['Apples', 'Atún', 'Milk', 'Oil']);
    assert.match((await open({ store: 'Mercadona' })).card('Oil'), /Gadis.*Mercadona/);
  });

  it('by category, and by none', async () => {
    assert.deepEqual(await named({ category: 'Pantry' }), ['Bread', 'Oil']);
    assert.deepEqual(await named({ category: '-' }), ['Atún']);
  });

  it('by being in several stores and by the cheapest one', async () => {
    assert.deepEqual(await named({ several: true }), ['Apples', 'Milk', 'Oil']);
    assert.deepEqual(await named({ cheapest: 'Mercadona' }), ['Bread', 'Milk']);
    assert.deepEqual(await named({ cheapest: 'Gadis' }), ['Apples', 'Atún', 'Oil']);
  });

  it('all at once', async () => {
    assert.deepEqual(await named({ store: 'Gadis', category: 'Pantry', several: true, cheapest: 'Gadis', text: 'o' }), ['Oil']);
    assert.deepEqual(await named({ store: 'Gadis', category: 'Pantry', cheapest: 'Mercadona' }), []);
  });

  it('search in the product and the article, whatever the case and the spaces around', async () => {
    assert.deepEqual(await named({ text: '  OIL ' }), ['Oil']);
    assert.deepEqual(await named({ text: 'larsa' }), ['Milk']);
    assert.deepEqual(await named({ text: 'ATÚN' }), ['Atún']);
  });

  it('search minding the accents, for now', async () => {
    assert.deepEqual(await named({ text: 'atun' }), []);
  });
});

describe('the controls of groceries', () => {
  let page: Page;
  before(async () => {
    page = await open();
  });

  it('apply each filter as it is chosen, and keep it in the history', () => {
    page.choose('sort', 'name');
    assert.deepEqual(page.products(), ALL);
    page.press('store', 'Gadis');
    assert.deepEqual(page.products(), ['Apples', 'Atún', 'Milk', 'Oil']);
    page.choose('several', true);
    assert.deepEqual(page.products(), ['Apples', 'Milk', 'Oil']);
    page.choose('cheapest', 'Gadis');
    assert.deepEqual(page.products(), ['Apples', 'Oil']);
    page.choose('category', 'Fruit');
    assert.deepEqual(page.products(), ['Apples']);
    page.choose('category', '');
    page.choose('search', 'oil');
    assert.deepEqual(page.products(), ['Oil']);
    page.press('period', '30');
    assert.match(page.stats()[1], /No change since 22 Nov 26/);
    assert.deepEqual(page.history.state.groceries, { days: 30, store: 'Gadis', category: '', text: 'oil', several: true, cheapest: 'Gadis', sort: 'name' });
  });
});

describe('the order of the products', () => {
  const orders = {
    gap: ['Oil', 'Apples', 'Milk', 'Atún', 'Bread'],
    change: ['Oil', 'Milk', 'Atún', 'Apples', 'Bread'],
    price: ['Bread', 'Milk', 'Apples', 'Atún', 'Oil'],
    name: ALL,
  };
  for (const [sort, expected] of Object.entries(orders)) {
    it(`by ${sort}, and by name those that tie`, async () => {
      assert.deepEqual((await open({ sort })).products(), expected);
    });
  }
});

describe('the changes per week', () => {
  const some = (page: Page) => page.rows('weeks-table').filter((row) => !row.endsWith(' 0 0'));

  it('has every week of the period, the last one first', async () => {
    const rows = (await open()).rows('weeks-table');
    assert.equal(rows.length, 14);
    assert.equal(rows[0], '21 Dec 0 0');
    assert.equal(rows.at(-1), '21 Sept 0 0');
  });

  it('counts by store what changed after the period starts, not the first price', async () => {
    assert.deepEqual(some(await open()), ['14 Dec 0 1', '30 Nov 1 0', '12 Oct 0 1']);
    assert.deepEqual(some(await open({ days: 365 })), ['14 Dec 0 1', '30 Nov 1 0', '12 Oct 0 1', '21 Sept 2 0', '5 Jan 0 1']);
  });

  it('counts only the products the filters leave', async () => {
    assert.deepEqual(some(await open({ category: 'Pantry' })), ['12 Oct 0 1']);
  });
});

describe('the cost of the basket over the period', () => {
  const expected = [
    '22 December 2026 €10.70',
    '15 December 2026 €10.70 ▼ -€0.30 · -2.7%',
    '1 December 2026 €11.00 ▲ €0.15 · +1.4%',
    '10 November 2026 €10.85',
    '14 October 2026 €10.85 ▼ -€1.50 · -12.1%',
    '23 September 2026 €12.35',
  ];

  it('has a line per date with a change, the last one first', async () => {
    assert.deepEqual((await open()).rows('basket-table'), expected);
  });

  it('is drawn again with the filters when the width changes', async (test) => {
    const page = await open({ category: 'Fruit' });
    const [basket, weeks] = [page.rows('basket-table'), page.rows('weeks-table')];
    page.$('basket-table').innerHTML = page.$('weeks-table').innerHTML = '';
    test.mock.timers.enable({ apis: ['setTimeout'] });
    page.onWindow.resize({ isTrusted: false });
    test.mock.timers.tick(150);
    assert.deepEqual(page.rows('basket-table'), basket);
    assert.deepEqual(page.rows('weeks-table'), weeks);
  });
});

describe('a product', () => {
  it('has its offers from the cheapest one, with how much dearer the others are', async () => {
    const page = await open();
    assert.match(page.card('Oil'), /Oil Pantry €4\.00 \/unit · Gadis ▼ -27\.3% Gadis €4\.00 €4\.00\/l cheapest Mercadona €12\.00 €6\.00\/l \+50%$/);
    assert.match(page.card('Atún'), /Atún No category €2\.70 \/unit ▼ -10% Gadis €2\.70 —$/);
  });

  it('draws how its price moved only when it did in the period', async () => {
    const drawn = async (days: number) => {
      const { $ } = await open({ days, sort: 'name' });
      return $('products').innerHTML.split('<article ').slice(1).map((card) => card.includes('class="spark"'));
    };
    assert.deepEqual(await drawn(90), [false, true, false, true, true]);
    assert.deepEqual(await drawn(30), [false, true, false, true, false]);
  });

  it('opens with every price it has had, the last one first', async () => {
    const page = await open({}, '?p=gadis:1');
    assert.equal(page.$('detail').open, true);
    assert.equal(page.$('detail-name').textContent, 'Milk');
    assert.equal(page.$('detail-sub').textContent, 'Dairy · price per unit');
    assert.deepEqual(page.rows('detail-table'), [
      '1 December 2026 Mercadona €1.20 ▲ €0.15 · +14.3%',
      '22 September 2026 Mercadona €1.05 ▲ €0.05 · +5%',
      '5 January 2026 Gadis €1.50 ▲ €0.40 · +36.4%',
      '5 January 2026 Mercadona €1.00',
      '2 June 2025 Gadis €1.10',
    ]);
  });
});
