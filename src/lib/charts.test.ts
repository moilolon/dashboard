import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import ts from 'typescript';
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

/** Every node of a file, as TypeScript reads it: comments and line breaks make no difference. */
function nodesOf(file: string) {
  const nodes: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    nodes.push(node);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest));
  return nodes;
}

/** The files a file imports in any form, types included, from the root of the repo. */
const importsOf = (file: string) => nodesOf(file).flatMap((node) => {
  let from: ts.Node | undefined;
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    from = node.moduleSpecifier;
  } else if (ts.isImportTypeNode(node)) {
    from = ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument;
  } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    from = node.arguments[0];
  }
  if (!from) {
    return [];
  }
  assert.ok(ts.isStringLiteralLike(from), `${file} imports a path that is only known when it runs`);
  // Not a package either: `createRequire` of node:module would bring any file
  assert.match(from.text, /^(\.\.?|@)\//, `${file} imports something that is not of the repo`);
  return [from.text.startsWith('@/') ? path.posix.join('src', from.text.slice(2)) : path.posix.join(path.posix.dirname(file), from.text)];
});

describe('the charts', () => {
  it('do not depend on the prices, nor through what they import', () => {
    const reached = new Set<string>();
    const follow = (file: string) => {
      if (reached.has(file)) {
        return;
      }
      assert.doesNotMatch(file, /price|groceries/, `reached after ${[...reached].join(', ')}`);
      reached.add(file);
      importsOf(file).forEach(follow);
    };
    follow('src/lib/charts.ts');
    assert.ok(reached.has('src/lib/format.ts'), 'the imports are followed');
  });

  it('do not name them either, as a copy of their rules would', () => {
    const words = nodesOf('src/lib/charts.ts').filter((node) => ts.isIdentifier(node) || ts.isStringLiteralLike(node)).map((node) => node.text);
    assert.ok(words.includes('sparkline'), 'the names are read');
    assert.deepEqual(words.filter((word) => /price|groceries/i.test(word)), []);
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

  it('keeps every point below zero inside the frame, with the axis from the lowest to the highest', () => {
    for (const [name, values, labels] of [
      ['on both sides of zero', [-5, 10, 0], ['-8.0 °C', '2.5 °C', '13.0 °C']],
      ['all below', [-10, -20, -15], ['-22.0 °C', '-15.0 °C', '-8.0 °C']],
      ['all the same', [-10, -10], ['-10.0 °C', '-10.0 °C', '-10.0 °C']],
      ['all below and close to zero, where the axis ends', [-10, -1], ['-11.8 °C', '-5.9 °C', '0.0 °C']],
      ['up to zero', [-10, 0], ['-12.0 °C', '-6.0 °C', '0.0 °C']],
    ] as const) {
      const { box, axis } = newBox();
      lineChart(box, values.map((value, i) => ({ date: `2026-01-0${i + 1}`, value })), { format: degrees });
      assert.deepEqual(axis(), labels, name);
      const heights = [...box.innerHTML.match(/ d="([^"]*)"/)![1].matchAll(/[,V]([^HV]+)/g)].map((m) => Number(m[1]));
      assert.equal(heights.length, values.length, name);
      // The frame goes from 10, at the top, to 188
      assert.ok(heights.every((y) => y >= 10 && y <= 188), `${name}: ${heights}`);
    }
  });

  it('leaves room around a single value, with the lower ones at the bottom', () => {
    for (const [value, labels] of [
      [10, ['9.96', '10.00', '10.04']],
      [0, ['0.00', '0.10', '0.20']],
      [-10, ['-10.04', '-10.00', '-9.96']],
    ] as const) {
      const { box, axis } = newBox();
      lineChart(box, series(['2026-01-01', value]), { format: (v) => v.toFixed(2) });
      assert.deepEqual(axis(), labels);
    }
  });

  it('writes no sign on a value that is written as zero', () => {
    // The middle of the axis is -0.005
    const middle = series(['2026-01-01', -16.77], ['2026-01-02', 16.76]);
    const { box, axis } = newBox();
    lineChart(box, middle);
    assert.deepEqual(axis(), ['-€23.48', '€0.00', '€23.47']);
    lineChart(box, middle, { format: degrees });
    assert.deepEqual(axis(), ['-23.5 °C', '0.0 °C', '23.5 °C']);
    const small = newBox();
    lineChart(small.box, series(['2026-01-01', -3], ['2026-01-02', -0.004]));
    assert.equal(small.pointed(), '€0.00 · since 2 Jan 26');
  });

  it('starts its axis at zero, and no lower, when no value is below', () => {
    const { box } = newBox();
    lineChart(box, series(['2026-01-01', 0], ['2026-01-03', 10], ['2026-01-05', 5]), { format: degrees });
    assert.equal(box.innerHTML, `<svg viewBox="0 0 600 210" role="img" aria-label="Trend">
    <g class="axis"><line class="grid-y" x1="54" x2="588" y1="188" y2="188"/><text x="46" y="191" text-anchor="end">0.0 °C</text><line class="grid-y" x1="54" x2="588" y1="99" y2="99"/><text x="46" y="102" text-anchor="end">6.0 °C</text><line class="grid-y" x1="54" x2="588" y1="10" y2="10"/><text x="46" y="13" text-anchor="end">12.0 °C</text><text x="54" y="205">1 Jan 26</text><text x="588" y="205" text-anchor="end">5 Jan 26</text></g>
    <path class="line " d="M54,188H321V39.66666666666666H588V113.83333333333331H588"/><circle class="mark " r="4" cx="321" cy="39.66666666666666"/>
    <line class="cursor" y1="10" y2="188" visibility="hidden"/>
    <rect x="54" y="10" width="534" height="178" fill="transparent"/>
  </svg><div class="tip" hidden></div>`);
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

  it('leaves out the points after that date', () => {
    const points = series(['2026-01-01', 20], ['2026-01-06', 22], ['2026-01-11', 21], ['2026-01-12', 90]);
    assert.match(sparkline(points, '2026-01-11'), /<path d="M2,19H42V3H82V11H82"\/>/, 'the one of the date itself stays');
    assert.equal(sparkline(points, '2026-01-05'), '', 'only the first is left');
  });

  it('is flat for equal values', () => {
    assert.match(sparkline(series(['2026-01-01', 20], ['2026-01-06', 20]), '2026-01-11'), /<path d="M2,19H42V19H82"\/>/);
  });

  it('covers at least a day, also when it ends on the day it starts', () => {
    assert.match(sparkline(series(['2026-01-01', 20], ['2026-01-01', 22]), '2026-01-01'), /<path d="M2,19H2V3H82"\/>/);
  });

  it('is hidden from screen readers', () => {
    assert.match(sparkline(series(['2026-01-01', 20], ['2026-01-06', 22]), '2026-01-11'), /^<svg [^>]*aria-hidden="true"/);
  });

  it('is nothing with fewer than two points', () => {
    assert.equal(sparkline(series(['2026-01-01', 20]), '2026-01-11'), '');
    assert.equal(sparkline([], '2026-01-11'), '');
  });
});
