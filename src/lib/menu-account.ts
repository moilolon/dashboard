// The account entry of the menu and the panel it opens, and how a button of the menu opens its panel.
// Who is signed in, and when to draw it again, is of menu.ts.

import { esc, page, t } from './format.ts';
import { LOGIN, LOGOUT } from './home.ts';
import { html, icon, signInHtml, type Words } from './menu-markup.ts';
import type { User } from './session.ts';

const loginUrl = () => `${LOGIN}?next=${encodeURIComponent(location.href)}`;

/**
 * A button of the bottom of the menu and the panel it opens: a click outside closes it, and so
 * only one is open at a time. Escape closes it too and goes back to the button.
 */
export function popup(button: HTMLElement, panel: HTMLElement, opening: () => void, signal?: AbortSignal) {
  const open = (show: boolean) => {
    panel.hidden = !show;
    button.setAttribute('aria-expanded', String(show));
    if (show) {
      opening();
    }
  };
  button.addEventListener('click', () => open(panel.hidden), { signal });
  document.addEventListener('click', (event) => {
    // The path was set at the click, before the panel drew its buttons again
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(button)) {
      open(false);
    }
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      open(false);
      button.focus();
    }
  }, { signal });
  return open;
}

/**
 * The account entry: a link to the sign-in, or who is signed in and the way out. `label` is how their
 * role is called, which only the server says: without one there is no line for it. `next` is where
 * signing out goes. `drawn` ends the listeners of the panel when the entry is drawn again. With
 * `painted`, the entry is already in the page as it has to be, and stays.
 */
export function renderAccount(user: User | null, label: Words | null, next: () => string, drawn: AbortSignal, painted = false) {
  const slot = document.getElementById('account')!;
  const panel = document.getElementById('account-panel')!;
  // Whoever had the keyboard on the entry, or in its panel, keeps it on what replaces it
  const active = document.activeElement;
  const inPanel = !!active && panel.contains(active);
  const focused = inPanel || (!!active && active === document.getElementById('account-entry'));
  // An open panel stays open while there is somebody to show in it
  const wasOpen = !panel.hidden;
  panel.hidden = true;
  if (!user) {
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
    return;
  }

  if (!painted) {
    slot.innerHTML = html.account(user, t('account.of'), icon('user'));
  }
  const button = document.getElementById('account-entry')!;
  const role = label ? `<div class="role">${esc(label[page.lang])}</div>` : '';
  panel.innerHTML = `<div class="profile"><span class="picture">${html.avatar(user.avatar, icon('user'))}</span><div class="about"><div class="name" title="${esc(user.name)}">${esc(user.name)}</div>${role}</div></div>`
    + `<form method="post" action="${LOGOUT}"><input type="hidden" name="next" id="account-next"><button type="submit">${icon('out')}${t('account.out')}</button></form>`;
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
  }, drawn);
  if (wasOpen) {
    open(true);
  }
  if (focused) {
    (inPanel && wasOpen ? panel.querySelector('button')! : button).focus();
  }
}
