// The life of the menu: its two panels, the account entry and what home says of the visitor. Its
// HTML comes with the page (menu-markup.ts), and it stays while the visitor goes from a panel to
// another: startMenu() runs once per load and show() on every page after that.

import { esc, page, setup, t } from './format.ts';
import { type Entry, entryAt, groupsFor, html, icon, LOGIN, LOGOUT, OWNER_MENU, signInHtml } from './menu-markup.ts';
import { hasSession, readSession, rememberedUser, rememberUser, type User } from './session.ts';
import { LANGUAGE_NAMES, readSettings, saveSetting, SETTINGS, SWATCHES, type Settings } from './settings.ts';

/** Where signing out goes: this page, or the summary when this one is private. */
export function logoutNext(entry: Entry | undefined, address: string) {
  return entry?.private ? new URL('/', address).href : address;
}

const loginUrl = () => `${LOGIN}?next=${encodeURIComponent(location.href)}`;

// The width under which the stylesheet puts the bottom of the menu before the pages
const PHONE = '(max-width: 430px)';

// The keyboard follows the document, not the order of the stylesheet: on a phone the bottom of the
// menu moves before the pages there too
function followWidth(menu: HTMLElement) {
  const phone = window.matchMedia(PHONE);
  const arrange = () => {
    const bottom = document.getElementById('bottom')!;
    const focused = document.activeElement as HTMLElement | null;
    menu.insertBefore(bottom, phone.matches ? document.getElementById('entries') : null);
    // Moving an element takes the focus from it
    if (focused && bottom.contains(focused)) {
      focused.focus();
    }
  };
  phone.addEventListener('change', arrange);
  arrange();
}

// A button of the bottom of the menu and the panel it opens: a click outside closes it, and so
// only one is open at a time. Escape closes it too and goes back to the button.
function popup(button: HTMLElement, panel: HTMLElement, opening: () => void, signal?: AbortSignal) {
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

// The account entry: a link to the sign-in, or who is signed in and the way out. `drawn` ends
// the listeners of the panel when the entry is drawn again. With `painted`, the entry is already
// in the page as it has to be, and stays.
function renderAccount(user: User | null, entry: () => Entry | undefined, drawn: AbortSignal, painted = false) {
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
  // Home gives a name, a picture and a role: only the owner's role says something to them
  const role = user.role === 'owner' ? `<div class="role">${t('account.owner')}</div>` : '';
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
    (document.getElementById('account-next') as HTMLInputElement).value = logoutNext(entry(), location.href);
  }, drawn);
  if (wasOpen) {
    open(true);
  }
  if (focused) {
    (inPanel && wasOpen ? panel.querySelector('button')! : button).focus();
  }
}

const sameUser = (a: User | null, b: User | null) => a?.name === b?.name && a?.avatar === b?.avatar && a?.role === b?.role;

/** Starts the menu of the page at `path`, and returns what tells it that another page is shown. */
export function startMenu(path: string) {
  setup();
  let entry = entryAt(path);

  // Embedded there is no menu: the other pages get a link back to the summary, unless the build wrote it.
  if (page.embed) {
    if (entry && entry.id !== 'summary' && !document.querySelector('.page .back')) {
      document.querySelector('.page')?.insertAdjacentHTML('afterbegin', `<a class="back" href="/">${icon('back')}${t('summary.back')}</a>`);
    }
    return () => {};
  }

  // The name of the site is the switcher shared with the other sites under moilolon.com.
  // Its script comes from there; until it loads, or if it does not, the link shows.
  const nav = document.createElement('script');
  nav.defer = true;
  nav.src = 'https://moilolon.com/nav.js';
  document.head.appendChild(nav);
  followWidth(document.getElementById('menu')!);

  // What home said last time is in the menu already; its answer corrects it
  if (!hasSession(document.cookie)) {
    rememberUser(null);
  }
  let user = hasSession(document.cookie) ? rememberedUser() : null;

  // On a private page the server has already let only the owner in
  const isOwner = () => !!entry?.private || user?.role === 'owner';
  const entries = document.getElementById('entries')!;
  // Whose entries are drawn: null when they are not the ones of this version of the site
  const painted = entries.dataset.painted;
  let drawnFor = painted === undefined ? !!entry?.private : painted === OWNER_MENU || null;
  const renderEntries = () => {
    const current = entry?.path ?? '';
    if (drawnFor === isOwner()) {
      entries.querySelectorAll('a').forEach((a) => {
        const isCurrent = a.getAttribute('href') === current;
        a.classList.toggle('current', isCurrent);
        if (isCurrent) {
          a.setAttribute('aria-current', 'page');
        } else {
          a.removeAttribute('aria-current');
        }
      });
      return;
    }
    drawnFor = isOwner();
    // Drawn again, its links are new ones: the keyboard goes back to the one it was on
    const focused = entries.contains(document.activeElement) ? document.activeElement!.getAttribute('href') : null;
    entries.innerHTML = html.entries(groupsFor(drawnFor), current);
    if (focused !== null) {
      // The one it was on may be gone with the role: then, the entry of this page
      (entries.querySelector<HTMLElement>(`a[href="${focused}"]`) ?? entries.querySelector<HTMLElement>('a.current'))?.focus();
    }
  };
  renderEntries();

  let account = new AbortController();
  const paintedUser = document.getElementById('account')!.dataset.painted;
  renderAccount(user, () => entry, account.signal, user ? paintedUser === JSON.stringify(user) : paintedUser === undefined);

  // Signing out forgets before the form posts, and an answer still on its way is left aside
  let leaving = false;
  document.getElementById('account-panel')!.addEventListener('submit', () => {
    leaving = true;
    rememberUser(null);
  });

  // Home is asked once per page shown, and only its answer to the last one counts
  let asked = 0;
  const ask = () => {
    const turn = ++asked;
    readSession(document.cookie).then((answer) => {
      // Without an answer the menu stays as it was drawn
      if (answer === undefined || leaving || turn !== asked) {
        return;
      }
      rememberUser(answer, answer?.role === 'owner' ? OWNER_MENU : null);
      if (sameUser(answer, user)) {
        return;
      }
      user = answer;
      account.abort();
      account = new AbortController();
      renderAccount(user, () => entry, account.signal);
      renderEntries();
    });
  };
  ask();
  // Back or Forward can bring this page as it was left, with whoever was signed in then
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      leaving = false;
      ask();
    }
  });

  const panel = document.getElementById('settings')!;
  const button = document.getElementById('settings-button')!;
  const renderSettings = () => {
    const settings = readSettings().settings;
    panel.innerHTML = Object.entries(SETTINGS).map(([key, options]) => `<div class="label">${t(`settings.${key}`)}</div><div class="button-group">${options.map((value) => {
      const swatch = key === 'theme' ? `<span class="swatch">${SWATCHES[value].map((c) => `<i style="background:${c}"></i>`).join('')}</span>` : '';
      const text = key === 'lang' ? LANGUAGE_NAMES[value as keyof typeof LANGUAGE_NAMES] : t(`settings.${value}`);
      return `<button data-key="${key}" data-value="${value}" class="${settings[key as keyof Settings] === value ? 'current' : ''}">${swatch}${text}</button>`;
    }).join('')}</div>`).join('');
  };
  const openSettings = popup(button, panel, renderSettings);
  panel.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLElement>('button[data-key]');
    if (!b) {
      return;
    }
    saveSetting(b.dataset.key as keyof Settings, b.dataset.value!);
    renderSettings();
  });

  return (next: string) => {
    const shown = entryAt(next);
    if (shown === entry) {
      return;
    }
    entry = shown;
    // A page starts with the panels closed
    openSettings(false);
    document.getElementById('account-panel')!.hidden = true;
    document.getElementById('account-entry')!.setAttribute('aria-expanded', 'false');
    renderEntries();
    ask();
  };
}
