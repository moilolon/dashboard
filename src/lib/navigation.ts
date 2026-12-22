// Going from a panel to another without loading the page again, so that the menu stays where it is.
// The links are plain ones (the menu's and the ones the pages draw): without this script, or
// embedded, the browser follows them.

import { entryAt } from './menu-markup.ts';

type Click = Pick<MouseEvent, 'defaultPrevented' | 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'target'>;

/** Where a click goes within the site, or null when it is the browser's to follow. */
export function innerAddress(event: Click, here: { href: string; origin: string; pathname: string }) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = (event.target as Element).closest('a');
  const address = link?.getAttribute('href');
  if (!link || !address || link.getAttribute('target') || link.hasAttribute('download')) {
    return null;
  }
  const url = new URL(address, here.href);
  const entry = url.origin === here.origin ? entryAt(url.pathname) : undefined;
  // The link of the page shown loads it again, with its data
  return entry && entry !== entryAt(here.pathname) ? url.pathname + url.search + url.hash : null;
}

export function followLinks(go: (address: string) => void, signal: AbortSignal) {
  document.addEventListener('click', (event) => {
    const address = innerAddress(event, location);
    if (address) {
      event.preventDefault();
      go(address);
    }
  }, { signal });
  // Back and Forward show a page as it was kept in memory. A private one is asked of the server
  // again, which is its gate: the session may have ended meanwhile. This goes before the listener
  // of Next.js, which would show it.
  window.addEventListener('popstate', (event) => {
    if (entryAt(location.pathname)?.private) {
      event.stopImmediatePropagation();
      location.reload();
    }
  }, { signal, capture: true });
}
