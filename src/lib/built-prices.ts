import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { preparePrices, type PricesFile } from './prices.ts';

// groceries/prices.json as it is in the build: n8n writes it straight to main, at the root of the
// repo, and each of its commits is a build.
export const pricesText = () => readFile(join(process.cwd(), 'groceries', 'prices.json'), 'utf8');

/** The prices the pages are written with. Their scripts read the same file, on its address. */
export const builtPrices = async () => preparePrices(JSON.parse(await pricesText()) as PricesFile);
