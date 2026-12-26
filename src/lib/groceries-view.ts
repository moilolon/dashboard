// What the groceries panel works out from the prices and the filters: the period, the products the
// filters leave, their figures, the changes of each week and the order of the cards. "Today" is the
// date of the prices.

import type { Series } from './charts.ts';
import { minusDays, monday } from './format.ts';
import { cheapestOffer, comparable, type Offer, type Point, type Prices, priceOn, type Product, productPrice, STORES } from './prices.ts';
import { finds, searchText } from './search.ts';

export interface Filters {
  // How many days back the period goes; 0 is all of them
  days: number;
  store: string;
  // '-' is the products without one
  category: string;
  text: string;
  // Only the products of more than one store
  several: boolean;
  cheapest: string;
}

export const NO_FILTERS: Filters = { days: 90, store: '', category: '', text: '', several: false, cheapest: '' };

/** A product with its offers from the cheapest one, and how its best price has moved in the period. */
export interface Row {
  p: Product;
  offers: Offer[];
  best: Offer;
  // How much dearer the dearest store is than the cheapest one
  gap: number;
  now: number;
  before: number;
}

/** What the page shows of the prices with some filters. */
export interface View {
  from: string;
  today: string;
  rows: Row[];
}

/** The period starts on the chosen date or, if the history is shorter, where it starts. */
export function periodStart(prices: Prices, days: number) {
  const first = prices.list.reduce((min, p) => (p.prices[0][0] < min ? p.prices[0][0] : min), prices.updated);
  if (!days) {
    return first;
  }
  const from = minusDays(prices.updated, days);
  return from > first ? from : first;
}

/**
 * The products that pass the filters. A product keeps all its offers, also when the filter is a
 * store: the comparison is the point of the card.
 */
function visible(prices: Prices, filters: Filters) {
  return prices.groups
    .filter((p) => !filters.store || p.offers.some((o) => o.store === filters.store))
    .filter((p) => !filters.category || (p.category || '-') === filters.category)
    .filter((p) => !filters.several || new Set(p.offers.map((o) => o.store)).size > 1)
    .filter((p) => !filters.cheapest || cheapestOffer(p, prices.updated).store === filters.cheapest)
    .filter((p) => finds(searchText([p.name, ...p.offers.map((o) => o.article || '')]), filters.text));
}

const apart = (least: number, price: number) => (least ? (price - least) / least : 0);

export function summarise(p: Product, from: string, today: string): Row {
  const offers = [...p.offers].sort((a, b) => comparable(a, today) - comparable(b, today));
  const best = cheapestOffer(p, today);
  return {
    p,
    offers,
    best,
    gap: apart(comparable(best, today), comparable(offers.at(-1)!, today)),
    now: priceOn(best, today),
    before: productPrice(p, from, today),
  };
}

/** How much dearer an offer of a product is than its cheapest one. */
export const dearerBy = (offer: Offer, row: Row, today: string) => apart(comparable(row.best, today), comparable(offer, today));

export function viewOf(prices: Prices, filters: Filters): View {
  const from = periodStart(prices, filters.days);
  const today = prices.updated;
  return { from, today, rows: visible(prices, filters).map((p) => summarise(p, from, today)) };
}

/** The figures at the top; `perStore` has those of each store. */
export function totals({ from, today, rows }: View) {
  const offers = rows.flatMap((r) => r.offers);
  const cost = (list: Row[]) => list.reduce((sum, r) => sum + r.now, 0);
  const now = cost(rows);
  const before = rows.reduce((sum, r) => sum + r.before, 0);
  // What the same basket would cost with every product at its dearest store.
  const dearest = rows.reduce((sum, r) => sum + r.now * (1 + r.gap), 0);
  const compared = rows.filter((r) => r.offers.length > 1);
  const up = offers.filter((o) => priceOn(o, today) > priceOn(o, from));
  const down = offers.filter((o) => priceOn(o, today) < priceOn(o, from));
  const at = (list: Offer[], store: string) => list.filter((o) => o.store === store).length;
  return {
    now,
    before,
    // How much the basket has moved, over what it cost; null when it cost nothing
    moved: before ? (now - before) / before : null,
    saving: dearest - now,
    // The same for what it costs less than at the dearest stores
    saved: dearest ? (now - dearest) / dearest : null,
    compared: compared.length,
    up: up.length,
    down: down.length,
    products: rows.length,
    offers: offers.length,
    perStore: Object.fromEntries(STORES.map(({ name }) => [name, {
      now: cost(rows.filter((r) => r.best.store === name)),
      cheapest: compared.filter((r) => r.best.store === name).length,
      up: at(up, name),
      down: at(down, name),
      offers: at(offers, name),
    }])),
  };
}

/** The changes of price of an offer after a date. Its first price is not one. */
export const changesAfter = (offer: Offer, from: string) => offer.prices.filter(([d], i) => i > 0 && d > from);

/** Prices as the points of a chart. */
export const seriesOf = (prices: Point[]): Series[] => prices.map(([date, value]) => ({ date, value }));

/** The price of an offer between two dates, for a chart: what it cost on the first one, and each change up to the other. */
export const pricesBetween = (offer: Pick<Offer, 'prices'>, from: string, to: string): Series[] => [
  { date: from, value: priceOn(offer, from) },
  ...seriesOf(offer.prices.filter(([d]) => d > from && d <= to)),
];

/** How many prices changed at each store, for every week of the period. */
export function changesPerWeek({ from, today, rows }: View) {
  const weeks = new Map<string, Record<string, number>>();
  for (let start = monday(from); start <= today; start = minusDays(start, -7)) {
    weeks.set(start, {});
  }
  rows.forEach((r) => r.offers.forEach((o) => changesAfter(o, from).forEach(([d]) => {
    const values = weeks.get(monday(d));
    if (values) {
      values[o.store] = (values[o.store] || 0) + 1;
    }
  })));
  return [...weeks].map(([start, values]) => ({ start, values }));
}

const SORTS = {
  gap: (a: Row, b: Row) => b.gap - a.gap,
  change: (a: Row, b: Row) => Math.abs(b.now - b.before) / (b.before || 1) - Math.abs(a.now - a.before) / (a.before || 1),
  price: (a: Row, b: Row) => a.now - b.now,
  name: () => 0,
};

export type Sort = keyof typeof SORTS;

/** The rows in an order, and by name those that tie. */
export const sorted = (rows: Row[], sort: Sort) => [...rows].sort((a, b) => SORTS[sort](a, b) || a.p.name.localeCompare(b.p.name, 'es'));

/** Every price the offers of a product have had, the last one first, with the one before it. */
export function priceHistory(offers: Offer[]) {
  return offers
    .flatMap((o) => o.prices.map(([date, price], i) => ({ store: o.store, date, price, before: i ? o.prices[i - 1][1] : null })))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.store.localeCompare(b.store, 'es')));
}

/** The categories there are; an empty one when a product has none. */
export const categoriesOf = (prices: Prices) => [...new Set(prices.groups.map((p) => p.category || ''))].sort((a, b) => a.localeCompare(b, 'es'));
