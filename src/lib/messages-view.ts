// What the messages panel works out from the messages on the page: the search and the filters,
// the figures at the top, the messages of each week and the link that answers one.

import { iso, minusDays, monday } from './format.ts';

export interface Item {
  status: string;
  // When it arrived, as the database gives it
  created: string;
  // What the search looks into, already folded (searchText)
  text: string;
}

export interface Filters {
  status: string;
  period: '' | '7' | '30' | 'year';
  text: string;
}

export const NO_FILTERS: Filters = { status: '', period: '', text: '' };

export const isFiltered = (filters: Filters) => !!(filters.status || filters.period || filters.text.trim());

/** Lower case and without accents. */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// The fields go on lines of their own: a search does not run from one into the next
export const searchText = (fields: string[]) => fold(fields.join('\n'));

// The day of the visitor on which it arrived
export const dayOf = (created: string) => iso(new Date(created));

export function inPeriod(created: string, period: Filters['period'], today: string) {
  if (!period) {
    return true;
  }
  return dayOf(created) >= (period === 'year' ? `${today.slice(0, 4)}-01-01` : minusDays(today, Number(period)));
}

export function matches(item: Item, filters: Filters, today: string) {
  const text = fold(filters.text.trim());
  return (!filters.status || item.status === filters.status)
    && inPeriod(item.created, filters.period, today)
    && (!text || item.text.includes(text));
}

/** A count that may fall short: `plus` says there can be more than `n`. */
export interface Count {
  n: number;
  plus: boolean;
}

/**
 * The figures of the messages that the filters leave, of those on the page (newest first).
 * `total` is what the database says there are (`null` when it does not say) and `more` that the
 * page may have left older ones out.
 */
export function statistics(items: Item[], filters: Filters, total: number | null, more: boolean, today: string) {
  const shown = items.filter((item) => matches(item, filters, today));
  const recent = shown.filter((item) => inPeriod(item.created, '30', today)).length;
  const count = (status: string) => shown.filter((item) => item.status === status).length;
  // Those left out are older than the oldest one here: they can only count in a period that
  // reaches that far back
  const oldest = items.at(-1)?.created;
  const reaches = (period: Filters['period']) => more && !!oldest && inPeriod(oldest, period, today);
  const inFilter = reaches(filters.period);
  return {
    total: isFiltered(filters) ? { n: shown.length, plus: inFilter } : total === null ? { n: shown.length, plus: more } : { n: total, plus: false },
    recent: { n: recent, plus: inFilter && reaches('30') },
    failed: count('failed'),
    pending: count('pending'),
    last: shown[0]?.created ?? null,
  };
}

/** How far back the chart goes. */
export const WEEKS = 26;

/**
 * The messages of each week up to today's, from the oldest of `items`: 8 weeks at least, `WEEKS`
 * at most, with `older` counting those before them. When the page has left messages out (`more`),
 * the weeks start at the oldest one `loaded`: what came before is not known.
 */
export function perWeek(items: Item[], today: string, loaded: Item[] = items, more = false) {
  const from = more ? loaded : items;
  const oldest = monday(from.reduce((min, item) => (dayOf(item.created) < min ? dayOf(item.created) : min), today));
  const atLeast = more ? 1 : 8;
  const counts = new Map<string, number>();
  for (let start = monday(today); counts.size < atLeast || (counts.size < WEEKS && start >= oldest); start = minusDays(start, 7)) {
    counts.set(start, 0);
  }
  let older = 0;
  items.forEach((item) => {
    const start = monday(dayOf(item.created));
    if (counts.has(start)) {
      counts.set(start, counts.get(start)! + 1);
    } else {
      older++;
    }
  });
  const weeks = [...counts].reverse().map(([start, count]) => ({ start, count }));
  // The week of the oldest one loaded may have had more before it. With nothing to count, the
  // chart shows no weeks to say it about
  return { weeks, older, partial: more && items.length > 0 && weeks[0].start === oldest };
}

// One address and nothing that a mailto: would read as more: no separator, no scheme (:), no
// control or invisible character, and a domain without the marks that start a parameter
const ADDRESS = /^[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}@,;:<>"]+@[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}@,;:<>"?&#%/\\]+$/u;

// Half of a surrogate pair would make encodeURIComponent throw
const encode = (text: string) => encodeURIComponent(text.replace(/\p{Surrogate}/gu, '\ufffd'));

/**
 * Cuts the email field at commas, semicolons and spaces. A piece that is an email address comes
 * with a link that answers it; any other, the separators included, comes with `null`. Joined,
 * the pieces give back the field as the visitor wrote it.
 *
 * A visitor typed the field and the subject, so a link holds one recipient and the subject, on
 * one line, and nothing else.
 */
export function replyLinks(email: string, subject: string) {
  const query = `?subject=${encode(`Re: ${subject.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')}`)}`;
  return email.split(/([\s,;]+)/).filter(Boolean).map((text) => ({
    text,
    href: ADDRESS.test(text) ? `mailto:${encode(text).replace('%40', '@')}${query}` : null,
  }));
}
