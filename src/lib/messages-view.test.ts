import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type Filters, inPeriod, type Item, matches, NO_FILTERS, perWeek, replyLinks, statistics } from './messages-view.ts';
import { searchText } from './search.ts';

// A Tuesday. Times are at noon, so the day is the same in any time zone
const TODAY = '2026-12-22';
const at = (date: string) => `${date}T12:00:00`;
const item = (date: string, status = 'sent', fields = ['Ana', 'ana@example.com', 'Hello', 'A text']): Item => ({ status, created: at(date), text: searchText(fields) });
const filtered = (items: Item[], filters: Partial<Filters>) => items.filter((i) => matches(i, { ...NO_FILTERS, ...filters }, TODAY));

describe('the search', () => {
  const lucia = item('2026-12-20', 'sent', ['Lucía Peña', 'lucia@ejemplo.es', 'Cotización', 'Quería preguntar por el diseño']);

  it('looks in the name, the email, the subject and the text', () => {
    for (const text of ['lucía', 'ejemplo.es', 'cotiz', 'preguntar']) {
      assert.equal(filtered([lucia], { text }).length, 1, text);
    }
    assert.equal(filtered([lucia], { text: 'nothing' }).length, 0);
  });

  it('ignores case, accents and the spaces around', () => {
    for (const text of ['LUCIA', 'peña', 'COTIZACIÓN', '  DISEÑO ']) {
      assert.equal(filtered([lucia], { text }).length, 1, text);
    }
  });

  it('does not take "n" for "ñ"', () => {
    for (const text of ['pena', 'diseno']) {
      assert.equal(filtered([lucia], { text }).length, 0, text);
    }
  });

  it('does not run from one field into the next', () => {
    assert.equal(filtered([lucia], { text: 'peña lucia' }).length, 0);
  });
});

describe('the filters', () => {
  const items = [
    item('2026-12-22', 'pending'),
    item('2026-12-15', 'failed'),
    item('2026-12-14', 'sent'),
    item('2026-11-22', 'sent'),
    item('2026-11-21', 'failed'),
    item('2026-01-01', 'sent'),
    item('2025-12-31', 'sent'),
  ];

  it('keeps everything without filters', () => {
    assert.equal(filtered(items, {}).length, items.length);
  });

  it('by state of the notification', () => {
    assert.equal(filtered(items, { status: 'sent' }).length, 4);
    assert.equal(filtered(items, { status: 'pending' }).length, 1);
    assert.equal(filtered(items, { status: 'failed' }).length, 2);
  });

  it('by the last 7 days', () => {
    assert.equal(filtered(items, { period: '7' }).length, 2);
    assert.ok(inPeriod(at('2026-12-15'), '7', TODAY));
    assert.ok(!inPeriod(at('2026-12-14'), '7', TODAY));
  });

  it('by the last 30 days', () => {
    assert.equal(filtered(items, { period: '30' }).length, 4);
  });

  it('by this year', () => {
    assert.equal(filtered(items, { period: 'year' }).length, 6);
  });

  it('all at once', () => {
    assert.equal(filtered(items, { status: 'failed', period: '7', text: 'ana' }).length, 1);
    assert.equal(filtered(items, { status: 'failed', period: '7', text: 'nobody' }).length, 0);
  });
});

describe('the statistics', () => {
  const items = [item('2026-12-22', 'pending'), item('2026-12-01', 'failed'), item('2026-10-01')];
  const figures = (list: Item[], filters: Partial<Filters> = {}, total: number | null = list.length, more = false) => statistics(list, { ...NO_FILTERS, ...filters }, total, more, TODAY);

  it('counts the total, the last 30 days, the unsent and the last arrival', () => {
    assert.deepEqual(figures(items), {
      total: { n: 3, plus: false },
      recent: { n: 2, plus: false },
      failed: 1,
      pending: 1,
      last: at('2026-12-22'),
    });
  });

  it('with no messages', () => {
    assert.deepEqual(figures([]), { total: { n: 0, plus: false }, recent: { n: 0, plus: false }, failed: 0, pending: 0, last: null });
  });

  it('follows the state', () => {
    assert.deepEqual(figures(items, { status: 'failed' }), { total: { n: 1, plus: false }, recent: { n: 1, plus: false }, failed: 1, pending: 0, last: at('2026-12-01') });
  });

  it('follows the period', () => {
    assert.deepEqual(figures(items, { period: '7' }), { total: { n: 1, plus: false }, recent: { n: 1, plus: false }, failed: 0, pending: 1, last: at('2026-12-22') });
  });

  it('follows the search, also when nothing matches', () => {
    assert.equal(figures(items, { text: 'ana' }).total.n, 3);
    assert.deepEqual(figures(items, { text: 'nobody' }), { total: { n: 0, plus: false }, recent: { n: 0, plus: false }, failed: 0, pending: 0, last: null });
  });

  it('takes the total of the database when some are left out and nothing filters', () => {
    assert.deepEqual(figures(items, {}, 500, true).total, { n: 500, plus: false });
    assert.deepEqual(figures(items, { text: '  ' }, 500, true).total, { n: 500, plus: false });
  });

  it('with an unknown total, says there can be more only when some may be left out', () => {
    assert.deepEqual(figures(items, {}, null, false).total, { n: 3, plus: false });
    assert.deepEqual(figures(items, {}, null, true).total, { n: 3, plus: true });
  });

  it('says a filtered count can be more only when the period reaches the oldest one here', () => {
    assert.deepEqual(figures(items, { status: 'failed' }, 500, true).total, { n: 1, plus: true });
    assert.deepEqual(figures(items, { period: 'year' }, 500, true).total, { n: 3, plus: true });
    assert.deepEqual(figures(items, { period: '30' }, 500, true).total, { n: 2, plus: false });
  });

  it('says the last 30 days can be more when all those here are that recent', () => {
    assert.deepEqual(figures(items.slice(0, 2), {}, 500, true).recent, { n: 2, plus: true });
    assert.deepEqual(figures(items.slice(0, 2), { status: 'failed' }, 500, true).recent, { n: 1, plus: true });
    assert.deepEqual(figures(items.slice(0, 2), { period: '7' }, 500, true).recent, { n: 1, plus: false });
    assert.deepEqual(figures(items, {}, 500, true).recent, { n: 2, plus: false });
  });
});

describe('the messages of each week', () => {
  it('has 8 weeks at least, from Monday, ending in this one', () => {
    const { weeks, older } = perWeek([item('2026-12-22'), item('2026-12-21'), item('2026-12-20')], TODAY);
    assert.equal(weeks.length, 8);
    assert.deepEqual(weeks.slice(-2), [{ start: '2026-12-14', count: 1 }, { start: '2026-12-21', count: 2 }]);
    assert.equal(older, 0);
  });

  it('reaches the oldest message', () => {
    assert.equal(perWeek([item('2026-10-01')], TODAY).weeks[0].start, '2026-09-28');
  });

  it('stops at 26 weeks and counts what is older', () => {
    const some = perWeek([item('2026-12-22'), item('2026-04-16'), item('2024-01-01')], TODAY);
    assert.equal(some.weeks.length, 26);
    assert.equal(some.older, 2);
    // One message, 250 days old: none in the chart, and it says why
    const all = perWeek([item('2026-04-16')], TODAY);
    assert.ok(all.weeks.every((week) => week.count === 0));
    assert.equal(all.older, 1);
  });

  it('starts at the oldest one loaded when some are left out, whatever the filters leave', () => {
    const loaded = [item('2026-12-22'), item('2026-12-10', 'failed')];
    const all = perWeek(loaded, TODAY, loaded, true);
    assert.deepEqual(all.weeks.map((week) => week.start), ['2026-12-07', '2026-12-14', '2026-12-21']);
    assert.ok(all.partial);
    assert.deepEqual(perWeek([loaded[0]], TODAY, loaded, true).weeks.map((week) => week.count), [0, 0, 1]);
    assert.ok(!perWeek(loaded, TODAY).partial);
    // A search with no match: no note about a week beside the no-match text
    assert.ok(!perWeek([], TODAY, loaded, true).partial);
    const old = [item('2024-01-01')];
    assert.ok(!perWeek(old, TODAY, old, true).partial);
  });
});

describe('the reply links', () => {
  const hrefs = (email: string, subject = 's') => replyLinks(email, subject).map((piece) => piece.href);
  const to = (address: string) => `mailto:${address}?subject=Re%3A%20s`;

  it('answers one address with Re: and the subject', () => {
    assert.deepEqual(replyLinks('ana@example.com', 'Hello there'), [{ text: 'ana@example.com', href: 'mailto:ana@example.com?subject=Re%3A%20Hello%20there' }]);
  });

  it('gives each of two or three addresses its own link', () => {
    assert.deepEqual(hrefs('ana@example.com, eve@example.com'), [to('ana@example.com'), null, to('eve@example.com')]);
    assert.deepEqual(hrefs(' a@x.es;b@y.es  c@z.es, '), [null, to('a@x.es'), null, to('b@y.es'), null, to('c@z.es'), null]);
  });

  it('leaves what is not an address without a link', () => {
    assert.deepEqual(replyLinks('Ana ana@example.com; phone', 's'), [
      { text: 'Ana', href: null },
      { text: ' ', href: null },
      { text: 'ana@example.com', href: to('ana@example.com') },
      { text: '; ', href: null },
      { text: 'phone', href: null },
    ]);
  });

  it('keeps what was written, separators too', () => {
    for (const email of ['a@x.es,b@y.es', ' a@x.es ;  Ana ', ' ,; ', '']) {
      assert.equal(replyLinks(email, 's').map((piece) => piece.text).join(''), email);
    }
    assert.deepEqual(hrefs(' ,; '), [null]);
  });

  it('takes no other scheme, parameter or wrapper as an address', () => {
    for (const email of ['ana', 'a@b.com?bcc=c@d.com', 'a@b.com&cc=c', 'a@b.com%0Abcc', 'mailto:a@b.com', 'javascript:alert(1)@x', 'https://example.com', '<a@b.com>', 'a@b@c.com', 'a\u0000@b.com', 'a\u202e@b.com', 'a\u3164@b.com', 'a@b\u3164.com']) {
      assert.deepEqual(hrefs(email), [null], email);
    }
  });

  it('encodes what could add recipients or parameters', () => {
    assert.deepEqual(hrefs('ana+web@example.com'), [to('ana%2Bweb@example.com')]);
    assert.deepEqual(hrefs('a?bcc=x@example.com'), [to('a%3Fbcc%3Dx@example.com')]);
    assert.deepEqual(hrefs('a%0Abcc@example.com'), [to('a%250Abcc@example.com')]);
    assert.deepEqual(hrefs('ana@example.com', 'a&bcc=eve@example.com'), ['mailto:ana@example.com?subject=Re%3A%20a%26bcc%3Deve%40example.com']);
  });

  it('keeps line breaks out of the link', () => {
    assert.deepEqual(hrefs('ana@example.com\r\nbcc:eve@example.com'), [to('ana@example.com'), null, null]);
    assert.deepEqual(hrefs('ana@example.com', 'a\r\nBcc: x\u2028y'), ['mailto:ana@example.com?subject=Re%3A%20a%20Bcc%3A%20x%20y']);
  });

  it('does not fail on half a character', () => {
    assert.match(replyLinks('ana@example.com', '\ud800')[0].href!, /^mailto:/);
  });
});
