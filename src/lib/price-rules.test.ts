import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { basketSeries, cheapestOffer, type Point, preparePrices, priceAt, priceOn, productPrice, type RawOffer } from './prices.ts';

const offer = (name: string, store: string, prices: Point[], ref?: [number, string]): RawOffer => ({ name, store, unit: 'ud', prices, ref });

/** The products of a file with these offers, by name. */
function products(...offers: RawOffer[]) {
  return preparePrices({ updated: '2026-03-01', products: Object.fromEntries(offers.map((o, i) => [`${o.store.toLowerCase()}:${i}`, o])) }).groups;
}

// Gadis is the cheapest until Mercadona goes down to 1.80
const milk = () => products(
  offer('Milk', 'Mercadona', [['2026-01-01', 3], ['2026-02-10', 1.8]]),
  offer('Milk', 'Gadis', [['2026-01-01', 2]]),
)[0];

// Mercadona sells 6 for 6.00 (1.00 each); Gadis one, that went from 0.80 to 1.20
const eggs = () => products(
  offer('Eggs', 'Mercadona', [['2026-01-01', 6]], [1, 'ud']),
  offer('Eggs', 'Gadis', [['2026-01-01', 0.8], ['2026-02-01', 1.2]], [1.2, 'ud']),
)[0];

describe('the price of an offer on a date', () => {
  const prices: { prices: Point[] } = { prices: [['2026-01-10', 1], ['2026-02-10', 2]] };

  it('holds from its point until the next one', () => {
    assert.equal(priceAt(prices, '2026-01-10'), 1);
    assert.equal(priceAt(prices, '2026-02-09'), 1);
    assert.equal(priceAt(prices, '2026-02-10'), 2);
    assert.equal(priceAt(prices, '2027-01-01'), 2);
  });

  it('is not known before the first point, where priceOn takes the first one', () => {
    assert.equal(priceAt(prices, '2026-01-09'), null);
    assert.equal(priceOn(prices, '2026-01-09'), 1);
    assert.equal(priceOn(prices, '2026-02-09'), 1);
    assert.equal(priceOn(prices, '2026-02-10'), 2);
  });
});

describe('the cheapest offer of a product', () => {
  it('is the one of that date', () => {
    assert.equal(cheapestOffer(milk(), '2026-02-09').store, 'Gadis');
    assert.equal(cheapestOffer(milk(), '2026-02-10').store, 'Mercadona');
  });

  it('is told by the reference price, not by the pack', () => {
    assert.equal(cheapestOffer(eggs(), '2026-01-01').store, 'Gadis');
    assert.equal(cheapestOffer(eggs(), '2026-03-01').store, 'Mercadona');
  });

  it('is the first of those that cost the same', () => {
    const [bread] = products(offer('Bread', 'Gadis', [['2026-01-01', 1]]), offer('Bread', 'Mercadona', [['2026-01-01', 1]]));
    assert.equal(cheapestOffer(bread, '2026-03-01').store, 'Gadis');
  });
});

describe('the price of a product on a date', () => {
  it('is the one of its cheapest offer then', () => {
    assert.equal(productPrice(milk(), '2026-01-01', '2026-03-01'), 2);
    assert.equal(productPrice(milk(), '2026-03-01', '2026-03-01'), 1.8);
  });

  it('is for the amount of the cheapest offer of today', () => {
    // Today's is the pack of 6: in January the six cost 6 × 0.80 at Gadis
    assert.equal(productPrice(eggs(), '2026-03-01', '2026-03-01').toFixed(4), '6.0000');
    assert.equal(productPrice(eggs(), '2026-01-01', '2026-03-01').toFixed(4), '4.8000');
  });
});

describe('the cost of the basket', () => {
  const series = (from: string, to: string) => basketSeries([milk(), eggs()], from, to).map((s) => [s.date, s.value.toFixed(2)]);

  it('has a point at both ends and at each change between them', () => {
    assert.deepEqual(series('2026-01-15', '2026-03-01'), [
      ['2026-01-15', '6.80'],
      ['2026-02-01', '8.00'],
      ['2026-02-10', '7.80'],
      ['2026-03-01', '7.80'],
    ]);
  });

  it('leaves out what changed before the first date or after the last', () => {
    // On the 5th the cheapest milk is still Gadis's
    assert.deepEqual(series('2026-02-01', '2026-02-05'), [['2026-02-01', '8.00'], ['2026-02-05', '8.00']]);
  });

  it('is nothing without products', () => {
    assert.deepEqual(basketSeries([], '2026-01-01', '2026-02-01'), [{ date: '2026-01-01', value: 0 }, { date: '2026-02-01', value: 0 }]);
  });
});
