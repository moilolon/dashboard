import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, describe, it } from 'node:test';
import { GET } from '../app/groceries/prices.json/route.ts';
import { loadPrices, PRICES_URL, preparePrices, pricesOfVisit, type PricesFile, storeLink, storeLinkTarget, STORES } from './prices.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('the prices of a visit', () => {
  it('are kept once they come, and a request that hangs or fails is not shared', async () => {
    let asked = 0;
    const file = JSON.stringify({ updated: '2026-12-22', products: {} });
    globalThis.fetch = (() => {
      asked++;
      return asked === 1 ? new Promise(() => {}) : asked === 2 ? Promise.reject(new TypeError('failed')) : Promise.resolve(new Response(file));
    }) as typeof fetch;
    void pricesOfVisit();
    await assert.rejects(pricesOfVisit());
    const prices = await pricesOfVisit();
    assert.equal(prices.updated, '2026-12-22');
    assert.equal(await pricesOfVisit(), prices);
    assert.equal(asked, 3);
  });
});

describe('the page reads groceries/prices.json from its place', () => {
  it('asks for /groceries/prices.json, and the route serves that very file', async () => {
    const asked: string[] = [];
    // The page's fetch, answered by the route that serves the file of the repo
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return GET();
    }) as typeof fetch;

    const prices = await loadPrices();
    assert.deepEqual(asked, ['/groceries/prices.json']);
    assert.equal(PRICES_URL, '/groceries/prices.json');

    const onDisk = JSON.parse(await readFile('groceries/prices.json', 'utf8')) as PricesFile;
    assert.equal(prices.updated, onDisk.updated);
    assert.deepEqual(Object.keys(prices.products), Object.keys(onDisk.products));
    assert.ok(prices.groups.length > 0, 'the file has products');
  });

  it('serves the bytes of the file as they are', async () => {
    const response = await GET();
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(await response.text(), await readFile('groceries/prices.json', 'utf8'));
  });

  it('fails when the file cannot be read', async () => {
    globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
    await assert.rejects(loadPrices(), /404/);
  });
});

const offer = (store: string, price: number, ref?: [number, string], extra = {}) => ({
  name: 'Milk',
  store,
  unit: 'ud',
  ref,
  prices: [['2026-01-01', price]] as [string, number][],
  ...extra,
});

describe('preparePrices', () => {
  it('drops the offers that left the catalogue and puts the others together by name', () => {
    const data: PricesFile = {
      updated: '2026-01-01',
      products: {
        'mercadona:1': offer('Mercadona', 1),
        'gadis:2': offer('Gadis', 2),
        'gadis:3': offer('Gadis', 3, undefined, { name: 'Old', active: false }),
        'gadis:4': offer('Gadis', 3, undefined, { name: 'Empty', prices: [] }),
      },
    };
    const { list, groups } = preparePrices(data);
    assert.deepEqual(list.map((o) => o.id), ['mercadona:1', 'gadis:2']);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].offers.length, 2);
    assert.equal(groups[0].byRef, false);
  });

  it('compares by reference price when every offer gives it in the same unit', () => {
    const data: PricesFile = {
      updated: '2026-01-01',
      products: {
        'mercadona:1': offer('Mercadona', 6, [1, 'l']),
        'gadis:2': offer('Gadis', 1, [1.2, 'l']),
      },
    };
    const [group] = preparePrices(data).groups;
    assert.equal(group.byRef, true);
    const factors = Object.fromEntries(group.offers.map((o) => [o.store, o.factor]));
    assert.equal(factors.Gadis, 1.2);
    assert.ok(Math.abs(factors.Mercadona - 1 / 6) < 1e-12);
  });
});

describe('the list of stores', () => {
  // The order of the buttons, the figures and the columns: the other tests take it from the list
  it('has Mercadona before Gadis', () => {
    const known = ['Mercadona', 'Gadis'];
    assert.deepEqual(STORES.map((s) => s.name).filter((name) => known.includes(name)), known);
  });
});

describe('storeLink', () => {
  const base = { prices: [], unit: 'ud', factor: 1, name: 'x' };

  it('links Mercadona by code and Gadis by the name of the article', () => {
    assert.equal(storeLink({ ...base, id: 'mercadona:4706', store: 'Mercadona' }), 'https://tienda.mercadona.es/product/4706');
    assert.equal(storeLink({ ...base, id: 'gadis:9', store: 'Gadis', article: 'Aceite de Oliva Virgen Extra' }), 'https://www.gadisline.com/aceite-de-oliva-virgen-extra');
    assert.equal(storeLink({ ...base, id: 'gadis:9', store: 'Gadis' }), '');
    assert.equal(storeLink({ ...base, id: 'other:1', store: 'Other' }), '');
  });

  it('takes the accents off the name of a Gadis article', () => {
    assert.equal(storeLink({ ...base, id: 'gadis:9', store: 'Gadis', article: 'Jamón ibérico Piñeiro' }), 'https://www.gadisline.com/jamon-iberico-pineiro');
  });

  it('leaves no hyphen at the ends of the name of a Gadis article', () => {
    assert.equal(storeLink({ ...base, id: 'gadis:9', store: 'Gadis', article: '(Pack) leche 1 l.' }), 'https://www.gadisline.com/pack-leche-1-l');
  });

  it('is that of the store in the list, with the code ready for an address', (test) => {
    STORES.push({ name: 'Third', cls: 's2', link: (code, offer) => `https://third.example/${code}/${offer.name}` });
    test.after(() => STORES.pop());
    assert.equal(storeLink({ ...base, id: 'third:a b:1', store: 'Third' }), 'https://third.example/a%20b%3A1/x');
  });

  it('opens in a new tab, and in the whole window when the page is embedded', () => {
    assert.equal(storeLinkTarget(false), '_blank');
    assert.equal(storeLinkTarget(true), '_top');
  });
});
