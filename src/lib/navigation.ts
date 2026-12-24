// Going from a panel to another without loading the page again, so that the menu stays where it is.
// The links are plain ones (the menu's and the ones the pages draw): without this script, embedded,
// or to and from a private page, the browser follows them.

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
  const shown = entryAt(here.pathname);
  // The link of the page shown loads it again, with its data. Only between public panels: a private
  // page is entered and left with a full load, for its content to end with its document.
  return entry && shown && entry !== shown ? url.pathname + url.search + url.hash : null;
}

export function followLinks(go: (address: string) => void, signal: AbortSignal) {
  document.addEventListener('click', (event) => {
    const address = innerAddress(event, location);
    if (address) {
      event.preventDefault();
      go(address);
    }
  }, { signal });
}

// A private page lives in a document of its own: no other page of the site is shown in it, and
// nothing of it is left on screen, or to be found, once the visitor goes. A browser can keep the
// whole document to show it again on Back or Forward, whatever its Cache-Control says and with no
// request to the server, when the session may have ended. So the page is emptied as it goes and
// loaded again if it comes back: the server, which is its gate, decides. It is written inline in
// the page, to be there before any other script: it must be self-contained.
export function guardPrivatePage() {
  window.addEventListener('pagehide', () => document.body.replaceChildren());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      location.reload();
    }
  });
}
export const privatePageScript = `(${guardPrivatePage.toString()})();`;
