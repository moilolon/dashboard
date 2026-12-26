import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { startGroceries } from './groceries.ts';
import { type Point, type PricesFile, type RawOffer, STORES } from './prices.ts';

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

/** Other prices of that same day, for what the ones above do not have. */
const fileOf = (...offers: RawOffer[]): PricesFile => ({ updated: FILE.updated, products: Object.fromEntries(offers.map((o, i) => [`${o.store.toLowerCase()}:${i}`, o])) });

const OPTIONS: Record<string, string[]> = {
  category: ['', 'Dairy', 'Fruit', 'Pantry', '-'],
  cheapest: ['', ...STORES.map((s) => s.name)],
  sort: ['gap', 'change', 'price', 'name'],
};
const BUTTONS: Record<string, Record<string, string>[]> = {
  period: ['30', '90', '365', '0'].map((days) => ({ days })),
  store: ['', ...STORES.map((s) => s.name)].map((store) => ({ store })),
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

/** What a figure says of each store, in the order of the list; the stores of no offer here say `none`. */
const each = (none: string, said: Record<string, string> = {}) => STORES.map(({ name }) => `${name} ${said[name] ?? none}`).join(' ');

// The prices are kept some minutes for the visit: each page opens an hour after the one before, to
// ask for its own
let clock = 0;
Date.now = () => clock;

/** Opens the page as if the visitor came back to it with these filters. */
async function open(filters: Record<string, unknown> = {}, search = '', file = FILE) {
  clock += 60 * 60 * 1000;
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
    fetch: async () => Response.json(file),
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
      `Basket cost €10.70 each product at its cheapest store ${each('€0.00', { Mercadona: '€2.00', Gadis: '€8.70' })}`,
      'Basket change ▼ €1.65 -13.4% since 23 Sept 26',
      'Saving €3.10 against each product at its dearest store (-22.5%)',
      `Cheapest at 3 products in several stores ${each('0', { Mercadona: '1', Gadis: '2' })}`,
      `Price changes ▲ 1 · ▼ 2 since 23 Sept 26 ${each('▲ 0 ▼ 0', { Mercadona: '▲ 1 ▼ 0', Gadis: '▲ 0 ▼ 2' })}`,
      `Products 5 in 8 offers ${each('0', { Mercadona: '4', Gadis: '4' })}`,
    ]);
  });

  it('follow the period, except what it all costs today', async () => {
    const of = async (days: number) => (await open({ days })).stats();
    const [cost, , saving, cheapest, , products] = (await open()).stats();
    const expected: [number, string, string][] = [
      [30, 'Basket change ▼ €0.15 -1.4% since 22 Nov 26', `Price changes ▲ 1 · ▼ 1 since 22 Nov 26 ${each('▲ 0 ▼ 0', { Mercadona: '▲ 1 ▼ 0', Gadis: '▲ 0 ▼ 1' })}`],
      [365, 'Basket change ▼ €1.60 -13% since 22 Dec 25', `Price changes ▲ 3 · ▼ 2 since 22 Dec 25 ${each('▲ 0 ▼ 0', { Mercadona: '▲ 2 ▼ 0', Gadis: '▲ 1 ▼ 2' })}`],
      [0, 'Basket change ▼ €1.60 -13% since 2 Jun 25', `Price changes ▲ 3 · ▼ 2 since 2 Jun 25 ${each('▲ 0 ▼ 0', { Mercadona: '▲ 2 ▼ 0', Gadis: '▲ 1 ▼ 2' })}`],
    ];
    for (const [days, change, changes] of expected) {
      assert.deepEqual(await of(days), [cost, change, saving, cheapest, changes, products], `${days} days`);
    }
  });

  it('are those of the products the filters leave', async () => {
    assert.deepEqual((await open({ category: 'Pantry' })).stats(), [
      `Basket cost €4.80 each product at its cheapest store ${each('€0.00', { Mercadona: '€0.80', Gadis: '€4.00' })}`,
      'Basket change ▼ €1.50 -23.8% since 23 Sept 26',
      'Saving €2.00 against each product at its dearest store (-29.4%)',
      `Cheapest at 1 products in several stores ${each('0', { Gadis: '1' })}`,
      `Price changes ▲ 0 · ▼ 1 since 23 Sept 26 ${each('▲ 0 ▼ 0', { Gadis: '▲ 0 ▼ 1' })}`,
      `Products 2 in 3 offers ${each('0', { Mercadona: '2', Gadis: '1' })}`,
    ]);
  });

  it('say when the basket went up or did not change', async () => {
    assert.equal((await open({ category: 'Dairy' })).stats()[1], 'Basket change ▲ €0.15 +14.3% since 23 Sept 26');
    assert.equal((await open({ category: 'Fruit' })).stats()[1], 'Basket change No change since 23 Sept 26');
  });

  it('take the cheapest offer by the reference price, not by the pack', async () => {
    // Six eggs for 6.00 are cheaper than one for 1.20
    const page = await open({}, '', fileOf(
      offer('Eggs', 'Mercadona', 'Dairy', [['2026-01-05', 6]], { ref: [1, 'ud'] }),
      offer('Eggs', 'Gadis', 'Dairy', [['2026-01-05', 1.2]], { ref: [1.2, 'ud'] }),
    ));
    const [cost, , saving, cheapest] = page.stats();
    assert.equal(cost, `Basket cost €6.00 each product at its cheapest store ${each('€0.00', { Mercadona: '€6.00' })}`);
    assert.match(saving, /^Saving €1\.20 .*\(-16\.7%\)$/);
    assert.ok(cheapest.endsWith(` ${each('0', { Mercadona: '1' })}`), cheapest);
    assert.match(page.card('Eggs'), /€6\.00 \/unit · Mercadona Mercadona €6\.00 €1\.00\/ud cheapest Gadis €1\.20 €1\.20\/ud \+20%$/);
  });

  it('compare with the store that was the cheapest then, not with the one of today', async () => {
    // From 2.00 at Gadis to 1.80 at Mercadona, where it was 3.00
    const page = await open({}, '', fileOf(
      offer('Milk', 'Mercadona', 'Dairy', [['2026-01-05', 3], ['2026-12-01', 1.8]]),
      offer('Milk', 'Gadis', 'Dairy', [['2026-01-05', 2]]),
    ));
    assert.equal(page.stats()[1], 'Basket change ▼ €0.20 -10% since 23 Sept 26');
    assert.match(page.card('Milk'), /€1\.80 \/unit · Mercadona ▼ -10% /);
  });

  it('save against the dearest of all the offers', async () => {
    const page = await open({}, '', fileOf(
      offer('Rice', 'Mercadona', 'Pantry', [['2026-01-05', 1]]),
      offer('Rice', 'Gadis', 'Pantry', [['2026-01-05', 1.5]]),
      offer('Rice', 'Gadis', 'Pantry', [['2026-01-05', 1.1]]),
    ));
    assert.match(page.stats()[2], /^Saving €0\.50 /);
  });

  it('are nothing when no product is left, with no percentage of the saving', async () => {
    const page = await open({ text: 'nothing' });
    assert.deepEqual(page.stats(), [
      `Basket cost €0.00 each product at its cheapest store ${each('€0.00')}`,
      'Basket change No change since 23 Sept 26',
      'Saving €0.00 against each product at its dearest store',
      `Cheapest at 0 products in several stores ${each('0')}`,
      `Price changes ▲ 0 · ▼ 0 since 23 Sept 26 ${each('▲ 0 ▼ 0')}`,
      `Products 0 in 0 offers ${each('0')}`,
    ]);
    assert.match(page.$('products').innerHTML, /No product matches the filters/);
  });

  it('are nothing in Spanish too', async () => {
    const page = await open({ text: 'nada' }, '?embed=1&lang=es');
    assert.deepEqual(page.stats(), [
      `Coste de la cesta 0,00 € cada producto en su tienda más barata ${each('0,00 €')}`,
      'Variación de la cesta Sin cambios desde el 23 sept 26',
      'Ahorro 0,00 € frente a cada producto en su tienda más cara',
      `Más barato en 0 productos en varias tiendas ${each('0')}`,
      `Cambios de precio ▲ 0 · ▼ 0 desde el 23 sept 26 ${each('▲ 0 ▼ 0')}`,
      `Productos 0 en 0 ofertas ${each('0')}`,
    ]);
    assert.match(page.$('products').innerHTML, /Ningún producto coincide con los filtros/);
    assert.match(page.$('weeks').innerHTML, /Ningún precio ha cambiado en este periodo\./);
  });

  it('say the percentage of the saving in Spanish too, while there are products', async () => {
    assert.equal((await open({}, '?embed=1&lang=es')).stats()[2], 'Ahorro 3,10 € frente a cada producto en su tienda más cara (-22,5 %)');
  });

  it('draw the basket of no product at zero', async () => {
    const page = await open({ text: 'nothing' });
    assert.deepEqual(page.rows('basket-table'), ['22 December 2026 €0.00', '23 September 2026 €0.00']);
    assert.doesNotMatch(page.$('basket').innerHTML, /NaN|Infinity/);
    assert.match(page.$('weeks').innerHTML, /No price has changed in this period/);
  });

  it('say that nothing is saved with its percentage, while there are products', async () => {
    assert.equal((await open({ text: 'bread' })).stats()[2], 'Saving €0.00 against each product at its dearest store (0%)');
  });

  it('give no percentage to the saving of a basket that is free', async () => {
    const page = await open({}, '', fileOf(offer('Bag', 'Gadis', 'Home', [['2026-01-05', 0]])));
    assert.equal(page.stats()[2], 'Saving €0.00 against each product at its dearest store');
  });

  it('give no percentage to a basket that was free', async () => {
    const page = await open({}, '', fileOf(offer('Bag', 'Gadis', 'Home', [['2026-01-05', 0], ['2026-12-01', 0.5]])));
    assert.equal(page.stats()[1], 'Basket change ▲ €0.50 since 23 Sept 26');
  });

  it('say the date of the prices', async () => {
    // How long ago it was depends on the day of the visit
    assert.match((await open()).$('updated').textContent, /^Updated .+, on 22 December 2026$/);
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

  it('by being in several stores, not by having several offers', async () => {
    const file = fileOf(
      offer('Soap', 'Gadis', 'Home', [['2026-01-05', 1]]),
      offer('Soap', 'Gadis', 'Home', [['2026-01-05', 2]]),
      offer('Rice', 'Gadis', 'Pantry', [['2026-01-05', 1]]),
      offer('Rice', 'Mercadona', 'Pantry', [['2026-01-05', 2]]),
    );
    assert.deepEqual((await open({ several: true }, '', file)).products(), ['Rice']);
  });

  it('all at once', async () => {
    assert.deepEqual(await named({ store: 'Gadis', category: 'Pantry', several: true, cheapest: 'Gadis', text: 'o' }), ['Oil']);
    assert.deepEqual(await named({ store: 'Gadis', category: 'Pantry', cheapest: 'Mercadona' }), []);
  });

  it('search in the product and the article, whatever the case and the spaces around', async () => {
    assert.deepEqual(await named({ text: '  OIL ' }), ['Oil']);
    assert.deepEqual(await named({ text: 'il' }), ['Milk', 'Oil'], 'anywhere in the name');
    assert.deepEqual(await named({ text: 'larsa' }), ['Milk']);
    assert.deepEqual(await named({ text: 'ATÚN' }), ['Atún']);
  });

  it('search nothing in the article of an offer without one', async () => {
    assert.deepEqual(await named({ text: 'undefined' }), []);
  });

  it('search in the product and the article whatever the accents, on either side', async () => {
    const file = fileOf(
      offer('Atún', 'Gadis', 'Pantry', [['2026-01-05', 1]]),
      offer('Pina', 'Gadis', 'Fruit', [['2026-01-05', 1]], { article: 'Ananas en almibar' }),
      offer('Tea', 'Gadis', 'Pantry', [['2026-01-05', 1]], { article: 'Té Pingüino de la Montaña' }),
      offer('Tea', 'Mercadona', 'Pantry', [['2026-01-05', 1]], { article: 'Infusión' }),
    );
    const expected: [string, string[]][] = [
      ['atun', ['Atún']],
      ['ATÚN', ['Atún']],
      ['pina', ['Pina']],
      // "ñ" is not an "n" with an accent
      ['piña', []],
      ['almíbar', ['Pina']],
      ['montana', []],
      ['montaña', ['Tea']],
      ['MONTAÑA', ['Tea']],
      ['pinguino', ['Tea']],
      ['PINGÜINO', ['Tea']],
      ['infusion', ['Tea']],
      ['pinguina', []],
      // The end of the product and the start of its article
      ['tea te', []],
    ];
    for (const [text, products] of expected) {
      assert.deepEqual((await open({ sort: 'name', text }, '', file)).products(), products, text);
    }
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

  it('by change takes what was free as if it had cost 1', async () => {
    const file = fileOf(
      offer('Bag', 'Gadis', 'Home', [['2026-01-05', 0], ['2026-12-01', 0.5]]),
      offer('Cup', 'Gadis', 'Home', [['2026-01-05', 1], ['2026-12-01', 2]]),
      offer('Dip', 'Gadis', 'Home', [['2026-01-05', 0]]),
      offer('Egg', 'Gadis', 'Home', [['2026-01-05', 1], ['2026-12-01', 1.1]]),
    );
    assert.deepEqual((await open({ sort: 'change' }, '', file)).products(), ['Cup', 'Bag', 'Egg', 'Dip']);
  });
});

describe('the changes per week', () => {
  /** A row of the table: the week and how many changes at each store, in the order of the list. */
  const week = (label: string, changes: Record<string, number> = {}) => [label, ...STORES.map((s) => changes[s.name] ?? 0)].join(' ');
  const some = (page: Page) => page.rows('weeks-table').filter((row) => !row.endsWith(week('')));

  it('has every week of the period, the last one first', async () => {
    const rows = (await open()).rows('weeks-table');
    assert.equal(rows.length, 14);
    assert.equal(rows[0], week('21 Dec'));
    assert.equal(rows.at(-1), week('21 Sept'));
  });

  it('counts by store what changed after the period starts, not the first price', async () => {
    assert.deepEqual(some(await open()), [week('14 Dec', { Gadis: 1 }), week('30 Nov', { Mercadona: 1 }), week('12 Oct', { Gadis: 1 })]);
    assert.deepEqual(some(await open({ days: 365 })), [week('14 Dec', { Gadis: 1 }), week('30 Nov', { Mercadona: 1 }), week('12 Oct', { Gadis: 1 }), week('21 Sept', { Mercadona: 2 }), week('5 Jan', { Gadis: 1 })]);
  });

  it('draws in the chart what the table says', async () => {
    // The place of the week, the store and how many: the axis goes up to 4, in 178 px
    const bars = async (days: number) => {
      const { $ } = await open({ days });
      return [...$('weeks').innerHTML.matchAll(/<g data-i="(\d+)">(.*?)<\/g>/g)]
        .flatMap(([, week, inside]) => [...inside.matchAll(/class="bar-(\w+)".*? height="([\d.]+)"/g)].map(([, cls, height]) => `${week} ${cls} ${Math.round((Number(height) + 2) / (178 / 4))}`));
    };
    assert.deepEqual(await bars(90), ['3 s3 1', '10 s1 1', '12 s3 1']);
    assert.deepEqual(await bars(365), ['2 s3 1', '39 s1 2', '42 s3 1', '49 s1 1', '51 s3 1']);
    assert.match(texts((await open()).$('weeks').innerHTML, /<g class="axis">/)[0], /^0 2 4 21 Sept 21 Dec$/);
  });

  it('counts only the products the filters leave', async () => {
    assert.deepEqual(some(await open({ category: 'Pantry' })), [week('12 Oct', { Gadis: 1 })]);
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

  it('draws in the chart what the table says', async () => {
    const chart = (await open()).$('basket').innerHTML;
    // From 12.35 to 10.70, with a fifth of that above and below
    assert.match(texts(chart, /<g class="axis">/)[0], /^€10\.37 €11\.5\d €12\.68 23 Sept 26 22 Dec 26/);
    const line = chart.match(/<path class="line [^>]* d="([^"]*)"/)![1];
    const heights = [...line.matchAll(/[,V]([\d.]+)/g)].map((m) => Math.round(Number(m[1])));
    // 12.35, 10.85, 10.85, 11.00, 10.70 and 10.70
    assert.deepEqual(heights, [35, 151, 151, 139, 163, 163]);
  });

  it('is drawn again with the filters when the width changes', async (test) => {
    const page = await open({ category: 'Fruit' });
    const drawn = () => ['basket', 'basket-table', 'weeks', 'weeks-table'].map((id) => page.$(id).innerHTML);
    const first = drawn();
    for (const id of ['basket', 'basket-table', 'weeks', 'weeks-table']) {
      page.$(id).innerHTML = '';
    }
    test.mock.timers.enable({ apis: ['setTimeout'] });
    page.onWindow.resize({ isTrusted: false });
    test.mock.timers.tick(150);
    assert.deepEqual(drawn(), first);
  });
});

describe('a product', () => {
  it('has its offers from the cheapest one, with how much dearer the others are', async () => {
    const page = await open();
    assert.match(page.card('Oil'), /Oil Pantry €4\.00 \/unit · Gadis ▼ -27\.3% Gadis €4\.00 €4\.00\/l cheapest Mercadona €12\.00 €6\.00\/l \+50%$/);
    assert.match(page.card('Atún'), /Atún No category €2\.70 \/unit ▼ -10% Gadis €2\.70 —$/);
  });

  it('marks as the cheapest only those that cost the same, but for the rounding', async () => {
    const page = await open({}, '', fileOf(
      offer('Rice', 'Mercadona', 'Pantry', [['2026-01-05', 1]]),
      offer('Rice', 'Gadis', 'Pantry', [['2026-01-05', 1.01]]),
      offer('Salt', 'Mercadona', 'Pantry', [['2026-01-05', 0.5]], { ref: [1, 'kg'] }),
      offer('Salt', 'Gadis', 'Pantry', [['2026-01-05', 0.8]], { ref: [1.0004, 'kg'] }),
    ));
    assert.match(page.card('Rice'), /Mercadona €1\.00 — cheapest Gadis €1\.01 — \+1%$/);
    assert.match(page.card('Salt'), /Mercadona .* cheapest Gadis .* cheapest$/);
  });

  it('draws how its price moved from the start of the period', async () => {
    const { $ } = await open({ category: 'Pantry' });
    const path = $('products').innerHTML.match(/class="spark".*? d="([^"]*)"/)![1];
    // Oil, from 5.50 to 4.00 on the day 21 of 90; the hour changes meanwhile in some places
    assert.equal(path.replace(/[\d.]+/g, (n) => String(Math.round(Number(n)))), 'M2,3H21V19H82');
  });

  it('does not draw it for a move at another store', async () => {
    const { $ } = await open({}, '', fileOf(
      offer('Rice', 'Mercadona', 'Pantry', [['2026-11-10', 1]]),
      offer('Rice', 'Gadis', 'Pantry', [['2026-01-05', 1.5], ['2026-12-01', 1.6]]),
    ));
    assert.doesNotMatch($('products').innerHTML, /class="spark"/);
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

  it('opens with all its offers, and says when they are compared by reference price', async () => {
    const page = await open({}, '?p=mercadona:2');
    assert.equal(page.$('detail-sub').textContent, 'Pantry · price per unit · compared by reference price');
    assert.deepEqual(texts(page.$('detail-offers').innerHTML, /<li>/), ['Gadis €4.00 €4.00/l cheapest', 'Mercadona €12.00 €6.00/l +50%']);
  });

  it('opens with a chart of every store, up to the date of the prices', async () => {
    const chart = (await open({}, '?p=mercadona:2')).$('detail-chart').innerHTML;
    assert.deepEqual([...chart.matchAll(/<path class="line (\w+)"/g)].map((m) => m[1]), ['s3', 's1']);
    assert.match(texts(chart, /<g class="axis">/)[0], /^€2\.40 €8\.00 €13\.60 5 Jan 26 22 Dec 26/);
  });
});
