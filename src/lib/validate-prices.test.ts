import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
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

  // As the workflow runs it
  it('finds nothing wrong in the prices of the repo', () => {
    const { status, stdout } = spawnSync(process.execPath, ['.github/scripts/validate-prices.mjs'], { encoding: 'utf8' });
    assert.equal(stdout, 'groceries/prices.json: ok\n');
    assert.equal(status, 0);
  });
});
