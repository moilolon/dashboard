// The prices: what groceries/prices.json holds and how offers are put together, compared and
// turned into the basket. One entry of the file is an offer: a product at a store.

export type Point = [date: string, price: number];

export interface RawOffer {
  name: string;
  store: string;
  unit: string;
  category?: string;
  active?: boolean;
  article?: string;
  image?: string;
  ref?: [number, string];
  prices: Point[];
}

export interface Offer extends RawOffer {
  id: string;
  // Turns the price of the offer into its reference price, when the product is compared by it.
  factor: number;
}

export interface Product {
  name: string;
  category?: string;
  unit: string;
  offers: Offer[];
  byRef: boolean;
}

export interface PricesFile {
  updated: string;
  products: Record<string, RawOffer>;
}

export interface Prices extends PricesFile {
  list: Offer[];
  groups: Product[];
}

export interface Store {
  // As the file has it in `store` and, in lower case, before the code in its keys.
  name: string;
  // Its colour: one of the series of src/app/globals.css.
  cls: string;
  // The page of an offer at the store, from the code of the article, ready for an address; '' when
  // there is no link.
  link: (code: string, offer: Offer) => string;
}

// The stores, each with all the site needs of it. .github/scripts/validate-prices.mjs takes them
// from here too, before any dependency is installed: this file imports no package.
export const STORES: Store[] = [
  { name: 'Mercadona', cls: 's1', link: (code) => `https://tienda.mercadona.es/product/${code}` },
  {
    name: 'Gadis',
    cls: 's3',
    // Gadis has no address by code: its pages are named after the article, so without the name of
    // the article there is no link.
    link: (_, offer) => {
      const slug = String(offer.article || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return slug ? `https://www.gadisline.com/${slug}` : '';
    },
  },
];
export const STORE_CLASS: Record<string, string> = Object.fromEntries(STORES.map((s) => [s.name, s.cls]));

// Where the page reads the prices: the file n8n writes in groceries/prices.json, served on
// this address (src/app/groceries/prices.json/route.ts).
export const PRICES_URL = '/groceries/prices.json';

// The price of a product on a date: the one of the last point on or before it.
export function priceAt(product: { prices: Point[] }, date: string) {
  let price: number | null = null;
  for (const [d, p] of product.prices) {
    if (d <= date) {
      price = p;
    } else {
      break;
    }
  }
  return price;
}

export async function loadPrices(): Promise<Prices> {
  const response = await fetch(PRICES_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(String(response.status));
  }
  return preparePrices(await response.json() as PricesFile);
}

// The prices of the last minutes, kept while the visitor goes from a page to another: with them at
// hand a page is drawn whole in its first paint. Only what has come is kept: a request that fails
// or hangs is of its page alone, and the next one asks again.
const FRESH = 5 * 60 * 1000;
let kept: { at: number; prices: Prices } | undefined;
export async function pricesOfVisit(): Promise<Prices> {
  const now = Date.now();
  if (kept && now - kept.at <= FRESH) {
    return kept.prices;
  }
  const prices = await loadPrices();
  // An answer that took long does not replace a newer one
  if (!kept || kept.at < now) {
    kept = { at: now, prices };
  }
  return prices;
}

// The offers that are still in the catalogue, by name, and put together by product.
export function preparePrices(data: PricesFile): Prices {
  const list = Object.entries(data.products)
    .map(([id, p]) => ({ id, ...p, factor: 1 }))
    .filter((p) => p.active !== false && p.prices.length)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { ...data, list, groups: groupProducts(list) };
}

// The price of an offer on a date; before its first point, the first one it had.
export const priceOn = (offer: { prices: Point[] }, date: string) => priceAt(offer, date) ?? offer.prices[0][1];

// An entry of prices.json is an offer: a product at a store. This puts together the
// offers of each product, by its name in the catalogue.
//
// Offers are compared by their reference price (per kilo, per litre…) when all of them
// give it in the same unit, and by the price of the pack otherwise. Only the current
// reference price is known, so each offer keeps the factor that turns its price into it.
export function groupProducts(list: Offer[]): Product[] {
  const groups = new Map<string, Product>();
  for (const offer of list) {
    if (!groups.has(offer.name)) {
      groups.set(offer.name, { name: offer.name, category: offer.category, unit: offer.unit, offers: [], byRef: false });
    }
    groups.get(offer.name)!.offers.push(offer);
  }
  for (const g of groups.values()) {
    const refs = g.offers.map((o) => (Array.isArray(o.ref) && o.ref[0] > 0 && o.ref[1] ? o.ref : null));
    g.byRef = g.offers.length > 1 && refs.every((r) => r && r[1] === refs[0]![1]);
    g.offers.forEach((o, i) => {
      const now = o.prices.at(-1)![1];
      o.factor = g.byRef && now ? refs[i]![0] / now : 1;
    });
  }
  return [...groups.values()];
}

// What an offer costs on a date in the measure its product is compared by.
export const comparable = (offer: Offer, date: string) => priceOn(offer, date) * offer.factor;

// The cheapest offer of a product on a date.
export function cheapestOffer(product: Product, date: string) {
  return product.offers.reduce((best, o) => (comparable(o, date) < comparable(best, date) ? o : best));
}

// The page of an offer at its store, or '' when there is none.
export function storeLink(offer: Offer) {
  const code = encodeURIComponent(offer.id.slice(offer.id.indexOf(':') + 1));
  return STORES.find((s) => s.name === offer.store)?.link(code, offer) ?? '';
}

// Where a link to a store opens. The stores refuse to be shown inside a frame, so an embedded
// page (?embed=1) cannot open them in itself, and an app that shows it in a frame, such as Home
// Assistant's, drops the new tab a frame asks for: there the link takes the place of the whole
// window, which the page that embeds it has to allow.
export function storeLinkTarget(embed: boolean) {
  return embed ? '_top' : '_blank';
}

// What a product cost on a date at its cheapest store then, for the amount that its
// cheapest offer of today holds. Without that, a product would seem to change price
// when the cheapest offer passes from a pack of six to a single one.
export function productPrice(product: Product, date: string, today: string) {
  return comparable(cheapestOffer(product, date), date) / cheapestOffer(product, today).factor;
}

// The basket is each product at its cheapest store: its cost on every date something
// changed, from a date on.
export function basketSeries(products: Product[], from: string, to: string) {
  const dates = new Set([from, to]);
  products.forEach((p) => p.offers.forEach((o) => o.prices.forEach(([d]) => {
    if (d > from && d <= to) {
      dates.add(d);
    }
  })));
  return [...dates].sort().map((d) => ({
    date: d,
    value: products.reduce((sum, p) => sum + productPrice(p, d, to), 0),
  }));
}
