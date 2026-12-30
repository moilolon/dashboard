// The life of the menu: its entries, what home says of the visitor and when each part is drawn. Its
// HTML comes with the page (menu-markup.ts), and it stays while the visitor goes from a panel to
// another: startMenu() runs once per load and show() on every page after that. The account entry is in
// menu-account.ts, and the panel of the settings in menu-settings.ts.

import { page, setup, t } from './format.ts';
import { NAV_SCRIPT, sessionMark, UNMARKED } from './home.ts';
import { renderAccount } from './menu-account.ts';
import { html, icon, PUBLIC_MENU, type RoleMenu, type Words } from './menu-markup.ts';
import { startSettings } from './menu-settings.ts';
import { entryAt } from './panels.ts';
import { forgetOthers, isUnchecked, readRoleMenu, readSession, rememberedMenu, rememberedUser, rememberUnchecked, rememberUser, signOut, UNKNOWN, type User } from './session.ts';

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

// How long what the server said of a role is good for. A session may last weeks, and a new panel has to
// show before the next one
const DAY = 24 * 60 * 60 * 1000;
// Of a clock that was put back, the moment it said so may be still to come
const isFresh = ({ at }: RoleMenu) => Math.abs(Date.now() - at) < DAY;

// A session of which home has said nothing by then could not be told, until its answer comes
const SESSION_WAIT = 10_000;

/** Starts the menu of the page at `path`, and returns what tells it that another page is shown. */
export function startMenu(path: string) {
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
  let unknown = isUnchecked(mark);
  forgetOthers(mark);
  // While the session is unknown this is who was there before: their entries stay, and nothing names them
  let user = mark === null ? null : rememberedUser();

  // What the server says of a role, its menu and how it is called, is only of that role: when home says
  // another one, it is neither drawn nor kept. A private page brings it, of the role the server let in
  // (PrivateMenu.tsx). The rest is what this tab was told, or what any tab kept in this session: from
  // there the menu of a public page was drawn before the first paint
  const entries = document.getElementById('entries')!;
  const slot = document.getElementById('account')!;
  const paintedUser = slot.dataset.painted;
  // It has their name, which does not stay in the page when the session turns out to be unknown
  delete slot.dataset.painted;
  const painted = entries.dataset.painted;
  const ofPage = entry?.private ? html.toRoleMenu({ role: entries.dataset.role, label: JSON.parse(entries.dataset.label ?? 'null'), at: Date.now(), groups: JSON.parse(painted ?? 'null') }) : null;
  let known: RoleMenu | null = null;
  // Another tab may have asked after this one did
  const learn = () => {
    const kept = html.toRoleMenu(rememberedMenu(mark));
    if (kept && !(known && known.at >= kept.at)) {
      known = kept;
    }
  };
  // A private page stays as the server wrote it until home answers
  if (!entry?.private) {
    learn();
  }
  // The last that was said of a role
  const menuOf = (role: string | null | undefined) => {
    const [a, b] = [ofPage, known].map((menu) => (role && menu?.role === role ? menu : null));
    return a && b ? (b.at > a.at ? b : a) : a ?? b;
  };
  let drawn = painted ?? JSON.stringify(PUBLIC_MENU);
  const renderEntries = () => {
    const current = entry?.path ?? '';
    // On a private page the server has already let the visitor in: its menu stays until something is known
    // of another role that home says
    const menu = menuOf(user?.role) ?? (entry?.private ? ofPage : null);
    const groups = menu?.groups ?? PUBLIC_MENU;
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

  let account: AbortController | undefined;
  let openAccount: ReturnType<typeof renderAccount>;
  let label: Words | null = null;
  // Signing out: `leaving` while home is asked to and once it has, and `failed` when it could not, which
  // the panel says until it closes, it is tried again or home answers who is there
  let leaving = false;
  let failed = false;
  const accountPanel = document.getElementById('account-panel')!;
  const showSignOut = () => {
    const button = accountPanel.querySelector('button');
    // Not `disabled`, which would take the keyboard from it
    if (leaving) {
      button?.setAttribute('aria-disabled', 'true');
    } else {
      button?.removeAttribute('aria-disabled');
    }
    const said = document.getElementById('account-failed');
    if (said) {
      said.textContent = failed ? t('account.failed') : '';
    }
  };
  const drawAccount = (isPainted: boolean) => {
    account?.abort();
    account = new AbortController();
    label = menuOf(user?.role)?.label ?? null;
    openAccount = renderAccount(unknown ? UNKNOWN : user, label, () => logoutNext(entry, location.href), account.signal, isPainted, () => {
      failed = false;
      showSignOut();
    });
    showSignOut();
  };
  drawAccount(paintedUser === (unknown ? UNKNOWN : user ? JSON.stringify(user) : undefined));

  const draw = (next: User | null) => {
    const same = !unknown && sameUser(next, user);
    unknown = false;
    user = next;
    const now = menuOf(user?.role)?.label ?? null;
    if (!same || now?.en !== label?.en || now?.es !== label?.es) {
      // The entry says nothing of the role: only its panel is drawn again for it
      drawAccount(same);
    }
    showSignOut();
    renderEntries();
  };

  // Home is asked once per page shown. The server of this site, only for a visitor with a role of which
  // nothing is known in this session, or for over a day: it is known too that a role has no private
  // panel. Only what home answers the last page counts. Without an answer the entries stay as they were
  // drawn, and the account says that the session could not be checked
  let asked = 0;
  // Whether the answer to the last one is still on its way
  let waiting = false;
  // Whether something was left aside for a sign-out, to be asked for if it fails
  let skipped = false;
  // What the server is being asked, which the pages shown in the meantime wait for too
  let asking: { of: string; answer: Promise<unknown> } | undefined;
  const askRole = (role: string) => {
    const of = JSON.stringify([mark, role]);
    if (asking?.of !== of) {
      const now = { of, answer: readRoleMenu() };
      asking = now;
      now.answer.then(() => {
        asking = asking === now ? undefined : asking;
      });
    }
    return asking.answer;
  };
  const ask = async (): Promise<void> => {
    if (leaving) {
      skipped = true;
      return;
    }
    const turn = ++asked;
    waiting = true;
    const late = () => turn !== asked;
    // A good answer ends what is said of a sign-out that failed before it was asked for
    const told = failed;
    // Another tab may have changed the session since the menu was drawn: what it shows is of the other
    const before = sessionMark(document.cookie);
    if (before !== mark) {
      mark = before;
      forgetOthers(mark);
      known = null;
      if (entry?.private && change()) {
        return;
      }
      failed = false;
      draw(null);
    }
    // It is not given up: its answer may bring a renewed session, and a late one still counts
    const slow = setTimeout(() => {
      if (leaving) {
        skipped = true;
      } else if (!late()) {
        doubt();
      }
    }, SESSION_WAIT);
    const answer = await readSession(document.cookie);
    clearTimeout(slow);
    if (late()) {
      return;
    }
    waiting = false;
    if (leaving) {
      skipped = true;
      return;
    }
    if (answer === undefined) {
      return doubt();
    }
    // Another tab may also sign out while an answer is on its way, or somebody else sign in there: the
    // answer is of a session that is gone, and this starts anew. Only a cookie from before the marks may
    // get one in the same session, from the answer itself
    const now = sessionMark(document.cookie);
    if (now !== before && (now === null || before !== UNMARKED)) {
      return ask();
    }
    mark = now;
    learn();
    const show = (visitor: User | null) => {
      const own = menuOf(visitor?.role);
      rememberUser(visitor, mark, own && JSON.stringify(own));
      failed &&= !told;
      draw(visitor);
      return own;
    };
    const own = show(answer);
    if (!answer?.role || (own && isFresh(own))) {
      return;
    }
    const said = html.toRoleMenu(await askRole(answer.role));
    // The session may be of somebody else by then, or their role another one: an answer for a role that is
    // not the one home said is left aside, and so is any if home could not tell the session since
    if (leaving) {
      skipped = true;
      return;
    }
    if (unknown || mark !== now || said?.role !== answer.role || user?.role !== answer.role) {
      return;
    }
    if (sessionMark(document.cookie) !== mark) {
      return late() ? undefined : ask();
    }
    // Home may have said more of the visitor since, for another page
    known = said;
    show(user);
  };
  // Home did not say whose the session is
  const doubt = (): Promise<void> | undefined => {
    if (sessionMark(document.cookie) !== mark) {
      // It is another one by now
      return ask();
    }
    rememberUnchecked(mark);
    if (!unknown) {
      unknown = true;
      drawAccount(false);
    }
  };
  ask();

  // Home is asked from the page, to stay in it and say so when it fails. What the browser keeps is
  // forgotten once it is done, and an answer still on its way is left aside
  accountPanel.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (leaving) {
      return;
    }
    leaving = true;
    failed = false;
    skipped = false;
    showSignOut();
    if (await signOut()) {
      rememberUser(null);
      const next = logoutNext(entry, location.href);
      if (next === location.href) {
        // Going to the address of the page would not load it again when it has a hash
        location.reload();
      } else {
        location.assign(next);
      }
      return;
    }
    leaving = false;
    // What was asked before the sign-out may no longer be so: it is asked anew. So it is when home did sign
    // out, with an answer that this page may not read
    if (skipped || waiting || isChanged()) {
      ask();
    }
    failed = true;
    showSignOut();
  });

  // Back or Forward can bring this page as it was left, with whoever was signed in then
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      leaving = false;
      failed = false;
      ask();
    }
  });
  whenChanged(ask);
  // An unknown session is asked for again when the visitor comes back to the page or to the network, and
  // at no other time. If it also changed, the line above has just asked
  const askAgain = () => {
    if (unknown && !waiting && document.visibilityState === 'visible') {
      ask();
    }
  };
  document.addEventListener('visibilitychange', askAgain);
  window.addEventListener('online', askAgain);

  const openSettings = startSettings();

  return (next: string) => {
    const shown = shownAt(next);
    if (shown?.path === entry?.path) {
      return;
    }
    entry = shown;
    // A page starts with the panels closed
    openSettings(false);
    openAccount?.(false);
    renderEntries();
    ask();
  };
}
