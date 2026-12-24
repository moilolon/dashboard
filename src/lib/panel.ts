// What every panel draws and does the same way: the cards of the figures, the button that shows the
// table of a chart and the redraw when the width changes. What a panel shows is the panel's own.

import { $, t } from './format.ts';

/** A figure: its texts, already as HTML, and what goes under them, if anything. */
export type Stat = [label: string, value: string, detail: string, parts: string];

export function statCards(stats: Stat[]) {
  return stats.map(([label, value, detail, parts]) => `<div class="card stat"><div class="label">${label}</div><div class="value">${value}</div><div class="detail">${detail}</div>${parts}</div>`).join('');
}

/** Every button with data-table shows and hides that table, and says with these texts what it does next. */
export function tableToggle(texts: { show: string; hide: string }, leaving: AbortSignal) {
  document.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button[data-table]');
    if (!button) {
      return;
    }
    const table = $(button.dataset.table!);
    table.hidden = !table.hidden;
    button.textContent = t(table.hidden ? texts.show : texts.hide);
  }, { signal: leaving });
}

// A phone fires resize when its address bar hides or shows, with the same width:
// nothing to draw again then. The one settings.ts sends after a change of settings is
// not from the browser, and always draws.
export function onWidthChange(draw: () => void, leaving: AbortSignal) {
  let wait: ReturnType<typeof setTimeout>;
  let width = window.innerWidth;
  window.addEventListener('resize', (event) => {
    if (event.isTrusted && window.innerWidth === width) {
      return;
    }
    width = window.innerWidth;
    clearTimeout(wait);
    wait = setTimeout(draw, 150);
  }, { signal: leaving });
  leaving.addEventListener('abort', () => clearTimeout(wait));
}
