import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { validate } from '../../.github/scripts/validate-prices.mjs';
import { STORES } from './prices.ts';

const file = (key: string, store?: string) => ({
  updated: '2026-12-22',
  products: { [key]: { name: 'Milk', store, category: 'Dairy', unit: 'ud', prices: [['2026-01-05', 1]] } },
});
const names = STORES.map((s) => s.name);

describe('the validator of the prices', () => {
  it('takes an offer of every store of the list', () => {
    for (const name of names) {
      assert.deepEqual(validate(file(`${name.toLowerCase()}:1`, name)), []);
    }
  });

  it('refuses a store that is not in the list, and an offer with none', () => {
    const known = `is not in STORES (${names.join(', ')})`;
    assert.deepEqual(validate(file('nowhere:1', 'Nowhere')), [`nowhere:1: store "Nowhere" ${known}`]);
    assert.deepEqual(validate(file('nowhere:1')), [`nowhere:1: store undefined ${known}`]);
  });

  it('refuses a key that is of another store', () => {
    assert.deepEqual(validate(file('nowhere:1', names[0])), [`nowhere:1: the key's store "nowhere" is not ${names[0]}`]);
  });

  it('knows a store by being in the list, with no list of its own', async (test) => {
    STORES.push({ name: 'Third', cls: 's2', link: () => '' });
    test.after(() => STORES.pop());
    // Loaded again, as it takes the list when it starts
    const again = '../../.github/scripts/validate-prices.mjs?again';
    const loaded = await import(again) as { validate: typeof validate };
    assert.deepEqual(loaded.validate(file('third:1', 'Third')), []);
  });
});

describe('the shape of the prices', () => {
  const good = { name: 'Milk', store: 'Mercadona', category: 'Dairy', unit: 'ud', prices: [['2026-01-05', 1], ['2026-02-05', 1.2]] };
  /** The errors of a file with one offer: a good one but for `changes`. */
  const errorsOf = (changes: object, key = 'mercadona:1') => validate({ updated: '2026-12-22', products: { [key]: { ...good, ...changes } } });
  /** Each of these values of a field gives this error and no other. */
  const refuses = (field: string, values: unknown[], error: string) => {
    for (const value of values) {
      assert.deepEqual(errorsOf({ [field]: value }), [`mercadona:1: ${error}`], JSON.stringify(value));
    }
  };

  it('is right with every field, and in an offer that left the catalogue with no prices', () => {
    assert.deepEqual(errorsOf({ unit: 'kg', active: true, article: 'Whole milk', image: 'https://example.com/1.jpg', ref: [1.2, 'l'] }), []);
    assert.deepEqual(errorsOf({ active: false, prices: [] }), []);
  });

  it('has the store and the code of the article in the key', () => {
    for (const key of ['mercadona', 'mercadona:', 'mercadona:a b', 'mercadona:1/2', 'mercadona:1%2', 'mercadona:1?2', 'mercadona:1#2', 'mercadona:ñ', 'mercadona:1\n']) {
      assert.deepEqual(errorsOf({}, key), [`${key}: the key is not <store>:<article code>`]);
    }
    assert.ok(errorsOf({}, 'Mercadona:1').includes('Mercadona:1: the key is not <store>:<article code>'));
  });

  it('has one colon in the key, as the site takes all that follows the first for the code', () => {
    for (const key of ['mercadona:1:2', 'mercadona:1:', 'mercadona::1']) {
      assert.deepEqual(errorsOf({}, key), [`${key}: the key is not <store>:<article code>`]);
    }
  });

  it('has a name', () => {
    refuses('name', [undefined, 3, ' '], 'name is missing');
  });

  it('has a category', () => {
    refuses('category', [undefined, 3, ' '], 'category is missing');
  });

  it('has a unit the page knows', () => {
    refuses('unit', ['l'], 'unit "l" is not ud or kg');
    refuses('unit', [undefined], 'unit undefined is not ud or kg');
  });

  it('says whether the offer is active with true or false', () => {
    refuses('active', ['no', 0, null], 'active is not true or false');
  });

  it('has a text in the article and the image, when it has them', () => {
    refuses('article', [3, ' ', null], 'article is not a text');
    refuses('image', [3, ' ', null], 'image is not a text');
  });

  it('has the image on https', () => {
    refuses('image', ['http://example.com/1.jpg', '/1.jpg'], 'image is not an https address');
  });

  it('has a price and its unit in the reference, when it has one', () => {
    refuses('ref', ['1 l', [1], [0, 'l'], ['1', 'l'], [1, ''], [1, 'l', 2]], 'ref is not [price, unit]');
  });

  it('has prices in an active offer', () => {
    refuses('prices', [[]], 'an active offer with no prices');
  });

  it('has a date that exists and a price above 0 in each point', () => {
    for (const point of ['2026-01-05', ['2026-01-05'], ['2026-01-05', 1, 2], ['2026-02-30', 1], ['5/1/2026', 1], ['2026-01-05', 0], ['2026-01-05', '1']]) {
      refuses('prices', [[point]], `prices[0] is not [YYYY-MM-DD, price above 0]: ${JSON.stringify(point)}`);
    }
  });

  it('has each point after the one before', () => {
    refuses('prices', [[['2026-02-05', 1], ['2026-01-05', 2]]], 'prices[1] 2026-01-05 does not come after 2026-02-05');
    refuses('prices', [[['2026-02-05', 1], ['2026-02-05', 2]]], 'prices[1] 2026-02-05 does not come after 2026-02-05');
  });

  it('has no point after the day it was updated, which may have one', () => {
    refuses('prices', [[['2026-12-23', 1]]], 'prices[0] 2026-12-23 is after updated (2026-12-22)');
    assert.deepEqual(errorsOf({ prices: [['2026-12-22', 1]] }), []);
  });

  it('has the date it was updated', () => {
    for (const updated of [undefined, 'today', '2026-02-30']) {
      assert.deepEqual(validate({ updated, products: { 'mercadona:1': good } }), [`updated: ${JSON.stringify(updated)} is not a YYYY-MM-DD date`]);
    }
  });

  it('has some product', () => {
    assert.deepEqual(validate({ updated: '2026-12-22', products: {} }), ['products: empty']);
  });
});

// As the workflow runs it
describe('the script of the validator', () => {
  const SCRIPT = resolve('.github/scripts/validate-prices.mjs');
  const BROKEN = JSON.stringify({ updated: 'today', products: {} });
  const ERRORS = ['updated: "today" is not a YYYY-MM-DD date', 'products: empty'];
  let folder: string;

  before(() => {
    folder = mkdtempSync(join(tmpdir(), 'validate-prices-'));
    mkdirSync(join(folder, 'groceries'));
  });

  after(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  /** Runs it where groceries/prices.json has this text. */
  const run = (text: string) => {
    writeFileSync(join(folder, 'groceries', 'prices.json'), text);
    rmSync(join(folder, 'errors.txt'), { force: true });
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT, '--out', 'errors.txt'], { cwd: folder, encoding: 'utf8' });
    return { status, stdout, written: () => readFileSync(join(folder, 'errors.txt'), 'utf8') };
  };

  it('finds nothing wrong in the prices of the repo', () => {
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.equal(stdout, 'groceries/prices.json: ok\n');
    assert.equal(status, 0);
  });

  it('exits 1 with a broken file, which is what stops the job', () => {
    assert.equal(run(BROKEN).status, 1);
  });

  it('prints a line per error, as GitHub shows them', () => {
    assert.equal(run(BROKEN).stdout, ERRORS.map((e) => `::error file=groceries/prices.json::${e}\n`).join(''));
  });

  it('writes the errors where --out says, for the message', () => {
    assert.equal(run(BROKEN).written(), ERRORS.join('\n'));
  });

  it('counts a file that does not parse as an error like the others', () => {
    const { status, stdout, written } = run('{');
    assert.equal(status, 1);
    assert.match(stdout, /^::error file=groceries\/prices\.json::groceries\/prices\.json does not parse: .+\n$/);
    assert.match(written(), /^groceries\/prices\.json does not parse: ./);
  });
});
