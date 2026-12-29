// The account entry of the menu and the panel it opens.
// Who is signed in, and when to draw it again, is of menu.ts.

import { esc, page, t } from './format.ts';
import { LOGIN, LOGOUT } from './home.ts';
import { html, icon, signInHtml, unknownHtml, type Words } from './menu-markup.ts';
import { popup } from './menu-popup.ts';
import { UNKNOWN, type User } from './session.ts';

const loginUrl = () => `${LOGIN}?next=${encodeURIComponent(location.href)}`;

/**
 * The account entry: a link to the sign-in, or who is signed in and the way out. Of a session that home
 * could not tell it says that, with the same way out and nobody's name. `label` is how the visitor's
 * role is called, which only the server says: without one there is no line for it. `next` is where
 * signing out goes. `drawn` ends the listeners of the panel when the entry is drawn again. With
 * `painted`, the entry is already in the page as it has to be, and stays. `closed` hears each time that
 * the panel closes. Returns what opens the panel or closes it, or nothing for the link, which has none.
 */
export function renderAccount(user: User | typeof UNKNOWN | null, label: Words | null, next: () => string, drawn: AbortSignal, painted = false, closed: () => void = () => {}) {
  const slot = document.getElementById('account')!;
  const panel = document.getElementById('account-panel')!;
  // Whoever had the keyboard on the entry, or in its panel, keeps it on what replaces it
  const active = document.activeElement;
  const inPanel = !!active && panel.contains(active);
  const focused = inPanel || (!!active && active === document.getElementById('account-entry'));
  // An open panel stays open while there is somebody to show in it
  const wasOpen = !panel.hidden;
  if (!user) {
    panel.hidden = true;
    panel.innerHTML = '';
    if (!painted) {
      slot.innerHTML = signInHtml(loginUrl());
    }
    const link = document.getElementById('account-entry') as HTMLAnchorElement;
    // The address of the page may have changed since the link was drawn
    ['pointerdown', 'focus', 'click'].forEach((type) => link.addEventListener(type, () => {
      link.href = loginUrl();
    }));
    if (focused) {
      link.focus();
    }
    return undefined;
  }

  if (!painted) {
    slot.innerHTML = user === UNKNOWN ? unknownHtml[page.lang] : html.account(user, t('account.of'), icon('user'));
  }
  const button = document.getElementById('account-entry')!;
  const role = label ? `<div class="role">${esc(label[page.lang])}</div>` : '';
  const about = user === UNKNOWN
    ? `<p class="note">${t('account.unknown')}</p>`
    : `<div class="profile"><span class="picture">${html.avatar(user.avatar, icon('user'))}</span><div class="about"><div class="name" title="${esc(user.name)}">${esc(user.name)}</div>${role}</div></div>`;
  // Where a sign-out that failed is said is there from the start, and empty: that way a screen reader
  // reads what is written in it
  panel.innerHTML = `${about}<form method="post" action="${LOGOUT}"><input type="hidden" name="next" id="account-next"><button type="submit">${icon('out')}${t('account.out')}</button></form><p class="failed" id="account-failed" role="alert"></p>`;
  // A picture that does not load gives way to the icon, in the entry and in its panel
  for (const image of [button.querySelector('img'), panel.querySelector('img')]) {
    const giveWay = () => {
      image!.outerHTML = icon('user');
    };
    if (image?.complete && !image.naturalWidth) {
      // It failed before this script came
      giveWay();
    } else {
      image?.addEventListener('error', giveWay);
    }
  }
  const open = popup(button, panel, () => {
    (document.getElementById('account-next') as HTMLInputElement).value = next();
  }, drawn, closed);
  if (wasOpen) {
    open(true);
  }
  if (focused) {
    (inPanel && wasOpen ? panel.querySelector('button')! : button).focus();
  }
  return open;
}
