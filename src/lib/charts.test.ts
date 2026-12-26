import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { lineChart, linesChart, type Series, sparkline } from './charts.ts';
import { setLanguage } from './format.ts';

// The charts by themselves, with points that are not prices.

const series = (...points: [string, number][]): Series[] => points.map(([date, value]) => ({ date, value }));
const degrees = (value: number) => `${value.toFixed(1)} °C`;

/** A stand-in of the box of a chart, 600 wide, which keeps what is drawn in it. */
function newBox() {
  const listeners: Record<string, (event: { clientX: number }) => void> = {};
  const tip = { hidden: true, textContent: '', offsetWidth: 0, style: {} };
  const parts: Record<string, object> = {
    'svg': { addEventListener: (type: string, listener: () => void) => (listeners[type] = listener), getBoundingClientRect: () => ({ left: 0, width: 600, height: 210 }) },
    '.cursor': { setAttribute() {} },
    '.tip': tip,
  };
  const box = { clientWidth: 600, innerHTML: '', querySelector: (selector: string) => parts[selector] };
  return {
    box: box as unknown as HTMLElement,
    /** What the axis of the values says, from the bottom. */
    axis: () => [...box.innerHTML.matchAll(/text-anchor="end">([^<]*)<\/text>/g)].slice(0, 3).map((m) => m[1]),
    /** What it says with the pointer at its right end. */
    pointed: () => {
      listeners.pointermove({ clientX: 600 });
      return tip.textContent;
    },
  };
}

describe('the charts', () => {
  it('do not depend on the prices, nor through what they import', () => {
    const reached = new Set<string>();
    const follow = (file: string) => {
      if (reached.has(file)) {
        return;
      }
      reached.add(file);
      for (const [, next] of readFileSync(`src/lib/${file}`, 'utf8').matchAll(/(?:\bfrom|\bimport|\bimport\()\s*['"`]\.\/([^'"`]+)['"`]/g)) {
        follow(next);
      }
    };
    follow('charts.ts');
    assert.ok(reached.has('format.ts'), 'the imports are followed');
    assert.deepEqual([...reached].filter((file) => /price|groceries/.test(file)), []);
  });
});

describe('a line chart', () => {
  afterEach(() => setLanguage('en'));

  const temperatures = series(['2026-01-01', 20], ['2026-01-02', 22]);

  it('writes its values as it is told, on the axis and beside the pointer', () => {
    const { box, axis, pointed } = newBox();
    lineChart(box, temperatures, { format: degrees });
    assert.deepEqual(axis(), ['19.6 °C', '21.0 °C', '22.4 °C']);
    assert.equal(pointed(), '22.0 °C · since 2 Jan 26');
    assert.doesNotMatch(box.innerHTML, /€/);
  });

  it('writes the ones of every line so', () => {
    const { box, axis, pointed } = newBox();
    linesChart(box, [{ name: 'Kitchen', series: temperatures }, { name: 'Hall', series: series(['2026-01-01', 21]) }], { format: degrees });
    assert.deepEqual(axis(), ['19.6 °C', '21.0 °C', '22.4 °C']);
    assert.equal(pointed(), '2 Jan 26 · Kitchen 22.0 °C · Hall 21.0 °C');
  });

  it('writes money when it is not told, in the language of the page', () => {
    for (const [lang, values, tip] of [
      ['en', ['€19.60', '€21.00', '€22.40'], '€22.00 · since 2 Jan 26'],
      ['es', ['19,60 €', '21,00 €', '22,40 €'], '22,00 € · desde el 2 ene 26'],
    ] as const) {
      setLanguage(lang);
      const { box, axis, pointed } = newBox();
      lineChart(box, temperatures);
      assert.deepEqual(axis().map((text) => text.replaceAll('\u00a0', ' ')), values);
      assert.equal(pointed().replaceAll('\u00a0', ' '), tip);
    }
  });

  it('writes what the format gives as text, never as HTML', () => {
    const { box, axis } = newBox();
    lineChart(box, temperatures, { format: () => '<1 & "more"' });
    assert.deepEqual(axis(), Array(3).fill('&lt;1 &amp; &quot;more&quot;'));
  });
});

describe('a small chart', () => {
  it('goes from the first point of its series to the date it is given', () => {
    // 80 wide from 2, for ten days: half way on the 6th
    assert.match(sparkline(series(['2026-01-01', 20], ['2026-01-06', 22]), '2026-01-11'), /<path d="M2,19H42V3H82"\/>/);
  });

  it('is nothing for a series that has not changed, or has no point', () => {
    assert.equal(sparkline(series(['2026-01-01', 20]), '2026-01-11'), '');
    assert.equal(sparkline([], '2026-01-11'), '');
  });
});
