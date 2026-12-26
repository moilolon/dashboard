// The life of the menu: its two panels, the account entry and what home says of the visitor. Its
// HTML comes with the page (menu-markup.ts), and it stays while the visitor goes from a panel to
// another: startMenu() runs once per load and show() on every page after that.

import { esc, page, setup, t } from './format.ts';
import { LOGIN, LOGOUT, NAV_SCRIPT, sessionMark, UNMARKED } from './home.ts';
import { type Group, html, icon, PUBLIC_MENU, signInHtml } from './menu-markup.ts';
import { entryAt, ROLES } from './panels.ts';
import { forgetOthers, readRoleMenu, readSession, rememberedUser, rememberUser, type User } from './session.ts';
import { LANGUAGE_NAMES, readSettings, saveSetting, SETTINGS, SWATCHES, type Settings } from './settings.ts';

// The entry of the page shown. Only a private page knows that it is one, and says which panel it is of
// (PrivateMenu.tsx): its address may be one under the path of the panel.
interface Shown {
  path: string;
  private?: boolean;
}

function shownAt(path: string): Shown | undefined {
  const own = document.getElementById('private-menu')?.dataset.path;
  return entryAt(path) ?? (own && path.replace(/\/?$/, '/').startsWith(own) ? { path: own, private: true } : undefined);
}

/** Where signing out goes: this page, or the summary when this one is private. */
export function logoutNext(entry: Shown | undefined, address: string) {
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
function renderAccount(user: User | null, entry: () => Shown | undefined, drawn: AbortSignal, painted = false) {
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

// A private page is of the session its server let in, whose mark came written in it. In another one
// nothing of it stays on screen, not even while it loads again: the server, which is its gate, decides
// what comes. What comes has the mark the browser sent, so it is not loaded again for the same change.
// Should it come as it was, whatever the cause, it is not asked for twice: the pairs of marks it was
// loaded again for (the one the server wrote and the one read here) are kept for this tab.
const LOADED_AGAIN = 'loaded-again';

// Whether this page comes from a reload, asked for here or by the visitor, and not from a link
const isReload = () => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';

// The pairs this page was already loaded again for, read as it starts: what is kept later is of another
// frame of the tab, which shares the storage. The same marks may be of another change later (home gave
// every session the same one, and having none is always the same), so each visit begins anew, but not
// a reload, which may be the one asked for here
function loadsBefore(): string[] {
  try {
    if (isReload()) {
      return JSON.parse(sessionStorage.getItem(LOADED_AGAIN) ?? '[]');
    }
    sessionStorage.removeItem(LOADED_AGAIN);
  } catch {
    // No storage: nothing was kept
  }
  return [];
}

/** Empties the page and loads it again, unless that was already done for the same marks. Says whether it did. */
function loadAgain(done: string[], served: string | null, read: string | null) {
  const pair = JSON.stringify([served, read]);
  if (done.includes(pair)) {
    return false;
  }
  try {
    const pairs: string[] = JSON.parse(sessionStorage.getItem(LOADED_AGAIN) ?? '[]');
    sessionStorage.setItem(LOADED_AGAIN, JSON.stringify([...pairs, pair]));
  } catch {
    // Nowhere to keep it: what comes from a reload is not loaded again
    if (isReload()) {
      return false;
    }
  }
  document.body.replaceChildren();
  location.reload();
  return true;
}

const sameUser = (a: User | null, b: User | null) => a?.name === b?.name && a?.avatar === b?.avatar && a?.role === b?.role;

/**
 * Starts the menu of the page at `path`, and returns what tells it that another page is shown. `roles`
 * are the ones with a menu of their own.
 */
export function startMenu(path: string, roles: readonly string[] = ROLES) {
  setup();
  let entry = shownAt(path);
  // A private page may have been on its way while the session changed: it starts from the mark the
  // server wrote. Without a mark to read, the visitor has signed out. A browser that hides its cookies
  // from the scripts looks the same: there the page is loaded twice in each visit, and stays. (Where
  // reading them throws, the menu does not start, as before there were marks.)
  const served = entry?.private ? document.getElementById('private-menu')!.dataset.mark ?? null : null;
  let mark = entry?.private ? served : sessionMark(document.cookie);
  const isChanged = () => {
    try {
      return sessionMark(document.cookie) !== mark;
    } catch {
      return false;
    }
  };
  const done = entry?.private ? loadsBefore() : [];
  // Loads the page again for the mark just read, and says whether it did. One that stayed as it was is
  // right again when the mark goes back to the one the server wrote
  let stayed = false;
  const change = () => {
    if (stayed && mark !== null && mark === served) {
      return false;
    }
    stayed = !loadAgain(done, served, mark);
    return !stayed;
  };
  // Another tab may have changed the session while this one was hidden, or another window beside it
  const whenChanged = (changed: () => void) => {
    const look = () => {
      if (document.visibilityState === 'visible' && isChanged()) {
        changed();
      }
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
  };

  // Embedded there is no menu: the other pages get a link back to the summary, unless the build wrote it.
  if (page.embed) {
    if (entry && entry.path !== '/' && !document.querySelector('.page .back')) {
      document.querySelector('.page')?.insertAdjacentHTML('afterbegin', `<a class="back" href="/">${icon('back')}${t('summary.back')}</a>`);
    }
    if (entry?.private) {
      const look = () => {
        mark = sessionMark(document.cookie);
        change();
      };
      whenChanged(look);
      if (isChanged()) {
        look();
      }
    }
    return () => {};
  }

  // The name of the site is the switcher shared with the other sites of home.
  // Its script comes from there; until it loads, or if it does not, the link shows.
  const nav = document.createElement('script');
  nav.defer = true;
  nav.src = NAV_SCRIPT;
  document.head.appendChild(nav);
  followWidth(document.getElementById('menu')!);

  // What home said last time in this session is in the menu already; its answer corrects it. What it
  // said in another one is not, and is forgotten
  forgetOthers(mark);
  let user = mark === null ? null : rememberedUser();

  // A menu with private entries is only of the roles the server gave it to: when home says another one,
  // it is neither drawn nor kept. The one in the page already is of whoever was last signed in or, on a
  // private page, of the role the server let in, which it says (PrivateMenu.tsx)
  const entries = document.getElementById('entries')!;
  const paintedUser = document.getElementById('account')!.dataset.painted;
  const painted: Group[] | null = JSON.parse(entries.dataset.painted ?? 'null');
  let ofPage = entry?.private ? painted : null;
  const roleOfPage = entry?.private ? entries.dataset.role : undefined;
  let ofRole = { role: painted && !entry?.private && paintedUser ? (JSON.parse(paintedUser) as User).role : null, groups: painted };
  const menuOf = (role: string | null | undefined) => {
    if (!role) {
      return null;
    }
    return role === ofRole.role ? ofRole.groups : role === roleOfPage ? ofPage : null;
  };
  let drawn = JSON.stringify(painted ?? PUBLIC_MENU);
  const renderEntries = () => {
    const current = entry?.path ?? '';
    // On a private page the server has already let the visitor in, whatever home says
    const groups = menuOf(user?.role) ?? (entry?.private ? ofPage : null) ?? PUBLIC_MENU;
    if (drawn === JSON.stringify(groups)) {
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
    drawn = JSON.stringify(groups);
    // Drawn again, its links are new ones: the keyboard goes back to the one it was on
    const focused = entries.contains(document.activeElement) ? document.activeElement!.getAttribute('href') : null;
    entries.innerHTML = html.entries(groups, current);
    if (focused !== null) {
      // The one it was on may be gone with the role: then, the entry of this page
      (entries.querySelector<HTMLElement>(`a[href="${focused}"]`) ?? entries.querySelector<HTMLElement>('a.current'))?.focus();
    }
  };
  renderEntries();

  let account = new AbortController();
  renderAccount(user, () => entry, account.signal, user ? paintedUser === JSON.stringify(user) : paintedUser === undefined);

  // Signing out forgets before the form posts, and an answer still on its way is left aside
  let leaving = false;
  document.getElementById('account-panel')!.addEventListener('submit', () => {
    leaving = true;
    rememberUser(null);
  });

  const draw = (next: User | null) => {
    if (sameUser(next, user)) {
      return;
    }
    user = next;
    account.abort();
    account = new AbortController();
    renderAccount(user, () => entry, account.signal);
    renderEntries();
  };

  // Home is asked once per page shown and then, for a role with a menu of its own, the server of this
  // site for it. Only what answers the last page counts, and without an answer the menu stays as it was
  // drawn
  let asked = 0;
  const ask = async (): Promise<void> => {
    const turn = ++asked;
    const late = () => leaving || turn !== asked;
    // Another tab may have changed the session since the menu was drawn: what it shows is of the other
    const before = sessionMark(document.cookie);
    if (before !== mark) {
      mark = before;
      forgetOthers(mark);
      if (entry?.private && change()) {
        return;
      }
      draw(null);
    }
    const answer = await readSession(document.cookie);
    if (answer === undefined || late()) {
      return;
    }
    // Another tab may also sign out while an answer is on its way, or somebody else sign in there: the
    // answer is of a session that is gone, and this starts anew. Only a cookie from before the marks may
    // get one in the same session, from the answer itself
    const now = sessionMark(document.cookie);
    if (now !== before && (now === null || before !== UNMARKED)) {
      return ask();
    }
    mark = now;
    const role = answer?.role && roles.includes(answer.role) ? answer.role : null;
    const remember = () => {
      const own = menuOf(role);
      rememberUser(answer, mark, own && JSON.stringify(own));
    };
    remember();
    draw(answer);
    // The server gave this page the whole menu of the role it let in
    if (!role || (role === roleOfPage && ofPage)) {
      return;
    }
    const menu = await readRoleMenu();
    const groups = html.toGroups(menu);
    if ((menu !== null && !groups) || late()) {
      return;
    }
    if (sessionMark(document.cookie) !== mark) {
      return ask();
    }
    ofRole = { role, groups };
    if (!groups) {
      ofPage = null;
    }
    remember();
    renderEntries();
  };
  ask();
  // Back or Forward can bring this page as it was left, with whoever was signed in then
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      leaving = false;
      ask();
    }
  });
  whenChanged(ask);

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
    const shown = shownAt(next);
    if (shown?.path === entry?.path) {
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
