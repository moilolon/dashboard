import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { innerAddress } from './navigation.ts';

const here = (pathname = '/') => ({ href: `https://dashboard.moilolon.com${pathname}`, origin: 'https://dashboard.moilolon.com', pathname });
type Click = Parameters<typeof innerAddress>[0];

// A click on something inside a link with these attributes
const click = (attributes: Record<string, string> | null, event: Partial<Click> = {}) => ({
  defaultPrevented: false,
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  target: { closest: () => attributes && { getAttribute: (name: string) => attributes[name] ?? null, hasAttribute: (name: string) => name in attributes } },
  ...event,
}) as unknown as Click;

describe('a click on a link', () => {
  it('goes to another panel within the site, with its query string', () => {
    assert.equal(innerAddress(click({ href: '/groceries/' }), here()), '/groceries/');
    assert.equal(innerAddress(click({ href: '/groceries/?p=mercadona%3A1' }), here('/index.html')), '/groceries/?p=mercadona%3A1');
    assert.equal(innerAddress(click({ href: '/' }), here('/groceries/index.html')), '/');
  });

  it('is the browser\'s, with a full load, when either end is a private page', () => {
    for (const [from, to] of [['/', '/p/messages/'], ['/groceries/', '/p/messages/'], ['/p/messages/', '/'], ['/p/messages/', '/groceries/?p=x'], ['/p/messages', '/p/messages/']]) {
      assert.equal(innerAddress(click({ href: to }), here(from)), null, `${from} to ${to}`);
    }
  });

  it('is the browser\'s to follow when it goes anywhere else, or to the same page', () => {
    for (const href of ['https://moilolon.com/', 'https://moilolon.com/groceries/', '//evil.example/groceries/', 'mailto:ana@example.com', '/groceries/prices.json', '/nothing/']) {
      assert.equal(innerAddress(click({ href }), here()), null, href);
    }
    assert.equal(innerAddress(click({ href: '/' }), here('/index.html')), null);
    assert.equal(innerAddress(click(null), here()), null);
    assert.equal(innerAddress(click({ href: '/groceries/', target: '_blank' }), here()), null);
    assert.equal(innerAddress(click({ href: '/groceries/', download: '' }), here()), null);
  });

  it('is the browser\'s with a key or another button, or when somebody has taken it', () => {
    for (const event of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
      assert.equal(innerAddress(click({ href: '/groceries/' }, event), here()), null, JSON.stringify(event));
    }
  });
});
