import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// The layout needs a browser to be measured; this only guards the rules of the stylesheet. With
// the menu as a bar, the body is a grid of two rows at least as tall as the window: without
// these, both rows stretch and a short page gets a very tall bar.
const css = readFileSync('src/app/globals.css', 'utf8').replaceAll('\r\n', '\n');

describe('the top bar', () => {
  it('keeps its own height on a narrow window', () => {
    assert.match(css, /@media \(max-width: 800px\) \{\n {2}body \{[^}]*grid-template-rows: auto 1fr;/);
  });

  it('keeps its own height with the menu set at the top', () => {
    assert.match(css, /^:root\[data-menu="top"\] body \{[^}]*grid-template-rows: auto 1fr;/m);
  });

  it('leaves the embedded page, which has no menu, on a row of the whole window', () => {
    assert.match(css, /^:root\[data-embed="true"\] body \{[^}]*grid-template-rows: none;/m);
  });

  it('puts the embed rule after the menu one, which it beats only by coming later', () => {
    const top = css.indexOf('\n:root[data-menu="top"] body {');
    const embed = css.indexOf('\n:root[data-embed="true"] body {');
    assert.ok(top !== -1 && embed > top);
  });
});

describe('the menu before its script draws it', () => {
  it('has its place in the HTML of every page', () => {
    for (const file of ['page.tsx', 'groceries/page.tsx', 'messages/page.tsx']) {
      assert.match(readFileSync(`src/app/${file}`, 'utf8'), /<aside id="menu" className="menu" \/>/, file);
    }
  });

  it('keeps the height of the bar, of one row and of the two of a phone', () => {
    assert.match(css, /^:root\[data-menu="top"\] \.menu:empty \{ min-height: 50px; \}/m);
    assert.match(css, /@media \(max-width: 520px\) \{\n[^@]*\.menu:empty \{ min-height: 85px; \}/);
    assert.match(css, /@media \(max-width: 430px\) \{\n[^@]*\.menu:empty \{ min-height: 87px; \}/);
    // Both weigh the same: the phone's comes later to win
    assert.ok(css.indexOf('min-height: 85px') < css.indexOf('min-height: 87px'));
  });
});

describe('the bar on a phone', () => {
  it('moves the bottom of the menu in the document at the width the stylesheet moves it on screen', () => {
    const width = readFileSync('src/lib/menu.ts', 'utf8').match(/const PHONE = '\(max-width: (\d+)px\)';/)![1];
    assert.match(css, new RegExp(`@media \\(max-width: ${width}px\\) \\{\\n[^@]*\\.menu \\.bottom \\{ order: -1;`));
  });
});
