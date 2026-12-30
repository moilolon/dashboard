import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { html, signInHtml, unknownHtml } from './menu-markup.ts';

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

  // Measured in a browser: without this the bar went to two rows when the scrollbar came
  it('goes to a second row at the same widths with a scrollbar and without', () => {
    for (const [bar, entry] of [[/\n {2}\.menu \{[^}]*padding: 8px (\d+)px;/, /\n {2}\.menu \.entries a:last-child \{ margin-right: max\(0px, 100% \+ (\d+)px - 100vw \+ 17px\); \}/], [/\n:root\[data-menu="top"\] \.menu \{[^}]*padding: 8px (\d+)px;/, /\n:root\[data-menu="top"\] \.menu \.entries a:last-child \{ margin-right: max\(0px, 100% \+ (\d+)px - 100vw \+ 17px\); \}/]]) {
      // The entry adds back the padding of both sides of the bar
      assert.equal(Number(css.match(entry)![1]), 2 * Number(css.match(bar)![1]));
    }
    assert.doesNotMatch(css, /scrollbar-gutter/, 'it leaves an empty strip on a short page');
  });

  // Measured in a browser: with the first selector alone, the bar changed height at some widths between 560
  // and 710px when the name gave way to «Account», and when it came back
  it('has two rows from the start with a session, whoever home says it is of and when it cannot tell', () => {
    assert.match(css, /@media \(min-width: 431px\) and \(max-width: 760px\) \{\n {2}:root\[data-visitor="unknown"\] \.menu \.bottom, \.menu \.bottom:has\(button#account-entry\) \{ flex: 0 0 calc\(100% - 200px\); justify-content: flex-end; \}/);
    // Whoever has a session has a button for entry, and only they do
    for (const entry of [html.account({ name: 'Ana', avatar: null, role: null }, '{name}', ''), unknownHtml.en, unknownHtml.es]) {
      assert.match(entry, /^<button [^>]*id="account-entry"/);
    }
    assert.match(signInHtml('/'), /^<a [^>]*id="account-entry"/);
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

describe('the grids of cards', () => {
  // Measured in a browser: with a bare minmax(360px, 1fr), groceries was 372px wide in any narrower window
  it('have no column wider than the page in a window of 320px', () => {
    const sides = Number(css.match(/@media \(max-width: 800px\) \{[^@]*\n {2}\.page \{ padding: \d+px (\d+)px /)![1]);
    // The scrollbar takes up to 17px
    const room = 320 - 17 - 2 * sides;
    const columns = [...css.matchAll(/^\s*(\S.*?) \{[^}]*repeat\(auto-(?:fit|fill), minmax\((min\((\d+)px, 100%\)|(\d+)px), /gm)];
    assert.equal(columns.length, css.match(/repeat\(auto-/g)!.length, 'a grid is written in a way that this test does not read');
    for (const [, grid, least, , bare] of columns) {
      assert.ok(!bare || Number(bare) <= room, `${grid} asks for ${least}, and the page has ${room}px: min(${least}, 100%)`);
    }
  });
});

describe('the filters of the messages', () => {
  // Measured in a browser: in Spanish the four statuses ran into the margin of a window of 300px with a scrollbar
  it('go to a second row where their buttons do not fit in one', () => {
    const messages = readFileSync('src/app/p/messages/messages.css', 'utf8').replaceAll('\r\n', '\n');
    assert.match(messages, /@media \(max-width: 500px\) \{\n[^@]*\.filters \.button-group \{[^}]*flex-wrap: wrap;/);
  });
});

describe('the room of what is drawn later', () => {
  it('is as tall as a chart until it is drawn', () => {
    const height = readFileSync('src/lib/charts.ts', 'utf8').match(/options\.height \|\| (\d+)/)![1];
    assert.match(css, new RegExp(`^\\.grid\\.two \\.chart:empty \\{ min-height: ${height}px; \\}`, 'm'));
  });

  it('is longer than the window until the products come, so that the scrollbar is there', () => {
    assert.match(css, /^#products:empty \{ min-height: 100vh; \}/m);
  });

  it('is that of the link back in a page that is embedded, and none in the others', () => {
    assert.match(css, /^:root:not\(\[data-embed="true"\]\) \.back \{ display: none; \}/m);
  });
});

describe('the texts of the menu', () => {
  it('show in one language, English until the settings are applied', () => {
    assert.match(css, /^:root:not\(\[data-lang="es"\]\) \[data-lang-text="es"\], :root\[data-lang="es"\] \[data-lang-text="en"\] \{ display: none; \}/m);
  });
});

describe('the bar on a phone', () => {
  it('moves the bottom of the menu in the document at the width the stylesheet moves it on screen', () => {
    const width = readFileSync('src/lib/menu.ts', 'utf8').match(/const PHONE = '\(max-width: (\d+)px\)';/)![1];
    assert.match(css, new RegExp(`@media \\(max-width: ${width}px\\) \\{\\n[^@]*\\.menu \\.bottom \\{ order: -1;`));
  });
});
