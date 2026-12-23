// The «Groceries» dashboard: what each product of the catalogue costs at each store and
// how its prices change. It reads prices.json, which keeps one entry per offer (a
// product at a store) and one point every time its price changes.
// This is the page: what it shows is worked out in groceries-view.ts. The texts, the formats and
// the charts come from strings.ts, format.ts and charts.ts.
//
// prices.json:
//   { "updated": "2026-11-12",
//     "products": { "mercadona:4706": {
//        "name": "Aceite de oliva", "store": "Mercadona", "unit": "ud",
//        "category": "Aceite, especias y salsas", "active": true,
//        "article": "Aceite de oliva virgen extra Hacendado", "image": "https://…",
//        "ref": [5.25, "l"],
//        "prices": [["2026-11-12", 5.25], ...] } } }
//
// "article", "image" and "ref" may be missing: the card then shows what there is.

import { barChart, lineChart, linesChart, sparkline } from './charts.ts';
import { $, ago, applyTexts, change, day, esc, fmt, keepTitle, page, setup, t } from './format.ts';
import {
  categoriesOf,
  changesAfter,
  changesPerWeek,
  dearerBy,
  NO_FILTERS,
  periodStart,
  priceHistory,
  type Row,
  type Sort,
  sorted,
  summarise,
  totals,
  type View,
  viewOf,
} from './groceries-view.ts';
import {
  basketSeries,
  type Offer,
  type Prices,
  priceOn,
  pricesOfVisit,
  type Product,
  STORE_CLASS,
  STORES,
  storeLink,
  storeLinkTarget,
} from './prices.ts';

// The prices and the filters of the page that is open. Only the browser uses them, not the build.
let data: Prices = { updated: '', products: {}, list: [], groups: [] };
const START = { ...NO_FILTERS, sort: 'gap' as Sort };
const state = { ...START };

// The filters go with their entry of the history, so that Back finds them as they were left and the
// menu opens the page with none. `closed` is the product of ?p=, once the visitor has closed it.
function keepFilters(change: { closed?: true } = {}) {
  try {
    history.replaceState({ ...history.state, groceries: { ...history.state?.groceries, ...state, ...change } }, '');
  } catch {
    // Some browsers allow only so many changes in a while
  }
}

// Reads them back and puts them on the controls. What the page no longer offers starts again.
function restoreFilters() {
  const saved = history.state?.groceries ?? {};
  const read = (key: keyof typeof START) => (typeof saved[key] === typeof START[key] ? saved[key] : START[key]);
  Object.assign(state, START, { several: read('several'), text: read('text') });
  ($('several') as HTMLInputElement).checked = state.several;
  ($('search') as HTMLInputElement).value = state.text;
  for (const [id, key] of [['period', 'days'], ['store', 'store']] as const) {
    const buttons = [...$(id).querySelectorAll('button')];
    const chosen = buttons.find((b) => b.dataset[key] === String(read(key)));
    if (chosen) {
      Object.assign(state, { [key]: read(key) });
      buttons.forEach((b) => b.classList.toggle('current', b === chosen));
    }
  }
  for (const key of ['category', 'cheapest', 'sort'] as const) {
    const select = $(key) as HTMLSelectElement;
    select.value = read(key);
    if (select.selectedIndex < 0) {
      select.selectedIndex = 0;
    }
    Object.assign(state, { [key]: select.value });
  }
}

const categoryOf = (p: Product) => p.category || t('groceries.noCategory');
const unitOf = (p: Product) => t(p.unit === 'kg' ? 'unit.kg' : 'unit.ud');
const LINK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

function split(count: (store: string) => string | number) {
  return `<div class="split">${STORES.map((s) => `<span><span class="dot ${s.cls}"></span>${s.name} ${count(s.name)}</span>`).join('')}</div>`;
}

function statsMarkup(view: View) {
  const { now, before, dearest, saving, compared, up, down, products, offers, perStore } = totals(view);
  const since = t('groceries.since', { date: fmt.shortDate.format(day(view.from)) });
  const stats = [
    [t('groceries.basketCost'), fmt.money.format(now), t('groceries.basketDetail'), split((s) => fmt.money.format(perStore[s].now))],
    [t('groceries.basketChange'), now === before ? t('groceries.noChange') : (now > before ? '▲ ' : '▼ ') + fmt.money.format(Math.abs(now - before)), `${now === before || !before ? '' : fmt.percent.format((now - before) / before) + ' '}${since}`, ''],
    [t('groceries.saving'), fmt.money.format(saving), t('groceries.savingDetail', { percent: dearest ? fmt.percent.format((now - dearest) / dearest) : '' }), ''],
    [t('groceries.cheapestAt'), String(compared), t('groceries.cheapestDetail'), split((s) => perStore[s].cheapest)],
    [t('groceries.changes'), `▲ ${up} · ▼ ${down}`, since, split((s) => `▲ ${perStore[s].up} ▼ ${perStore[s].down}`)],
    [t('groceries.products'), String(products), t('groceries.offersCount', { n: offers }), split((s) => perStore[s].offers)],
  ];
  return stats.map(([label, value, detail, parts]) => `<div class="card stat"><div class="label">${label}</div><div class="value">${value}</div><div class="detail">${detail}</div>${parts}</div>`).join('');
}

function renderBasket({ from, today, rows }: View) {
  const series = basketSeries(rows.map((r) => r.p), from, today);
  lineChart($('basket'), series, { title: t('groceries.basketCost') });
  $('basket-table').innerHTML = `<table><thead><tr><th>${t('groceries.colFrom')}</th><th class="num">${t('groceries.colBasket')}</th><th class="num">${t('groceries.colChange')}</th></tr></thead><tbody>${series.map((s, i) => `<tr><td>${fmt.longDate.format(day(s.date))}</td><td class="num">${fmt.money.format(s.value)}</td><td class="num">${i ? change(series[i - 1].value, s.value) : ''}</td></tr>`).reverse().join('')}</tbody></table>`;
}

function renderWeeks(view: View) {
  const groups = changesPerWeek(view).map((w) => ({ label: fmt.dayMonth.format(day(w.start)), values: w.values }));
  barChart($('weeks'), groups, STORES, { title: t('groceries.changesPerWeek'), empty: t('groceries.noChangesPeriod') });
  $('weeks-table').innerHTML = `<table><thead><tr><th>${t('groceries.colWeekOf')}</th>${STORES.map((s) => `<th class="num">${s.name}</th>`).join('')}</tr></thead><tbody>${groups.map((g) => `<tr><td>${g.label}</td>${STORES.map((s) => `<td class="num">${g.values[s.name] || 0}</td>`).join('')}</tr>`).reverse().join('')}</tbody></table>`;
}

// A line per offer: the store, the article, its price and how much dearer it is than
// the cheapest one. With a page at the store, the whole line is the link to it.
function offerLine(o: Offer, r: Row, today: string) {
  const price = priceOn(o, today);
  const ref = Array.isArray(o.ref) && o.ref[0] > 0 && o.ref[1] ? `${fmt.money.format(o.ref[0])}/${esc(o.ref[1])}` : '';
  const dearer = dearerBy(o, r, today);
  const gap = r.offers.length < 2 ? ''
    : dearer < 0.0005 ? `<span class="gap least">${t('groceries.cheapest')}</span>`
      : `<span class="gap">${fmt.percent.format(dearer)}</span>`;
  const link = storeLink(o);
  const body = `<span class="store"><span class="dot ${STORE_CLASS[o.store] || ''}"></span>${esc(o.store)}${link ? LINK_ICON : ''}</span>
      <span class="price">${fmt.money.format(price)}</span>
      <span class="article">${[esc(o.article || ''), ref].filter(Boolean).join(' · ') || '—'}</span>
      ${gap || '<span></span>'}`;
  return link
    ? `<li><a class="offer" href="${esc(link)}" target="${storeLinkTarget(page.embed)}" rel="noopener noreferrer" title="${esc(t('groceries.openAt', { store: o.store }))}">${body}</a></li>`
    : `<li><span class="offer">${body}</span></li>`;
}

function renderProducts({ from, today, rows }: View) {
  if (!rows.length) {
    $('products').innerHTML = `<p class="empty">${t('groceries.noMatch')}</p>`;
    return;
  }
  $('products').innerHTML = sorted(rows, state.sort).map((r) => {
    const image = r.offers.map((o) => o.image).find((url) => /^https:\/\//.test(url || ''));
    // The photos are small and load at once, not when they come into view: a browser that
    // opens the page in a tab in the background can leave the deferred ones blank.
    const photo = image
      ? `<img class="photo" src="${esc(image)}" alt="" decoding="async" referrerpolicy="no-referrer">`
      : '<span class="photo none"></span>';
    return `<article class="card product" data-name="${esc(r.p.name)}" tabindex="0">
      <div class="top">
        ${photo}
        <div class="about">
          <div class="name">${esc(r.p.name)}</div>
          <div class="minor">${esc(categoryOf(r.p))}</div>
          <div class="best">${fmt.money.format(r.now)}<span class="minor">/${esc(unitOf(r.p))}${r.offers.length > 1 ? ' · ' + esc(r.best.store) : ''}</span></div>
        </div>
        <div class="side">${changesAfter(r.best, from).length ? sparkline(r.best, from, today) : ''}${change(r.before, r.now, true)}</div>
      </div>
      <ul class="offers">${r.offers.map((o) => offerLine(o, r, today)).join('')}</ul>
    </article>`;
  }).join('');
}

function openDetail(name: string) {
  const p = data.groups.find((g) => g.name === name);
  if (!p) {
    return;
  }
  const today = data.updated;
  const r = summarise(p, periodStart(data, state.days), today);
  $('detail-name').textContent = p.name;
  $('detail-sub').textContent = [categoryOf(p), t(p.unit === 'kg' ? 'groceries.perKilo' : 'groceries.perUnit'), p.byRef ? t('groceries.byRef') : ''].filter(Boolean).join(' · ');
  $('detail-offers').innerHTML = r.offers.map((o) => offerLine(o, r, today)).join('');
  $('detail-table').innerHTML = `<table><thead><tr><th>${t('groceries.colFrom')}</th><th>${t('groceries.colStore')}</th><th class="num">${t('groceries.colPrice')}</th><th class="num">${t('groceries.colChange')}</th></tr></thead><tbody>${priceHistory(r.offers).map((x) => `<tr><td>${fmt.longDate.format(day(x.date))}</td><td><span class="tag"><span class="dot ${STORE_CLASS[x.store] || ''}"></span>${esc(x.store)}</span></td><td class="num">${fmt.money.format(x.price)}</td><td class="num">${x.before == null ? '' : change(x.before, x.price)}</td></tr>`).join('')}</tbody></table>`;
  ($('detail') as HTMLDialogElement).showModal();
  const lines = r.offers.map((o) => ({ name: o.store, cls: STORE_CLASS[o.store] || '', series: o.prices.map(([date, value]) => ({ date, value })) }));
  linesChart($('detail-chart'), lines, { title: t('groceries.priceOf', { name: p.name }), height: 190, to: today });
}

/** What the build writes of the page, as it opens: with no filter (page.tsx). */
export function builtGroceries(prices: Prices) {
  return {
    // The option without a category has an empty value and its text in the current language.
    categories: categoriesOf(prices),
    stats: () => statsMarkup(viewOf(prices, NO_FILTERS)),
  };
}

function render() {
  keepFilters();
  const view = viewOf(data, state);
  $('stats').innerHTML = statsMarkup(view);
  renderBasket(view);
  renderWeeks(view);
  renderProducts(view);
}

// Only the two charts depend on the width of the page. Drawing the cards again would
// make new <img> for every photo, and they stay blank until each one loads again.
function renderCharts() {
  const view = viewOf(data, state);
  renderBasket(view);
  renderWeeks(view);
}

function buttonGroup<T>(id: string, key: 'days' | 'store', attribute: string, convert: (value: string) => T) {
  $(id).addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button');
    if (!button) {
      return;
    }
    (state as Record<string, unknown>)[key] = convert(button.dataset[attribute]!);
    $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('current', b === button));
    render();
  });
}

// Without the prices what the build wrote stays, and it is said beside the filters, which need them
function showFailure() {
  $('failure').textContent = t('groceries.loadFailure');
  $('failure').hidden = false;
  document.querySelectorAll<HTMLButtonElement>('.toolbar button, .toolbar select, .toolbar input, [data-table]').forEach((control) => {
    control.disabled = true;
  });
  lineChart($('basket'), []);
  barChart($('weeks'), [], STORES);
  $('products').innerHTML = `<p class="empty">${t('groceries.loadError')}</p>`;
}

export async function startGroceries(leaving: AbortSignal) {
  setup();
  applyTexts();
  keepTitle('groceries.pageTitle', leaving);
  try {
    data = await pricesOfVisit();
  } catch {
    if (!leaving.aborted) {
      showFailure();
    }
    return;
  }
  // The visitor may have gone to another page meanwhile
  if (leaving.aborted) {
    return;
  }
  $('updated').textContent = t('groceries.updated', { when: ago(data.updated), date: fmt.longDate.format(day(data.updated)) });

  restoreFilters();
  const value = (id: string) => ($(id) as HTMLInputElement).value;
  buttonGroup('period', 'days', 'days', Number);
  buttonGroup('store', 'store', 'store', (v) => v);
  $('category').addEventListener('change', () => {
    state.category = value('category');
    render();
  });
  $('cheapest').addEventListener('change', () => {
    state.cheapest = value('cheapest');
    render();
  });
  $('sort').addEventListener('change', () => {
    state.sort = value('sort') as Sort;
    render();
  });
  $('several').addEventListener('change', () => {
    state.several = ($('several') as HTMLInputElement).checked;
    render();
  });
  $('search').addEventListener('input', () => {
    state.text = value('search');
    render();
  });
  $('close').addEventListener('click', () => ($('detail') as HTMLDialogElement).close());
  // A card opens the detail of its product, except on a line that is a link to a store.
  $('products').addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) {
      return;
    }
    const card = (event.target as Element).closest<HTMLElement>('.product');
    if (card) {
      openDetail(card.dataset.name!);
    }
  });
  $('products').addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement;
    if (event.key !== 'Enter' || !target.classList.contains('product')) {
      return;
    }
    openDetail(target.dataset.name!);
  });
  document.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLElement>('button[data-table]');
    if (!link) {
      return;
    }
    const table = $(link.dataset.table!);
    table.hidden = !table.hidden;
    link.textContent = t(table.hidden ? 'groceries.showTable' : 'groceries.hideTable');
  }, { signal: leaving });
  // A phone fires resize when its address bar hides or shows, with the same width:
  // nothing to draw again then. The one settings.ts sends after a change of settings is
  // not from the browser, and always draws.
  let wait: ReturnType<typeof setTimeout>;
  let width = window.innerWidth;
  window.addEventListener('resize', (event) => {
    if (event.isTrusted && window.innerWidth === width) {
      return;
    }
    width = window.innerWidth;
    clearTimeout(wait);
    wait = setTimeout(renderCharts, 150);
  }, { signal: leaving });
  leaving.addEventListener('abort', () => clearTimeout(wait));
  $('detail').addEventListener('close', () => keepFilters({ closed: true }));
  render();

  // The summary links to an offer with ?p=<key>: it opens the product it belongs to.
  const requested = data.products[new URLSearchParams(location.search).get('p') ?? ''];
  if (requested && !history.state?.groceries?.closed) {
    openDetail(requested.name);
  }
}
