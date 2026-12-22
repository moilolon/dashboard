// The messages page comes written from the server (only the owner gets it): this puts its texts
// and dates in the visitor's language, draws the figures, and searches and filters
// the messages that are on the page. It asks for nothing else.

import { barChart } from './charts.ts';
import { $, ago, applyTexts, day, fmt, keepTitle, setup, t } from './format.ts';
import { type Count, dayOf, type Filters, type Item, isFiltered, matches, NO_FILTERS, perWeek, searchText, statistics, WEEKS } from './messages-view.ts';

interface Entry extends Item {
  element: HTMLElement;
  body: HTMLElement;
  more: HTMLButtonElement;
}

const today = () => dayOf(new Date().toISOString());

function readEntry(element: HTMLElement): Entry {
  const text = (selector: string) => element.querySelector(selector)!.textContent ?? '';
  return {
    element,
    body: element.querySelector<HTMLElement>('.body')!,
    more: element.querySelector<HTMLButtonElement>('.more')!,
    status: element.dataset.status!,
    created: element.querySelector('time')!.dateTime,
    text: searchText([text('.name'), text('.email'), text('h2'), text('.body')]),
  };
}

// The figures of what the filters leave, of all the messages on the page
function renderStats(box: HTMLElement, entries: Entry[], filters: Filters) {
  const total = box.dataset.total === undefined ? null : Number(box.dataset.total);
  const more = box.dataset.more !== undefined;
  const stats = statistics(entries, filters, total, more, today());
  const count = ({ n, plus }: Count) => `${n}${plus ? '+' : ''}`;
  const unsent = `<div class="split"><span><span class="dot bad"></span>${t('messages.failed')} ${stats.failed}</span><span><span class="dot warn"></span>${t('messages.pending')} ${stats.pending}</span></div>`;
  const cards = [
    [t('messages.total'), count(stats.total), t(isFiltered(filters) ? 'messages.totalFiltered' : 'messages.totalDetail'), ''],
    [t('messages.recent'), count(stats.recent), t('messages.recentDetail'), ''],
    [t('messages.unsent'), String(stats.failed + stats.pending), more ? t('messages.amongLatest', { shown: entries.length }) : t('messages.unsentDetail'), unsent],
    [t('messages.last'), stats.last ? ago(dayOf(stats.last)) : '—', stats.last ? fmt.dateTime.format(new Date(stats.last)) : t(entries.length ? 'messages.noMatch' : 'messages.empty'), ''],
  ];
  box.innerHTML = cards.map(([label, value, detail, parts]) => `<div class="card stat"><div class="label">${label}</div><div class="value">${value}</div><div class="detail">${detail}</div>${parts}</div>`).join('');
}

// The weeks of the messages that the filters leave, and what the chart cannot show
function renderWeeks(shown: Entry[], loaded: Entry[], more: boolean) {
  const name = t('menu.messages');
  const { weeks, older, partial } = perWeek(shown, today(), loaded, more);
  const groups = weeks.map((week) => ({ label: fmt.dayMonth.format(day(week.start)), values: { [name]: week.count } }));
  const empty = older ? t('messages.noneRecent', { weeks: WEEKS }) : t('messages.noMatch');
  barChart($('weeks'), groups, [{ name, cls: 's1' }], { title: t('messages.perWeek'), height: 150, empty });
  $('weeks-table').innerHTML = `<table><thead><tr><th>${t('messages.colWeek')}</th><th class="num">${name}</th></tr></thead><tbody>${groups.map((g) => `<tr><td>${g.label}</td><td class="num">${g.values[name]}</td></tr>`).reverse().join('')}</tbody></table>`;
  // With every match that old, the chart itself already says so
  const notes = [
    older && older < shown.length ? t('messages.older', { n: older, weeks: WEEKS }) : '',
    partial ? t('messages.partialWeek') : '',
  ].filter(Boolean);
  $('weeks-note').textContent = notes.join(' ');
  $('weeks-note').hidden = !notes.length;
}

// The button that opens a long text is there only when the text does not fit folded. Every text
// is measured before any button changes: measuring between changes lays the page out each time
function showMore(entries: Entry[]) {
  const measured = entries.map((entry) => {
    const open = entry.more.getAttribute('aria-expanded') === 'true';
    return { entry, open, fits: !open && entry.body.scrollHeight <= entry.body.clientHeight + 1 };
  });
  measured.forEach(({ entry, open, fits }) => {
    entry.more.textContent = t(open ? 'messages.showLess' : 'messages.showMore');
    entry.more.hidden = fits;
  });
}

// Searches and filters. Returns what draws the figures, the chart and the list again.
function startList(stats: HTMLElement, entries: Entry[]) {
  const filters: Filters = { ...NO_FILTERS };
  const search = $('search') as HTMLInputElement;

  const render = () => {
    const now = today();
    const shown = entries.filter((entry) => matches(entry, filters, now));
    entries.forEach((entry) => {
      entry.element.hidden = !shown.includes(entry);
    });
    showMore(shown);
    $('count').textContent = t('messages.count', { shown: shown.length, loaded: entries.length });
    $('none').hidden = shown.length > 0;
    renderStats(stats, entries, filters);
    renderWeeks(shown, entries, stats.dataset.more !== undefined);
  };

  const groups = ['status', 'period'] as const;
  const mark = () => groups.forEach((id) => $(id).querySelectorAll('button').forEach((button) => {
    const current = button.dataset.value === filters[id];
    button.classList.toggle('current', current);
    button.setAttribute('aria-pressed', String(current));
  }));

  groups.forEach((id) => {
    $(id).addEventListener('click', (event) => {
      const button = (event.target as Element).closest('button');
      if (!button) {
        return;
      }
      Object.assign(filters, { [id]: button.dataset.value });
      mark();
      render();
    });
  });
  search.addEventListener('input', () => {
    filters.text = search.value;
    render();
  });
  $('clear').addEventListener('click', () => {
    Object.assign(filters, NO_FILTERS);
    search.value = '';
    mark();
    render();
    search.focus();
  });

  entries.forEach((entry) => {
    entry.body.classList.add('folded');
    entry.more.addEventListener('click', () => {
      const open = entry.more.getAttribute('aria-expanded') !== 'true';
      entry.more.setAttribute('aria-expanded', String(open));
      entry.body.classList.toggle('folded', !open);
      showMore([entry]);
    });
  });
  // A browser can bring back what was typed in the search
  filters.text = search.value;
  mark();
  render();
  return render;
}

function startPanel(leaving: AbortSignal) {
  // Not there when the messages could not be read
  const stats = document.getElementById('stats');
  if (!stats) {
    return;
  }
  const entries = [...document.querySelectorAll<HTMLElement>('.message')].map(readEntry);
  if (!entries.length) {
    renderStats(stats, entries, NO_FILTERS);
    return;
  }
  const render = startList(stats, entries);
  const toggle = document.querySelector<HTMLButtonElement>('button[data-table]')!;
  toggle.addEventListener('click', () => {
    const table = $(toggle.dataset.table!);
    table.hidden = !table.hidden;
    toggle.textContent = t(table.hidden ? 'messages.showTable' : 'messages.hideTable');
  });
  // As in groceries: a phone fires resize when its address bar moves, with the same width
  let wait: ReturnType<typeof setTimeout>;
  let width = window.innerWidth;
  window.addEventListener('resize', (event) => {
    if (event.isTrusted && window.innerWidth === width) {
      return;
    }
    width = window.innerWidth;
    clearTimeout(wait);
    wait = setTimeout(render, 150);
  }, { signal: leaving });
  leaving.addEventListener('abort', () => clearTimeout(wait));
}

export function startMessages(leaving = new AbortController().signal) {
  setup();
  applyTexts();
  keepTitle('messages.pageTitle', leaving);
  document.querySelectorAll<HTMLTimeElement>('.message time').forEach((time) => {
    time.textContent = `${ago(dayOf(time.dateTime))} · ${fmt.dateTime.format(new Date(time.dateTime))}`;
  });
  document.querySelectorAll<HTMLElement>('.truncated').forEach((note) => {
    const { shown, total } = note.dataset;
    note.textContent = total ? t('messages.truncated', { shown: shown!, total }) : t('messages.latest', { shown: shown! });
  });
  startPanel(leaving);
}
