import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { builtGroceries } from './groceries.ts';
import { categoriesOf, changesPerWeek, dearerBy, type Filters, NO_FILTERS, periodStart, priceHistory, pricesBetween, sorted, totals, viewOf } from './groceries-view.ts';
import { type Point, preparePrices, type RawOffer, STORES } from './prices.ts';

// The figures as the page shows them are in groceries-figures.test.ts; here are the edges of each
// function, called with nothing but its data: there is no page in this file.

const offer = (name: string, store: string, prices: Point[], extra: Partial<RawOffer> = {}): RawOffer => ({ name, store, unit: 'ud', prices, ...extra });
const file = (updated: string, ...offers: RawOffer[]) => preparePrices({ updated, products: Object.fromEntries(offers.map((o, i) => [`${o.store.toLowerCase()}:${i}`, o])) });
const filters = (some: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...some });

describe('the figures of two sets of prices', () => {
  const dear = file('2026-03-01', offer('Ham', 'Gadis', [['2026-01-01', 99]], { category: 'Meat' }));
  const cheap = file('2026-02-01', offer('Milk', 'Mercadona', [['2026-01-01', 1]], { category: 'Dairy' }));

  it('are each their own in what the build writes', () => {
    const first = builtGroceries(dear);
    const second = builtGroceries(cheap);
    // Read after both were made, and in the other order
    const [ofSecond, ofFirst] = [second.stats(), first.stats()];
    assert.match(ofFirst, /€99\.00/);
    assert.doesNotMatch(ofFirst, /€1\.00/);
    assert.match(ofSecond, /€1\.00/);
    assert.doesNotMatch(ofSecond, /€99\.00/);
    assert.deepEqual([first.categories, second.categories], [['Meat'], ['Dairy']]);
  });
});

describe('the start of the period', () => {
  const prices = file('2026-03-31', offer('Milk', 'Gadis', [['2026-03-10', 1]]), offer('Oil', 'Gadis', [['2026-02-20', 5]]));

  it('is so many days before the prices, or where the history starts', () => {
    assert.equal(periodStart(prices, 30), '2026-03-01');
    assert.equal(periodStart(prices, 90), '2026-02-20');
    assert.equal(periodStart(prices, 0), '2026-02-20');
  });

  it('is the date of the prices when there are none', () => {
    assert.equal(periodStart(file('2026-03-31'), 0), '2026-03-31');
  });
});

describe('the figures', () => {
  it('of a product that is free are zeros, not a division by zero', () => {
    const view = viewOf(file('2026-03-01', offer('Bag', 'Mercadona', [['2026-01-01', 0]]), offer('Bag', 'Gadis', [['2026-01-01', 1]])), NO_FILTERS);
    assert.equal(view.rows[0].gap, 0);
    assert.equal(dearerBy(view.rows[0].offers[1], view.rows[0], view.today), 0);
    assert.equal(totals(view).saving, 0);
  });

  it('have every store, also one with nothing', () => {
    const { perStore } = totals(viewOf(file('2026-03-01', offer('Milk', 'Gadis', [['2026-01-01', 2]])), NO_FILTERS));
    assert.deepEqual(perStore, {
      ...Object.fromEntries(STORES.map((s) => [s.name, { now: 0, cheapest: 0, up: 0, down: 0, offers: 0 }])),
      Gadis: { now: 2, cheapest: 0, up: 0, down: 0, offers: 1 },
    });
  });
});

describe('the changes per week', () => {
  it('go from Monday to Sunday, from the week the period starts to the one of the prices', () => {
    // From a Sunday to a Monday
    const view = viewOf(file('2026-03-16', offer('Milk', 'Gadis', [['2026-03-01', 1], ['2026-03-02', 2], ['2026-03-08', 3], ['2026-03-09', 4]])), filters({ days: 0 }));
    assert.deepEqual(changesPerWeek(view), [
      { start: '2026-02-23', values: {} },
      { start: '2026-03-02', values: { Gadis: 2 } },
      { start: '2026-03-09', values: { Gadis: 1 } },
      { start: '2026-03-16', values: {} },
    ]);
  });
});

describe('the price of an offer between two dates', () => {
  const milk = { prices: [['2026-01-10', 1], ['2026-02-10', 2], ['2026-03-10', 3], ['2026-04-10', 4]] as Point[] };
  const between = (from: string, to: string) => pricesBetween(milk, from, to).map((s) => [s.date, s.value]);

  it('starts with what it cost on the first one, and has each change after it, as far as the other', () => {
    assert.deepEqual(between('2026-01-20', '2026-03-10'), [['2026-01-20', 1], ['2026-02-10', 2], ['2026-03-10', 3]]);
    assert.deepEqual(between('2026-02-10', '2026-03-09'), [['2026-02-10', 2]], 'a change of the first date is not told twice');
  });

  it('starts with its first price when it is newer', () => {
    assert.deepEqual(between('2026-01-01', '2026-01-31'), [['2026-01-01', 1], ['2026-01-10', 1]]);
  });
});

describe('the lists', () => {
  const prices = file(
    '2026-03-01',
    offer('Ñora', 'Gadis', [['2026-01-01', 3], ['2026-02-01', 2]], { category: 'Verdura' }),
    offer('Nuez', 'Gadis', [['2026-01-01', 3]]),
    offer('Oca', 'Gadis', [['2026-01-01', 1]], { category: 'Ácidos' }),
  );

  it('sort by name in Spanish, and leave the rows they are given as they were', () => {
    const { rows } = viewOf(prices, NO_FILTERS);
    const given = [...rows];
    assert.deepEqual(sorted(rows, 'name').map((r) => r.p.name), ['Nuez', 'Ñora', 'Oca']);
    assert.deepEqual(sorted(rows, 'price').map((r) => r.p.name), ['Oca', 'Ñora', 'Nuez']);
    assert.deepEqual(rows, given);
  });

  it('have the categories once each, with an empty one for the products without', () => {
    assert.deepEqual(categoriesOf(prices), ['', 'Ácidos', 'Verdura']);
  });

  it('have the prices of a product with the one before each', () => {
    assert.deepEqual(priceHistory(prices.groups.find((p) => p.name === 'Ñora')!.offers), [
      { store: 'Gadis', date: '2026-02-01', price: 2, before: 3 },
      { store: 'Gadis', date: '2026-01-01', price: 3, before: null },
    ]);
  });
});
