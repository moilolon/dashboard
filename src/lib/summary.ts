// The summary page: a card per dashboard with its figures, and the alerts of what has changed.

import { $, ago, applyTexts, change, esc, fmt, minusDays, setup, t } from './format.ts';
import { priceAt, type Prices, pricesOfVisit, productPrice } from './prices.ts';

/** What the page shows of the prices, in the current language. The build writes it too (page.tsx). */
export function summaryParts(data: Prices, when: (date: string) => string = ago) {
  const today = data.updated;
  const weekAgo = minusDays(today, 7);
  const list = data.list;
  // The basket is each product at its cheapest store; the changes are of every offer.
  const groups = data.groups;
  const basket = groups.reduce((sum, p) => sum + productPrice(p, today, today), 0);
  const changed = list
    .map((p) => ({ p, before: priceAt(p, weekAgo) ?? p.prices[0][1], now: p.prices.at(-1)![1] }))
    .filter((c) => c.before !== c.now)
    .sort((a, b) => Math.abs(b.now - b.before) / b.before - Math.abs(a.now - a.before) / a.before);
  const up = changed.filter((c) => c.now > c.before).length;
  const down = changed.length - up;
  const basketBefore = groups.reduce((sum, p) => sum + productPrice(p, weekAgo, today), 0);

  const status = changed.length && basket > basketBefore ? 'warn' : 'ok';
  const perStore: Record<string, number> = {};
  list.forEach((p) => {
    perStore[p.store] = (perStore[p.store] || 0) + 1;
  });

  return {
    status,
    headline: `<span class="dot ${status}"></span>${changed.length ? t('summary.changed', { n: changed.length }) : t('summary.noChanges')}`,
    alerts: changed.slice(0, 6).map((c) => `<a class="chip" href="/groceries/?p=${encodeURIComponent(c.p.id)}"><b>${esc(c.p.name)}</b>${change(c.before, c.now, true)}<span class="of">${esc(c.p.store)}</span></a>`).join('')
      + (changed.length > 6 ? `<a class="chip" href="/groceries/"><span class="of">${t('summary.more', { n: changed.length - 6 })}</span></a>` : ''),
    value: fmt.money.format(basket),
    sub: t('summary.basket', { n: groups.length }),
    lines: [
      changed.length ? t('summary.in7', { change: change(basketBefore, basket) || t('summary.basketSame') }) : t('summary.basketUnchanged'),
      changed.length ? t('summary.upDown', { up, down }) : '',
      Object.entries(perStore).map(([store, n]) => `${esc(store)} ${n}`).join(' · '),
    ].filter(Boolean).map((line) => `<div>${line}</div>`).join(''),
    foot: t('summary.updated', { when: when(today) }),
  };
}

export async function startSummary(leaving: AbortSignal) {
  setup();
  applyTexts();
  let data;
  try {
    data = await pricesOfVisit();
  } catch {
    if (leaving.aborted) {
      return;
    }
    $('groceries-sub').textContent = t('summary.loadError');
    return;
  }
  // The visitor may have gone to another page meanwhile
  if (leaving.aborted) {
    return;
  }
  const parts = summaryParts(data);
  $('headline').innerHTML = parts.headline;
  $('alerts').innerHTML = parts.alerts;
  $('groceries-dot').className = `dot ${parts.status}`;
  $('groceries-value').textContent = parts.value;
  $('groceries-sub').textContent = parts.sub;
  $('groceries-lines').innerHTML = parts.lines;
  $('groceries-foot').textContent = parts.foot;
}
