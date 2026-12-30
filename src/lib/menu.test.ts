import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { page as settings, setLanguage } from './format.ts';
import { logoutNext, startMenu } from './menu.ts';
import { readCookie, SESSION_COOKIE, sessionMark, UNMARKED } from './home.ts';
import { type Group, html, icon, menuMarkup, paintMenu, PUBLIC_MENU, unknownHtml, type Words } from './menu-markup.ts';
import { entryAt } from './panels.ts';
import { enterPanel, labelOf, mayEnter, menuOf, panelOf, PRIVATE_MENU, type PrivateGroup, privateMenuScript, ROLES, titleToEnter } from './private-menu.ts';
import { rememberedKeys, toUser, UNKNOWN, type User } from './session.ts';

// What the server says of a role, as its answer has it and as a browser keeps it: now, unless `at` is
// given
const says = (role: string, menu: Group[] | null, label: Words | null = labelOf(role)) => new Response(JSON.stringify({ role, label, menu }), { status: menu ? 200 : 403 });
const keep = (role: string, groups: Group[] | null, label: Words | null = labelOf(role), at = Date.now()) => JSON.stringify({ role, label, at, groups });
const DAY = 24 * 60 * 60 * 1000;
const OWNERS = menuOf(['owner'])!;
const ownerKept = (at?: number) => keep('owner', OWNERS, labelOf('owner'), at);
const NONE = { role: 'viewer', label: null, groups: null };
/** What was kept of a role, without the moment, which changes. */
const keptMenuOf = (saved: Record<string, string>) => {
  if (!saved.menu) {
    return undefined;
  }
  const { at, ...menu } = JSON.parse(saved.menu);
  assert.ok(Number.isFinite(at));
  return menu;
};
const undated = (saved: Record<string, string>) => ({ ...saved, ...(saved.menu ? { menu: keptMenuOf(saved) } : {}) });

// What home knows. As the real one, it reads the session when it is asked, and its answer writes the
// marker cookie when it arrives: only when none came, when the one that came is not the session's, or
// when the token was issued just now. With nobody, it removes it. `held` holds the answers to what is
// asked from then on.
interface Home {
  user: User | null;
  mark: string;
  justIssued: boolean;
  held?: Promise<void>;
  /** What happens between the answer's cookie and the script that reads it. */
  arrived?: () => void;
  /** What it does when it cannot say who is there. */
  broken?: () => Response;
}
const setMarker = (mark: string | null) => {
  (globalThis.document as { cookie: string }).cookie = `moilolon-lang=en${mark === null ? '' : `; moilolon-session=${mark}`}`;
};

// Just enough of a page for startMenu: a click goes from its target up to the document, as far
// as nobody stops it.
type Click = { target: Element; key?: string; composedPath: () => Element[]; stopPropagation: () => void; preventDefault: () => void };

class Element {
  hidden = false;
  textContent = '';
  children: Element[] = [];
  dataset: Record<string, string> = {};
  private html = '';
  className = '';
  attributes: Record<string, string> = {};
  listeners: { type: string; listener: (event: Click) => void }[] = [];
  parent?: Element;

  constructor(parent?: Element) {
    this.parent = parent;
    parent?.children.push(this);
  }

  get innerHTML() {
    return this.html;
  }

  // As in a browser, writing it takes out what was inside
  set innerHTML(html: string) {
    this.html = html;
    this.children.splice(0).forEach((child) => {
      child.parent = undefined;
    });
  }

  classList = {
    toggle: (name: string, on: boolean) => {
      const names = this.className.split(' ').filter((n) => n && n !== name);
      this.className = [...names, ...(on ? [name] : [])].join(' ');
    },
  };

  addEventListener(type: string, listener: (event: Click) => void, options?: { signal?: AbortSignal }) {
    const added = { type, listener };
    this.listeners.push(added);
    options?.signal?.addEventListener('abort', () => {
      this.listeners = this.listeners.filter((l) => l !== added);
    });
  }

  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }

  contains(other: Element | null | undefined): boolean {
    return !!other && (other === this || this.contains(other.parent));
  }

  insertBefore(child: Element, next: Element | null) {
    this.children = this.children.filter((c) => c !== child);
    this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, child);
    child.parent = this;
  }

  focus() {
    (globalThis.document as unknown as { activeElement: Element }).activeElement = this;
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  removeAttribute(name: string) {
    delete this.attributes[name];
  }

  // The picture inside, for the elements a test gives one
  img?: Element;
  outerHTML = '';

  // Only for the selector of the menu: an option of the settings
  closest(selector: string) {
    return selector === 'button[data-key]' && this.dataset.key ? this : null;
  }

  appended: Element[] = [];

  appendChild(child: Element) {
    this.appended.push(child);
  }

  querySelectorAll(): Element[] {
    return [];
  }

  querySelector(selector: string): Element | null {
    return selector === 'img' ? this.img ?? null : null;
  }

  fail() {
    this.dispatch('error');
  }

  insertAdjacentHTML(_where: string, html: string) {
    this.html += html;
  }

  click() {
    this.dispatch('click');
  }

  submit() {
    this.dispatch('submit');
  }

  press(key: string) {
    this.dispatch('keydown', key);
  }

  dispatch(type: string, key?: string) {
    const path: Element[] = [this];
    while (path.at(-1)!.parent) {
      path.push(path.at(-1)!.parent!);
    }
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const event = { target: this as Element, key, composedPath: () => path, stopPropagation: stop, preventDefault: () => {} };
    for (const element of path) {
      element.listeners.filter((l) => l.type === type).forEach(({ listener }) => listener(event));
      if (stopped) {
        break;
      }
    }
  }
}

// What a tab keeps from a page to the next, and how it got to this one. `reloaded` is what the page
// does to be loaded again, in order.
const newTab = () => ({ kept: {} as Record<string, string>, type: 'navigate', storage: true, reloaded: [] as string[] });

// An answer to a redirect that is not followed, which only a browser makes
const redirected = () => Object.defineProperties(new Response(), { type: { value: 'opaqueredirect' }, status: { value: 0 }, ok: { value: false } });

// A page with the elements the menu's markup makes, as the build writes it for the given address:
// the script beside it completes it and then the menu starts. Home answers `user` (it can change
// with `home.user`); `asked` holds the requests made to it. The server of the site answers the owner's
// menu as its session says, which is home's unless `server` is given; `askedServer` counts those. A
// sign-out takes the marker away and answers a redirect, unless `logout` is given. The
// private panels and the roles are the ones of the site unless `catalogue` and `roles` are given. A
// private page is the one of `user`, or of `servedTo` when the server let in another role.
async function draw({ path = '/' as string, address = `https://dashboard.moilolon.com${path}` as string, cookie = '', user = null as User | null, phone = false, kept = null as string | null, keptMenu = ownerKept() as string | null, keptMark = null as string | null, fails = false, server = undefined as ((signal?: AbortSignal | null) => Response | Promise<Response>) | undefined, held = undefined as Promise<void> | undefined, justIssued = false, unchecked = undefined as string | undefined, broken = (fails ? () => {
  throw new TypeError('fetch failed');
} : undefined) as Home['broken'], logout = undefined as (() => Response | Promise<Response>) | undefined, homeMark = undefined as string | undefined, tab = newTab(), served = undefined as string | undefined, servedTo = undefined as string | undefined, catalogue = PRIVATE_MENU as PrivateGroup<string>[], roles = ROLES as Record<string, Words>, early = (() => {}) as (parts: { home: Home; entry: () => Element; entries: Element; accountPanel: Element; signOut: () => Element }) => void } = {}) {
  const page = new Element();
  const menu = new Element(page);
  const inMenu = () => new Element(menu);
  const [entries, bottom] = [inMenu(), inMenu()];
  const inBottom = () => new Element(bottom);
  const [settingsPanel, settingsButton, account, accountPanel, accountNext] = [inBottom(), inBottom(), inBottom(), inBottom(), inBottom()];
  let accountEntry = new Element(account);
  const width = Object.assign(new Element(), { matches: phone });
  settingsPanel.hidden = true;
  accountPanel.hidden = true;
  accountPanel.img = new Element();
  const ids: Record<string, Element> = { 'menu': menu, 'entries': entries, 'bottom': bottom, 'settings': settingsPanel, 'settings-button': settingsButton, 'account': account, 'account-entry': accountEntry, 'account-panel': accountPanel, 'account-next': accountNext };
  // As in a browser, writing a part of the menu makes new elements and drops the focus on the old
  const rewritten = (part: Element, renew: () => void) => {
    let html = '';
    Object.defineProperty(part, 'innerHTML', {
      get: () => html,
      set: (next: string) => {
        html = next;
        const doc = globalThis.document as unknown as { activeElement?: Element };
        if (part.contains(doc.activeElement)) {
          doc.activeElement = undefined;
        }
        renew();
      },
    });
  };
  rewritten(account, () => {
    accountEntry.parent = undefined;
    accountEntry = new Element(account);
    accountEntry.img = new Element();
    ids['account-entry'] = accountEntry;
  });
  let links: Element[] = [];
  const link = (href: string) => {
    const element = new Element(entries);
    element.setAttribute('href', href);
    return element;
  };
  rewritten(entries, () => {
    links.forEach((old) => {
      old.parent = undefined;
    });
    links = [...entries.innerHTML.matchAll(/<a class="([^"]*)" href="([^"]*)"/g)].map((m) => Object.assign(link(m[2]), { className: m[1] }));
  });
  entries.querySelectorAll = () => links;
  entries.querySelector = ((selector: string) => links.find((a) => (selector === 'a.current' ? a.className.includes('current') : selector === `a[href="${a.getAttribute('href')}"]`)) ?? null) as () => null;
  // The way out, inside the panel of the account
  let signOut = new Element(accountPanel);
  rewritten(accountPanel, () => {
    ids['account-failed'] = new Element();
    signOut.parent = undefined;
    signOut = new Element(accountPanel);
  });
  accountPanel.querySelector = ((selector: string) => (selector === 'img' ? accountPanel.img : selector === 'button' ? signOut : null)) as () => null;
  account.querySelector = () => accountEntry;
  const saved: Record<string, string> = kept === null ? {} : { account: kept, ...(keptMenu === null ? {} : { menu: keptMenu }), ...(keptMark === null ? {} : { session: keptMark }) };
  if (unchecked) {
    saved.unchecked = unchecked;
  }
  const asked: string[] = [];
  let askedServer = 0;
  let signOuts = 0;
  const went: string[] = [];
  const reloaded: string[] = [];
  tab.reloaded = reloaded;
  const ofTab = () => {
    if (!tab.storage) {
      throw new Error('no storage');
    }
    return tab.kept;
  };
  const ofWindow: Record<string, ((event: { persisted: boolean }) => void)[]> = {};
  // The session has its mark, even if this browser still holds the 1 of before
  const came = sessionMark(cookie);
  const home: Home = { user, mark: homeMark ?? (came === null || came === UNMARKED ? 'a1' : came), justIssued, held, broken };
  const root = { dataset: { embed: String(settings.embed) }, lang: settings.lang };
  const globals = {
    localStorage: { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => (saved[key] = value), removeItem: (key: string) => delete saved[key] },
    sessionStorage: {
      getItem: (key: string) => (key === 'embed' ? (settings.embed ? '{"embed":true,"settings":{}}' : null) : ofTab()[key] ?? null),
      setItem: (key: string, value: string) => (ofTab()[key] = value),
      removeItem: (key: string) => delete ofTab()[key],
    },
    performance: { now: () => 0, getEntriesByType: (type: string) => (type === 'navigation' ? [{ type: tab.type }] : []) },
    window: { dispatchEvent: () => true, matchMedia: () => width, addEventListener: (type: string, listener: (event: { persisted: boolean }) => void) => (ofWindow[type] ??= []).push(listener) },
    document: Object.assign(page, {
      documentElement: root,
      cookie,
      head: new Element(),
      getElementById: (id: string) => ids[id],
      createElement: () => new Element(),
      querySelector: () => new Element(),
      body: { replaceChildren: () => reloaded.push('emptied') },
    }),
    navigator: { language: settings.lang },
    location: { search: '', hostname: 'localhost', href: address, reload: () => reloaded.push('loaded'), assign: (address: string) => went.push(address) },
    fetch: async (url: string, init?: RequestInit) => {
      if (url === '/p/menu/') {
        askedServer++;
        if (server) {
          return server(init?.signal);
        }
        const role = home.user?.role;
        return role ? says(role, menuOf([role], catalogue), labelOf(role, roles)) : new Response('{"menu":null}', { status: 401 });
      }
      if (url === 'https://moilolon.com/logout') {
        signOuts++;
        assert.deepEqual([init?.method, init?.credentials, init?.redirect], ['POST', 'include', 'manual']);
        if (logout) {
          return logout();
        }
        home.user = null;
        setMarker(null);
        return redirected();
      }
      asked.push(url);
      const read = { ...home };
      const marker = sessionMark(document.cookie);
      await read.held;
      if (read.broken) {
        return read.broken();
      }
      if (!read.user) {
        setMarker(null);
      } else if (marker !== read.mark || read.justIssued) {
        setMarker(read.mark);
      }
      home.arrived?.();
      return new Response(JSON.stringify({ user: read.user }));
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  const written = menuMarkup(path);
  entries.innerHTML = written.match(/id="entries">(.*)<\/div><div class="bottom"/)![1];
  account.innerHTML = written.match(/id="account">(.*?)<\/span><div/)![1];
  (accountEntry as Element & { href?: string }).href = 'https://moilolon.com/login';
  try {
    paintMenu(html, toUser, readCookie, SESSION_COOKIE, rememberedKeys, UNMARKED, { en: 'Account of {name}', es: 'Cuenta de {name}' }, { name: UNKNOWN, entry: unknownHtml }, icon('user'));
  } catch {
    // As in the page: what cannot be read is not painted
  }
  // What a private page writes after its gate
  if (path.startsWith('/p/')) {
    ids['private-menu'] = new Element();
    // The mark that came with the request, which the browser may no longer have when the page arrives
    const mark = served ?? sessionMark(cookie);
    ids['private-menu'].dataset = { path: panelOf(path, catalogue).path, ...(mark === null ? {} : { mark }) };
    const { roles: allowed } = panelOf(path, catalogue);
    new Function('document', privateMenuScript(path, servedTo ?? allowed.find((role) => role === user?.role) ?? allowed[0], catalogue, roles))(globalThis.document);
  }
  const beforeStart = { account: account.innerHTML, groups: entries.innerHTML, entry: accountEntry, links, address: (accountEntry as Element & { href?: string }).href };
  const show = startMenu(path);
  // As the menu is before home answers
  const first = { account: account.innerHTML, groups: entries.innerHTML };
  early({ home, entry: () => accountEntry, entries, accountPanel, signOut: () => signOut });
  await new Promise((done) => setTimeout(done, 10));
  return {
    page,
    menu,
    entries,
    bottom,
    settingsPanel,
    settingsButton,
    account,
    accountPanel,
    accountNext,
    saved,
    get signOut() {
      return signOut;
    },
    first,
    painted: beforeStart,
    show,
    comeBack: () => ofWindow.pageshow.forEach((listener) => listener({ persisted: true })),
    focusWindow: () => ofWindow.focus.forEach((listener) => listener({ persisted: false })),
    online: () => ofWindow.online.forEach((listener) => listener({ persisted: false })),
    home,
    asked,
    signOuts: () => signOuts,
    went,
    /** What the panel says of a sign-out that failed. */
    failed: () => ids['account-failed'].textContent,
    askedServer: () => askedServer,
    reloaded,
    width,
    get accountEntry() {
      return accountEntry;
    },
    focused: () => (globalThis.document as unknown as { activeElement?: Element }).activeElement,
    links: () => links,
  };
}

const OWNER: User = { name: 'Ana <b>', avatar: 'https://example.com/a.png', role: 'owner' };
const SIGNED = 'moilolon-session=1';
const answered = () => new Promise((done) => setTimeout(done, 10));
// A menu goes on after its test with the answers that were on their way, and what it reads and asks then
// is the page of the next test: they arrive before that one starts
afterEach(answered);
const shown = (drawn: { entries: Element }) => drawn.entries.innerHTML;
const current = (drawn: { links: () => Element[] }) => drawn.links().filter((a) => a.className.includes('current')).map((a) => a.getAttribute('href'));

describe('the groups of the menu', () => {
  const names = (menu: typeof PUBLIC_MENU) => menu.map((g) => [g.title.en, g.entries.map((e) => e.path)]);

  it('leave out the private entries, and a group with nothing else, without the owner', () => {
    assert.deepEqual(names(PUBLIC_MENU), [['General', ['/']], ['Shopping', ['/groceries/']]]);
  });

  it('put the messages in Portfolio, after the others, for the owner', () => {
    const menu = names(menuOf(['owner'])!);
    // The owner may have other private panels, also in these groups
    names(PUBLIC_MENU).forEach(([title, paths], i) => {
      assert.deepEqual([menu[i][0], menu[i][1].slice(0, paths.length)], [title, paths]);
    });
    assert.ok(menu.slice(PUBLIC_MENU.length).find(([title]) => title === 'Portfolio')?.[1].includes('/p/messages/'));
  });

  it('may mix public and private entries', () => {
    const group = (title: string, path: string) => ({ title: { en: title, es: title }, entries: [{ path, icon: '', title: { en: path, es: path }, roles: ['owner'] as const }] });
    const open = [group('mixed', 'open'), group('other', 'last')];
    assert.deepEqual(names(menuOf(['owner'], [group('mixed', 'closed'), group('own', 'hidden')], open)!), [['mixed', ['open', 'closed']], ['other', ['last']], ['own', ['hidden']]]);
    assert.deepEqual(names(open), [['mixed', ['open']], ['other', ['last']]], 'the public menu is not touched');
  });

  it('have the shape the browser takes', () => {
    assert.deepEqual(html.toRoleMenu(JSON.parse(ownerKept(1))), { role: 'owner', label: ROLES.owner, at: 1, groups: OWNERS });
  });
});

// The site has one role with private panels. Here is a second one, with a panel of its own, and a
// panel of both: what is of one role is never given to the other, wherever the menu comes from.
describe('the private panels of two roles', () => {
  const entry = (name: string, roles: [string, ...string[]]) => ({ path: `/p/${name}/`, icon: '<path d="M0 0"/>', title: { en: name, es: name }, roles });
  const group = (...entries: ReturnType<typeof entry>[]) => ({ title: { en: `Of ${entries[0].title.en}`, es: `De ${entries[0].title.es}` }, entries });
  const catalogue: PrivateGroup<string>[] = [group(entry('ledger', ['owner']), entry('shared', ['owner', 'family'])), group(entry('chores', ['family']))];
  const roles = { owner: ROLES.owner, family: { en: 'Family', es: 'Familia' } } as Record<string, Words>;
  const site = { catalogue, roles, cookie: SIGNED };
  const user = (role: string): User => ({ ...OWNER, role });
  const FAMILY = JSON.stringify(menuOf(['family'], catalogue));
  const OWNERS = JSON.stringify(menuOf(['owner'], catalogue));
  const kept = (role: string, at?: number) => keep(role, menuOf([role], catalogue), labelOf(role, roles), at);
  const groupsIn = (saved: Record<string, string>) => saved.menu && JSON.stringify(JSON.parse(saved.menu).groups);
  // How the panel of the account calls the role
  const called = (drawn: { accountPanel: Element }) => drawn.accountPanel.innerHTML.match(/<div class="role">(.*?)<\/div>/)?.[1];
  const broken = () => new Response('', { status: 500 });
  // The private panels that something names: some HTML, a menu that was kept or nothing
  const named = (text: string | undefined) => ['ledger', 'shared', 'chores'].filter((name) => text?.includes(`/p/${name}/`));

  it('are given to the roles that may enter them, and of several roles only what all of them see', () => {
    assert.deepEqual([OWNERS, FAMILY, JSON.stringify(menuOf(['owner', 'family'], catalogue))].map(named), [['ledger', 'shared'], ['shared', 'chores'], ['shared']]);
    for (const nobody of [['viewer'], ['owner', 'viewer'], []]) {
      assert.equal(menuOf(nobody, catalogue), null, nobody.join());
    }
    assert.doesNotMatch(OWNERS + FAMILY, /roles|"owner"|"family"/, 'nor who else sees them');
  });

  // Each page: its address, its panel and who enters
  const PAGES = [['/p/ledger/', '/p/ledger/', 'owner'], ['/p/chores/', '/p/chores/', 'family'], ['/p/chores/2026/', '/p/chores/', 'family'], ['/p/shared/', '/p/shared/', 'owner'], ['/p/shared/', '/p/shared/', 'family']] as const;

  it('write in their page the whole menu of the visitor who entered, which stays as it was painted', async () => {
    for (const [path, panel, role] of PAGES) {
      const own = menuOf([role], catalogue)!;
      // Whether home answers or not, and whatever was kept before
      for (const options of [{}, { fails: true }, { server: broken }, { kept: JSON.stringify(user(role)), keptMenu: kept(role) }]) {
        const drawn = await draw({ ...site, path, user: user(role), ...options });
        assert.equal(drawn.painted.groups, html.entries(own, panel), `${path} as ${role}`);
        assert.equal(shown(drawn), drawn.painted.groups);
        assert.equal(drawn.links(), drawn.painted.links, 'the links are the ones of the first paint');
        assert.deepEqual(current(drawn), [panel]);
      }
    }
    assert.throws(() => privateMenuScript('/p/unknown/', 'owner', catalogue), /not in the catalogue/);
    assert.throws(() => privateMenuScript('/p/ledger/', 'family', catalogue), /not for the role/);
  });

  it('cannot close the script of the menu with a title, which the browser reads as it was written', () => {
    const title = 'a</script><script>alert(1)</script><!--';
    const odd = [group({ ...entry('odd', ['owner']), title: { en: title, es: title } })];
    const script = privateMenuScript('/p/odd/', 'owner', odd);
    assert.doesNotMatch(script, /</);
    const entries = { innerHTML: '', dataset: {} as Record<string, string> };
    new Function('document', script)({ getElementById: () => entries });
    assert.deepEqual(JSON.parse(entries.dataset.painted), menuOf(['owner'], odd));
    assert.equal(entries.innerHTML, html.entries(menuOf(['owner'], odd)!, '/p/odd/'));
  });

  it('give the browser the menu to keep, which is not asked for again', async () => {
    for (const [path, , role] of PAGES) {
      const drawn = await draw({ ...site, path, user: user(role) });
      assert.deepEqual([drawn.askedServer(), groupsIn(drawn.saved)], [0, role === 'owner' ? OWNERS : FAMILY], `${path} as ${role}`);
      assert.equal(called(drawn), roles[role].en);
      assert.deepEqual(keptMenuOf(drawn.saved).label, roles[role]);
      // Nor in the next page, public or private
      for (const next of ['/', path]) {
        const after = await draw({ ...site, path: next, user: user(role), kept: drawn.saved.account, keptMark: drawn.saved.session, keptMenu: drawn.saved.menu, cookie: 'moilolon-session=a1' });
        assert.deepEqual([after.askedServer(), called(after)], [0, roles[role].en]);
        assert.equal(after.links(), after.painted.links);
      }
    }
  });

  it('are private also at an address under the one of the panel: signing out goes to the summary', async () => {
    const drawn = await draw({ ...site, path: '/p/chores/2026/', user: user('family') });
    drawn.accountEntry.click();
    assert.equal((drawn.accountNext as Element & { value?: string }).value, 'https://dashboard.moilolon.com/');
  });

  it('are asked for by each role, drawn and kept for it', async () => {
    for (const [role, menu] of [['owner', OWNERS], ['family', FAMILY]]) {
      const drawn = await draw({ ...site, user: user(role) });
      assert.equal(drawn.askedServer(), 1);
      assert.equal(groupsIn(drawn.saved), menu, role);
      assert.deepEqual(named(shown(drawn)), named(menu));
      assert.equal(called(drawn), roles[role].en);
      // And drawn from there in the next page, before anybody answers
      const next = await draw({ ...site, kept: JSON.stringify(user(role)), keptMenu: kept(role), user: user(role) });
      assert.equal(next.askedServer(), 0);
      assert.deepEqual(named(next.painted.groups), named(menu));
      assert.equal(next.links(), next.painted.links, 'the script leaves it as it is');
      assert.equal(called(next), roles[role].en);
    }
    const viewer = await draw({ ...site, user: user('viewer') });
    assert.deepEqual([viewer.askedServer(), named(shown(viewer)), keptMenuOf(viewer.saved), called(viewer)], [1, [], NONE, undefined]);
  });

  it('are asked for once in each session, and again when a day has passed', async () => {
    for (const role of ['owner', 'family', 'viewer']) {
      const drawn = await draw({ ...site, cookie: 'moilolon-session=a1', user: user(role) });
      for (const path of ['/groceries/', '/', '/groceries/']) {
        drawn.show(path);
        await answered();
      }
      drawn.comeBack();
      await answered();
      assert.deepEqual([drawn.asked.length, drawn.askedServer()], [5, 1], role);
      const next = { ...site, cookie: 'moilolon-session=a1', user: user(role), kept: JSON.stringify(user(role)), keptMark: 'a1' };
      for (const [age, asks] of [[0, 0], [DAY - 60000, 0], [DAY + 60000, 1], [-DAY - 60000, 1]]) {
        const later = await draw({ ...next, keptMenu: kept(role, Date.now() - age) });
        assert.equal(later.askedServer(), asks, `${role}, kept ${age} ms ago`);
        assert.equal(later.links(), later.painted.links, 'drawn from the start all the same');
        assert.equal(isFreshIn(later.saved), true);
      }
      // Without an answer it stays as it was, to be asked for in the next page
      const old = kept(role, Date.now() - 2 * DAY);
      const unanswered = await draw({ ...next, keptMenu: old, server: broken });
      assert.deepEqual([unanswered.askedServer(), unanswered.saved.menu, unanswered.links() === unanswered.painted.links], [1, old, true]);
      // In another session it is asked for anew, and nothing kept is drawn
      const other = await draw({ ...next, cookie: 'moilolon-session=b2', keptMenu: kept(role) });
      assert.deepEqual([named(other.painted.groups), other.askedServer()], [[], 1]);
    }
  });
  const isFreshIn = (saved: Record<string, string>) => Math.abs(Date.now() - JSON.parse(saved.menu).at) < DAY;

  // The first answer of the server may take longer than the visitor stays in a page
  it('are asked for once while the answer is on its way, whatever pages are shown meanwhile', async () => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    for (const [role, menu] of [['owner', OWNERS], ['family', FAMILY]]) {
      for (const atOnce of [true, false]) {
        const drawn = await draw({ ...site, cookie: 'moilolon-session=a1', user: user(role), server: () => held.then(() => says(role, JSON.parse(menu), roles[role])) });
        for (const path of ['/groceries/', '/', '/groceries/']) {
          drawn.show(path);
          await answered();
        }
        // It may come before home answers the last page, or after
        if (atOnce) {
          drawn.show('/');
        }
        release();
        await answered();
        assert.deepEqual([drawn.askedServer(), named(shown(drawn)), called(drawn), groupsIn(drawn.saved)], [1, named(menu), roles[role].en, menu], role);
      }
    }
  });

  it('are asked for again in a new session, though the answer of the other one is on its way', async () => {
    const answers: (() => void)[] = [];
    const server = () => new Promise<Response>((done) => {
      const role = answers.length ? 'family' : 'owner';
      answers.push(() => done(says(role, menuOf([role], catalogue), roles[role])));
    });
    const drawn = await draw({ ...site, cookie: 'moilolon-session=a1', user: user('owner'), server });
    Object.assign(drawn.home, { user: user('family'), mark: 'b2' });
    setMarker('b2');
    drawn.show('/groceries/');
    await answered();
    assert.equal(drawn.askedServer(), 2);
    // The one of before comes last
    answers.reverse().forEach((answer) => answer());
    await answered();
    assert.deepEqual([named(shown(drawn)), called(drawn), groupsIn(drawn.saved), drawn.saved.session], [['shared', 'chores'], 'Family', FAMILY, 'b2']);
  });

  it('are taken from a private page, newer than what was kept a moment ago', async () => {
    const before = [menuOf(['owner'], catalogue)![0]];
    const drawn = await draw({ ...site, path: '/p/ledger/', cookie: 'moilolon-session=a1', keptMark: 'a1', user: user('owner'), kept: JSON.stringify(user('owner')), keptMenu: keep('owner', before, roles.owner, Date.now() - 60000) });
    assert.deepEqual([drawn.askedServer(), groupsIn(drawn.saved)], [0, OWNERS]);
  });

  it('are asked for again when the role changes in the same session with the answer of the other on its way', async () => {
    const answers: (() => void)[] = [];
    const server = () => new Promise<Response>((done) => {
      const role = answers.length ? 'family' : 'owner';
      answers.push(() => done(says(role, menuOf([role], catalogue), roles[role])));
    });
    const drawn = await draw({ ...site, cookie: 'moilolon-session=a1', user: user('owner'), server });
    drawn.home.user = user('family');
    drawn.show('/groceries/');
    await answered();
    answers.forEach((answer) => answer());
    await answered();
    assert.deepEqual([drawn.askedServer(), named(shown(drawn)), called(drawn), groupsIn(drawn.saved)], [2, ['shared', 'chores'], 'Family', FAMILY]);
  });

  it('do not make the bar wait for a visitor whose role is none', async () => {
    await draw({ ...site, fails: true, kept: JSON.stringify({ ...OWNER, role: null }), keptMenu: null });
    assert.equal((document.documentElement.dataset as Record<string, string>).visitor, undefined);
  });

  // The one that shares the answer with the pages shown meanwhile must not wait for ever
  it('are asked for again in the next page when the server did not answer in ten seconds', async (t) => {
    const calls: { ms: number; giveUp: () => void }[] = [];
    t.mock.method(AbortSignal, 'timeout', (ms: number) => {
      const controller = new AbortController();
      calls.push({ ms, giveUp: () => controller.abort() });
      return controller.signal;
    });
    const hangs = (signal?: AbortSignal | null) => new Promise<Response>((_, fail) => signal?.addEventListener('abort', () => fail(signal.reason)));
    const server = (signal?: AbortSignal | null) => (calls.length > 1 ? says('owner', JSON.parse(OWNERS)) : hangs(signal));
    const drawn = await draw({ ...site, cookie: 'moilolon-session=a1', user: user('owner'), server });
    drawn.show('/groceries/');
    await answered();
    assert.deepEqual([drawn.askedServer(), calls.map(({ ms }) => ms)], [1, [10000]]);
    calls[0].giveUp();
    await answered();
    assert.deepEqual([drawn.askedServer(), named(shown(drawn)), drawn.saved.menu], [1, [], undefined]);
    drawn.show('/');
    await answered();
    assert.deepEqual([drawn.askedServer(), named(shown(drawn)), groupsIn(drawn.saved)], [2, ['ledger', 'shared'], OWNERS]);
  });

  it('are taken from what another tab was told in the same session, without asking', async () => {
    const drawn = await draw({ ...site, cookie: 'moilolon-session=a1', user: user('family'), server: broken });
    assert.deepEqual([drawn.askedServer(), named(shown(drawn)), called(drawn)], [1, [], undefined]);
    const later = kept('family', Date.now() + 1000);
    drawn.saved.menu = later;
    drawn.show('/groceries/');
    await answered();
    assert.deepEqual([drawn.askedServer(), named(shown(drawn)), called(drawn), drawn.saved.menu], [1, ['shared', 'chores'], 'Family', later]);
    // What this one was told before does not take its place
    const newer = keep('family', null, null, Date.now() + 2000);
    drawn.saved.menu = newer;
    drawn.show('/');
    await answered();
    assert.deepEqual([drawn.askedServer(), named(shown(drawn)), called(drawn), drawn.saved.menu], [1, [], undefined, newer]);
    // Nor is one of another session, which this browser does not have
    Object.assign(drawn.saved, { session: 'b2', menu: kept('family', Date.now() + 3000) });
    drawn.show('/groceries/');
    await answered();
    assert.deepEqual([named(shown(drawn)), drawn.saved.menu, drawn.saved.session], [[], newer, 'a1']);
  });

  it('are neither drawn nor kept from an answer for a role that is not the one home said', async () => {
    for (const [role, other] of [['owner', 'family'], ['family', 'owner'], ['viewer', 'owner'], ['family', 'viewer']]) {
      const server = () => says(other, menuOf([other], catalogue), labelOf(other, roles));
      const drawn = await draw({ ...site, user: user(role), server });
      assert.deepEqual([drawn.askedServer(), named(shown(drawn)), called(drawn), drawn.saved.menu], [1, [], undefined, undefined], `${other} for ${role}`);
      // What was known of the role stays, and is asked for again in the next page
      const old = kept(role, Date.now() - 2 * DAY);
      const known = await draw({ ...site, user: user(role), kept: JSON.stringify(user(role)), keptMenu: old, server });
      assert.deepEqual([known.askedServer(), known.links() === known.painted.links, known.saved.menu], [1, true, old]);
      known.show('/groceries/');
      await answered();
      assert.equal(known.askedServer(), 2);
    }
  });

  it('go with their name when somebody with the other role signs in, before anybody answers', async () => {
    for (const [before, after] of [['owner', 'family'], ['family', 'owner'], ['owner', 'viewer'], ['viewer', 'owner'], ['owner', 'owner']]) {
      const page = { ...site, kept: JSON.stringify(user(before)), keptMenu: kept(before), keptMark: 'a1' };
      // In the page they come back to
      const next = await draw({ ...page, cookie: 'moilolon-session=b2', user: { ...user(after), name: 'Eve' }, server: broken });
      assert.deepEqual([named(next.painted.groups), named(next.first.groups), next.painted.account.includes('Ana'), called(next), next.saved.menu], [[], [], false, undefined, undefined], `${before}, ${after}`);
      // In a page that was open
      const open = await draw({ ...page, cookie: 'moilolon-session=a1', user: user(before) });
      assert.equal(called(open), roles[before]?.en);
      Object.assign(open.home, { user: { ...user(after), name: 'Eve' }, mark: 'b2' });
      setMarker('b2');
      Object.assign(document, { visibilityState: 'visible' });
      open.focusWindow();
      assert.deepEqual([named(shown(open)), open.accountPanel.innerHTML, open.saved], [[], '', {}]);
      await answered();
      assert.deepEqual([open.askedServer(), called(open), groupsIn(open.saved)], [1, roles[after]?.en, JSON.stringify(menuOf([after], catalogue))]);
    }
  });

  it('are asked for once by a browser that kept only the menu, as before, or something else', async () => {
    for (const [role, menu] of [['owner', OWNERS], ['family', FAMILY]]) {
      for (const old of [menu, 'not json', '{}', keep(role, menuOf([role], catalogue), { en: 1 } as unknown as Words), kept(role).replace(/"at":\d+/, '"at":null')]) {
        const drawn = await draw({ ...site, user: user(role), kept: JSON.stringify(user(role)), keptMenu: old });
        assert.deepEqual([named(drawn.painted.groups), named(drawn.first.groups), drawn.askedServer()], [[], [], 1], old);
        assert.deepEqual([named(shown(drawn)), called(drawn), groupsIn(drawn.saved)], [named(menu), roles[role].en, menu]);
        drawn.show('/groceries/');
        await answered();
        assert.equal(drawn.askedServer(), 1);
      }
    }
  });

  it('go when home says the other role in the same session, even if the server cannot say its menu', async () => {
    for (const [before, menu, after, own] of [['owner', OWNERS, 'family', FAMILY], ['family', FAMILY, 'owner', OWNERS]]) {
      const page = { ...site, kept: JSON.stringify(user(before)), keptMenu: kept(before), user: user(after) };
      const unanswered = await draw({ ...page, server: broken });
      assert.deepEqual(named(unanswered.painted.groups), named(menu));
      assert.deepEqual([named(shown(unanswered)), called(unanswered), unanswered.saved.menu], [[], undefined, undefined], `from ${before} to ${after}`);
      const answered = await draw(page);
      assert.deepEqual([named(shown(answered)), called(answered), groupsIn(answered.saved)], [named(own), roles[after].en, own]);
    }
  });

  it('go too when the role changes with the menu already given by the server', async () => {
    const drawn = await draw({ ...site, user: user('owner') });
    assert.equal(groupsIn(drawn.saved), OWNERS);
    drawn.home.user = user('family');
    let now: string | undefined = 'nothing yet';
    drawn.home.arrived = () => setTimeout(() => (now = drawn.saved.menu));
    drawn.show('/groceries/');
    await answered();
    assert.ok(!named(now).includes('ledger'), 'not kept, not even while the server answers');
    assert.deepEqual([named(shown(drawn)), called(drawn), groupsIn(drawn.saved)], [['shared', 'chores'], 'Family', FAMILY]);
  });

  // Home may say another role than the one the server let in: it changed in between
  it('are not kept for a role that their page was not served to', async () => {
    for (const [path, servedTo, role] of [['/p/ledger/', 'owner', 'family'], ['/p/chores/', 'family', 'owner'], ['/p/shared/', 'owner', 'family'], ['/p/shared/', 'family', 'owner'], ['/p/ledger/', 'owner', 'viewer']]) {
      const drawn = await draw({ ...site, path, servedTo, user: user(role), server: broken });
      assert.equal(drawn.saved.menu, undefined, `${path} as ${role}`);
      // When that role was kept in this session, its own menu takes the place of the one of the page once
      // home answers, and not before
      const known = await draw({ ...site, path, servedTo, cookie: 'moilolon-session=a1', user: user(role), kept: JSON.stringify(user(role)), keptMark: 'a1', keptMenu: kept(role), server: broken });
      const own = menuOf([role], catalogue);
      assert.deepEqual([known.askedServer(), groupsIn(known.saved), known.first.groups], [0, JSON.stringify(own), known.painted.groups], `${path} as ${role}, who was kept`);
      assert.deepEqual(named(shown(known)), named(JSON.stringify(own)));
    }
    // With an answer, the menu is the one of the role they have now
    const now = await draw({ ...site, path: '/p/shared/', servedTo: 'owner', user: user('family') });
    assert.deepEqual([now.askedServer(), groupsIn(now.saved), named(shown(now))], [1, FAMILY, ['shared', 'chores']]);
    // With none, nothing private stays; and the one of the page is there if its role comes back
    const none = await draw({ ...site, path: '/p/shared/', servedTo: 'owner', user: user('family'), server: () => says('family', null) });
    assert.deepEqual([groupsIn(none.saved), named(shown(none))], ['null', []]);
    none.home.user = user('owner');
    none.comeBack();
    await answered();
    assert.deepEqual([groupsIn(none.saved), named(shown(none)), called(none), none.askedServer()], [OWNERS, ['ledger', 'shared'], 'Owner', 1]);
  });

  it('open to their roles alone, and an address with nothing only to who may enter them all', () => {
    const open = (role: string | null | undefined, list = catalogue) => ['ledger', 'shared', 'chores', 'nothing'].filter((name) => mayEnter(role, `/p/${name}/`, list));
    assert.deepEqual(open('owner'), ['ledger', 'shared']);
    assert.deepEqual(open('family'), ['shared', 'chores']);
    assert.deepEqual(open('owner', [catalogue[0]]), ['ledger', 'shared', 'chores', 'nothing']);
    for (const role of ['viewer', '', null, undefined]) {
      assert.deepEqual(open(role), []);
    }
    assert.ok(mayEnter('family', '/p/chores', catalogue), 'also without the last slash');
    // An address is of the panel whose path it starts with, whole
    assert.deepEqual(['ledger/2026', 'shared/a/b', 'chores/2026', 'choresome', 'nothing/chores'].filter((name) => mayEnter('family', `/p/${name}/`, catalogue)), ['shared/a/b', 'chores/2026']);
    assert.ok(mayEnter('family', '/p/chores/2026', catalogue));
    for (const role of ['viewer', '', null, undefined]) {
      assert.ok(!mayEnter(role, '/p/chores/2026/', catalogue));
    }
    // Of the longest one if several do, in any order
    const inside = [group(entry('chores', ['family']), entry('chores/money', ['owner']))];
    for (const list of [inside, [{ ...inside[0], entries: inside[0].entries.toReversed() }]]) {
      assert.deepEqual(['chores', 'chores/2026', 'chores/money', 'chores/money/2026'].map((name) => ['owner', 'family'].filter((role) => mayEnter(role, `/p/${name}/`, list)).join()), ['family', 'family', 'owner', 'owner']);
    }
    assert.ok(!mayEnter('owner', '/p/', []), 'nor to anybody without panels');
  });

  // The package reads the session of a request and sends away whoever has none of the roles asked for:
  // one, or a list, compared whole. Here it is given by hand; through the real one go messages.test.ts,
  // with the panels of the site, and private-menu.test.ts, with one of several roles
  const packageFor = (role: string | null | undefined) => {
    const session = role === undefined ? null : { userId: 'a', email: undefined, role, claims: {} };
    const asked: (string | readonly string[])[] = [];
    return {
      asked,
      getSession: async () => session,
      requireRole: async (wanted: string | readonly string[]) => {
        asked.push(wanted);
        if (!session) {
          throw new Error('sign in');
        }
        if (session.role === null || ![wanted].flat().includes(session.role)) {
          throw new Error('no access');
        }
        return session;
      },
    };
  };

  it('have a gate that asks once, for the whole list of roles of the panel, whoever comes', async () => {
    for (const [path, list] of [['/p/ledger/', ['owner']], ['/p/shared/', ['owner', 'family']], ['/p/chores/2026/', ['family']]] as const) {
      for (const role of ['owner', 'family', 'viewer', null, undefined]) {
        const auth = packageFor(role);
        await enterPanel(path, catalogue, auth).catch(() => {});
        assert.deepEqual(auth.asked, [list], `${path} as ${role}`);
      }
    }
    // The types ask for one role at least. A list with none is for nobody
    const closed = [group({ ...entry('closed', ['owner']), roles: [] as unknown as [string] })];
    for (const role of ['owner', 'undefined', '', null]) {
      const auth = packageFor(role);
      await assert.rejects(enterPanel('/p/closed/', closed, auth), /no access/, `${role}`);
      assert.deepEqual(auth.asked, [[]]);
    }
  });

  it('let in at their gate only their roles, whom it names, and give the title to nobody else', async () => {
    const visit = async (role: string | null | undefined, path: string) => {
      const auth = packageFor(role);
      const gate = await enterPanel(path, catalogue, auth).then((entered) => entered.role, (error: Error) => error.message);
      return [gate, await titleToEnter(path, 'The title', catalogue, auth).catch((error: Error) => error.message)];
    };
    for (const [path, , role] of PAGES) {
      assert.deepEqual(await visit(role, path), [role, 'The title'], `${path} as ${role}`);
    }
    for (const [path, role] of [['/p/ledger/', 'family'], ['/p/ledger/2026/', 'family'], ['/p/chores/', 'owner'], ['/p/chores/2026/', 'owner'], ['/p/shared/', 'viewer'], ['/p/shared/', 'own'], ['/p/shared/', null]] as const) {
      assert.deepEqual(await visit(role, path), ['no access', undefined], `${path} as ${role}`);
    }
    assert.deepEqual(await visit(undefined, '/p/shared/'), ['sign in', undefined]);
    // A page of no panel gets an error from both, whoever asks
    const unknown = '/p/unknown/ is not in the catalogue of private panels';
    for (const role of ['owner', 'viewer', undefined]) {
      assert.deepEqual(await visit(role, '/p/unknown/'), [unknown, unknown], `as ${role}`);
    }
  });

  // The compiler asks for it too. A role may have a name and no panel yet
  it('are, in the site, of roles that it knows, which have a name in both languages', () => {
    const named = Object.keys(ROLES);
    assert.deepEqual(PRIVATE_MENU.flatMap((g) => g.entries.flatMap((e) => e.roles)).filter((role) => !named.includes(role)), []);
    for (const role of named) {
      const label = labelOf(role);
      assert.ok(label?.en && label.es, role);
    }
    assert.deepEqual([labelOf('viewer'), labelOf('constructor'), labelOf(null)], [null, null, null]);
  });
});

describe('the switcher of the sites', () => {
  // The scripts that the menu put in the <head>
  const scripts = () => ((globalThis.document as unknown as { head: Element }).head.appended as (Element & { src?: string; defer?: boolean })[]).map(({ src, defer }) => ({ src, defer }));

  it('is the script of home, once, on a public page and on a private one', async () => {
    for (const path of ['/', '/p/messages/']) {
      await draw({ path });
      assert.deepEqual(scripts(), [{ src: 'https://moilolon.com/nav.js', defer: true }], path);
    }
  });

  it('is not there when embedded', async () => {
    settings.embed = true;
    try {
      await draw();
      assert.deepEqual(scripts(), []);
    } finally {
      settings.embed = false;
    }
  });
});

describe('the account entry', () => {
  it('is the sign-in back to this page without a session, and home is not asked', async () => {
    const drawn = await draw({ path: '/groceries/' });
    assert.equal(drawn.asked.length, 0);
    assert.match(drawn.account.innerHTML, /<a class="item" id="account-entry" href="https:\/\/moilolon\.com\/login">.*Sign in<\/span>.*Entrar<\/span><\/a>/);
    assert.equal(drawn.painted.address, 'https://moilolon.com/login?next=https%3A%2F%2Fdashboard.moilolon.com%2Fgroceries%2F');
    assert.doesNotMatch(shown(drawn), /messages|Portfolio|Messages|Mensajes/);
  });

  it('is who is signed in, and the owner gets the private entries, with one request', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    assert.deepEqual(drawn.asked, ['https://moilolon.com/api/session']);
    assert.match(drawn.account.innerHTML, /<img src="https:\/\/example\.com\/a\.png" alt=""><span class="who">Ana &lt;b&gt;<\/span>/);
    assert.match(drawn.accountPanel.innerHTML, /action="https:\/\/moilolon\.com\/logout".*Sign out<\/button>/);
    assert.match(shown(drawn), /Portfolio<\/span><\/div><a class="item" href="\/p\/messages\/">/);
  });

  it('heads its panel with the picture, the name and, when the server has a name for it, the role', async () => {
    const owner = (await draw({ cookie: SIGNED, user: OWNER })).accountPanel.innerHTML;
    assert.match(owner, /<span class="picture"><img src="https:\/\/example\.com\/a\.png" alt=""><\/span>/);
    assert.match(owner, /<div class="name" title="Ana &lt;b&gt;">Ana &lt;b&gt;<\/div><div class="role">Owner<\/div>/);
    const viewer = (await draw({ cookie: SIGNED, user: { ...OWNER, avatar: null, role: 'viewer' } })).accountPanel.innerHTML;
    assert.match(viewer, /<span class="picture"><svg/);
    assert.doesNotMatch(viewer, /class="role"/);
    setLanguage('es');
    try {
      assert.match((await draw({ cookie: SIGNED, user: OWNER })).accountPanel.innerHTML, /<div class="role">Propietario<\/div>/);
    } finally {
      setLanguage('en');
    }
  });

  it('takes the name of the role as text, whatever it says', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER, server: () => says('owner', OWNERS, { en: '<img src=x>', es: 'x' }) });
    assert.match(drawn.accountPanel.innerHTML, /<div class="role">&lt;img src=x&gt;<\/div>/);
  });

  it('gets the name of the role when it comes, with its panel open and the keyboard where they were', async () => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    const drawn = await draw({ cookie: SIGNED, user: OWNER, server: () => held.then(() => says('owner', OWNERS)) });
    const entry = drawn.accountEntry;
    entry.click();
    drawn.signOut.focus();
    assert.doesNotMatch(drawn.accountPanel.innerHTML, /class="role"/);
    release();
    await answered();
    assert.match(drawn.accountPanel.innerHTML, /<div class="role">Owner<\/div>/);
    assert.equal(drawn.accountEntry, entry, 'the entry itself is not drawn again');
    assert.deepEqual([drawn.accountPanel.hidden, drawn.focused() === drawn.signOut], [false, true]);
    entry.click();
    assert.equal(drawn.accountPanel.hidden, true, 'one click closes it');
  });

  it('shows the user icon for an avatar that is not https', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, avatar: 'javascript:alert(1)' } });
    assert.doesNotMatch(drawn.account.innerHTML, /<img/);
    assert.match(drawn.account.innerHTML, /<svg/);
  });

  it('gives way to the user icon when the picture does not load, in the entry and in its panel', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    for (const image of [drawn.accountEntry.img!, drawn.accountPanel.img!]) {
      assert.equal(image.outerHTML, '');
      image.fail();
      assert.match(image.outerHTML, /^<svg [^>]*aria-hidden="true"><circle /);
    }
  });

  it('gives no private entry to another role', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, role: 'viewer' } });
    assert.match(drawn.account.innerHTML, /class="who"/);
    assert.doesNotMatch(shown(drawn), /Portfolio/);
  });

  it('asks once on the private page too, which shows its entry from the start', async () => {
    const drawn = await draw({ path: '/p/messages/', cookie: SIGNED, user: OWNER });
    assert.equal(drawn.asked.length, 1);
    assert.match(drawn.first.groups, /Portfolio<\/span><\/div><a class="item current" href="\/p\/messages\/" aria-current="page">/);
  });

  it('is not there when embedded, and home is not asked', async () => {
    settings.embed = true;
    try {
      const drawn = await draw({ cookie: SIGNED, user: OWNER });
      assert.equal(drawn.asked.length, 0);
      assert.equal(drawn.entries.innerHTML, drawn.painted.groups);
      assert.doesNotMatch(drawn.account.innerHTML, /class="who"/);
    } finally {
      settings.embed = false;
    }
  });

  it('signs out to the same page on a public one', async () => {
    const address = 'https://dashboard.moilolon.com/groceries/?p=milk';
    const drawn = await draw({ path: '/groceries/', address, cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    assert.equal((drawn.accountNext as Element & { value?: string }).value, address);
  });

  it('signs out to the summary on a private page', async () => {
    const drawn = await draw({ path: '/p/messages/', cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    assert.equal((drawn.accountNext as Element & { value?: string }).value, 'https://dashboard.moilolon.com/');
    assert.equal(logoutNext(entryAt('/'), 'https://dashboard.moilolon.com/?lang=es'), 'https://dashboard.moilolon.com/?lang=es');
  });

  it('says whose account its button is, in both languages', async () => {
    const english = await draw({ cookie: SIGNED, user: OWNER });
    assert.match(english.account.innerHTML, /aria-label="Account of Ana &lt;b&gt;" title="Account of Ana &lt;b&gt;"/);
    setLanguage('es');
    try {
      const spanish = await draw({ cookie: SIGNED, user: OWNER });
      assert.match(spanish.account.innerHTML, /aria-label="Cuenta de Ana &lt;b&gt;"/);
    } finally {
      setLanguage('en');
    }
  });

  it('keeps the keyboard on the entry that replaces the sign-in when home answers', async () => {
    let signIn: Element | undefined;
    const drawn = await draw({ cookie: SIGNED, user: OWNER, early: ({ entry }) => (signIn = entry()).focus() });
    assert.notEqual(drawn.accountEntry, signIn);
    assert.equal(drawn.focused(), drawn.accountEntry);
  });

  it('keeps the keyboard on the page\'s link when the owner\'s entries are drawn', async () => {
    const drawn = await draw({
      cookie: SIGNED,
      user: OWNER,
      early: ({ entries }) => {
        const before = new Element(entries);
        before.setAttribute('href', '/groceries/');
        before.focus();
      },
    });
    assert.equal(drawn.focused(), drawn.links().find((a) => a.getAttribute('href') === '/groceries/'));
  });

  it('takes no focus of its own when home answers', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    assert.equal(drawn.focused(), undefined);
  });

  it('has the bottom of the menu before the pages on a phone, for the keyboard, and after them otherwise', async () => {
    const drawn = await draw({ phone: true });
    const before = () => drawn.menu.children.indexOf(drawn.bottom) < drawn.menu.children.indexOf(drawn.entries);
    assert.equal(before(), true);
    drawn.settingsButton.focus();
    drawn.width.matches = false;
    drawn.width.listeners.forEach(({ listener }) => listener({} as Click));
    assert.equal(before(), false);
    assert.equal(drawn.focused(), drawn.settingsButton);
  });

  it('closes a panel with Escape and goes back to its button', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    const { accountPanel, settingsPanel, settingsButton, page } = drawn;
    for (const [button, panel] of [[settingsButton, settingsPanel], [drawn.accountEntry, accountPanel]]) {
      button.click();
      new Element(page).focus();
      panel.press('Tab');
      assert.equal(panel.hidden, false);
      panel.press('Escape');
      assert.equal(panel.hidden, true);
      assert.equal(button.attributes['aria-expanded'], 'false');
      assert.equal(drawn.focused(), button);
    }
    const elsewhere = new Element(page);
    elsewhere.focus();
    elsewhere.press('Escape');
    assert.equal(drawn.focused(), elsewhere, 'with nothing open, Escape moves nothing');
  });

  it('has only one panel open at a time', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    const { accountEntry, accountPanel, settingsButton, settingsPanel, page } = drawn;
    accountEntry.click();
    assert.equal(accountPanel.hidden, false);
    assert.equal(accountEntry.attributes['aria-expanded'], 'true');
    settingsButton.click();
    assert.equal(settingsPanel.hidden, false);
    assert.equal(accountPanel.hidden, true);
    accountEntry.click();
    assert.equal(settingsPanel.hidden, true);
    new Element(page).click();
    assert.equal(accountPanel.hidden, true);
    assert.equal(accountEntry.attributes['aria-expanded'], 'false');
  });

  it('takes the sign-in back to the address of the moment it is used', async () => {
    const drawn = await draw({ path: '/groceries/' });
    const link = drawn.accountEntry as Element & { href?: string };
    for (const type of ['pointerdown', 'focus', 'click']) {
      const address = `https://dashboard.moilolon.com/groceries/?by=${type}`;
      (globalThis.location as { href: string }).href = address;
      link.dispatch(type);
      assert.equal(link.href, `https://moilolon.com/login?next=${encodeURIComponent(address)}`);
    }
  });

  it('has in its panel who it is and then the way out, and nothing without a visitor', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, avatar: null } });
    assert.equal(drawn.accountPanel.innerHTML, `<div class="profile"><span class="picture">${icon('user')}</span><div class="about"><div class="name" title="Ana &lt;b&gt;">Ana &lt;b&gt;</div><div class="role">Owner</div></div></div>`
    + `<form method="post" action="https://moilolon.com/logout"><input type="hidden" name="next" id="account-next"><button type="submit">${icon('out')}Sign out</button></form><p class="failed" id="account-failed" role="alert"></p>`);
    assert.equal(drawn.accountPanel.hidden, true);
    assert.equal((await draw()).accountPanel.innerHTML, '');
  });

  it('closes and empties its panel when home says that there is nobody, with the keyboard on the sign-in', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    drawn.signOut.focus();
    drawn.home.user = null;
    drawn.comeBack();
    await answered();
    assert.deepEqual([drawn.accountPanel.hidden, drawn.accountPanel.innerHTML], [true, '']);
    assert.match(drawn.account.innerHTML, /^<a class="item" id="account-entry"/);
    assert.equal(drawn.focused(), drawn.accountEntry);
  });

  it('stays open, with the keyboard where it was, when home says another name', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    for (const [name, onEntry] of [['Eva', true], ['Bea', false]] as const) {
      const before = drawn.accountEntry;
      (onEntry ? before : drawn.signOut).focus();
      drawn.home.user = { ...OWNER, name };
      drawn.comeBack();
      await answered();
      assert.notEqual(drawn.accountEntry, before);
      assert.match(drawn.accountPanel.innerHTML, new RegExp(`title="${name}"`));
      assert.deepEqual([drawn.accountPanel.hidden, drawn.accountEntry.attributes['aria-expanded']], [false, 'true'], name);
      assert.equal(drawn.focused(), onEntry ? drawn.accountEntry : drawn.signOut);
    }
  });

  it('gives way to the user icon for a picture that failed before the script came', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    Object.assign(drawn.accountPanel.img!, { complete: true, naturalWidth: 0 });
    drawn.home.user = { ...OWNER, name: 'Eva' };
    drawn.comeBack();
    await answered();
    assert.equal(drawn.accountPanel.img!.outerHTML, icon('user'));
    assert.equal(drawn.accountEntry.img!.outerHTML, '', 'the one of the entry has not failed');
  });

  it('leaves no listener behind when it is drawn again', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    const count = () => ['click', 'keydown'].map((type) => drawn.page.listeners.filter((l) => l.type === type).length);
    // One of the settings and one of the account
    assert.deepEqual(count(), [2, 2]);
    for (const name of ['Eva', 'Bea']) {
      drawn.home.user = { ...OWNER, name };
      drawn.comeBack();
      await answered();
      assert.deepEqual(count(), [2, 2], name);
    }
    drawn.home.user = null;
    drawn.comeBack();
    await answered();
    assert.deepEqual(count(), [1, 1], 'only the settings have a panel then');
  });
});

describe('the remembered account', () => {
  const kept = JSON.stringify(OWNER);

  it('draws the menu before home answers, and leaves it alone when the answer is the same', async () => {
    let entry: Element | undefined;
    const drawn = await draw({ cookie: SIGNED, user: OWNER, kept, early: (parts) => (entry = parts.entry()) });
    assert.match(drawn.first.account, /<span class="who">Ana &lt;b&gt;<\/span>/);
    assert.match(drawn.first.groups, /href="\/p\/messages\/"/);
    assert.equal(drawn.accountEntry, entry);
    assert.equal(drawn.asked.length, 1);
  });

  it('keeps what the menu shows of the answer, and nothing else', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, email: 'ana@example.com' } as User });
    assert.deepEqual(JSON.parse(drawn.saved.account), OWNER);
  });

  it('is corrected and forgotten when home says there is nobody', async () => {
    const drawn = await draw({ cookie: SIGNED, user: null, kept });
    assert.match(drawn.account.innerHTML, /<a class="item" id="account-entry"/);
    assert.equal(drawn.accountPanel.innerHTML, '');
    assert.doesNotMatch(shown(drawn), /Portfolio/);
    assert.equal('account' in drawn.saved, false);
  });

  it('is corrected when home says another role, and one click still opens the panel', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, role: 'viewer' }, kept });
    assert.doesNotMatch(shown(drawn), /Portfolio/);
    assert.doesNotMatch(drawn.accountPanel.innerHTML, /class="role"/);
    assert.equal(JSON.parse(drawn.saved.account).role, 'viewer');
    drawn.accountEntry.click();
    assert.equal(drawn.accountPanel.hidden, false);
  });

  it('keeps its open panel open, and the keyboard in it, when home says someone else is signed in', async () => {
    const drawn = await draw({
      cookie: SIGNED,
      user: { ...OWNER, name: 'Eve', role: 'viewer' },
      kept,
      early: ({ entry, signOut }) => {
        entry().click();
        signOut().focus();
      },
    });
    assert.equal(drawn.accountPanel.hidden, false);
    assert.equal(drawn.accountEntry.attributes['aria-expanded'], 'true');
    assert.match(drawn.accountPanel.innerHTML, /Eve/);
    assert.equal(drawn.focused(), drawn.signOut);
    assert.equal((drawn.accountNext as Element & { value?: string }).value, 'https://dashboard.moilolon.com/');
    drawn.accountEntry.click();
    assert.equal(drawn.accountPanel.hidden, true, 'one click still closes it');
  });

  it('closes the open panel when there is nobody any more', async () => {
    const drawn = await draw({ cookie: SIGNED, user: null, kept, early: ({ entry }) => entry().click() });
    assert.equal(drawn.accountPanel.hidden, true);
  });

  it('moves the keyboard from an entry that goes with the role to the one of the page', async () => {
    const drawn = await draw({
      path: '/groceries/',
      cookie: SIGNED,
      user: { ...OWNER, role: 'viewer' },
      kept,
      early: ({ entries }) => {
        const messages = new Element(entries);
        messages.setAttribute('href', '/p/messages/');
        messages.focus();
      },
    });
    assert.equal(drawn.focused(), drawn.links().find((a) => a.getAttribute('href') === '/groceries/'));
  });

  it('stays, but for who it is, when home does not answer', async () => {
    const drawn = await draw({ cookie: SIGNED, kept, fails: true });
    assert.match(drawn.first.account, /class="who"/);
    assert.doesNotMatch(drawn.account.innerHTML, /Ana/);
    assert.match(shown(drawn), /Portfolio/);
    assert.equal(drawn.saved.account, kept);
  });

  it('keeps the entry of a private page, whatever role home says, until the server says that it has none', async () => {
    const page = { path: '/p/messages/', cookie: SIGNED, user: { ...OWNER, role: 'viewer' }, kept };
    assert.match(shown(await draw({ ...page, server: () => new Response('', { status: 500 }) })), /Portfolio/);
    assert.match(shown(await draw({ ...page, user: { ...OWNER, role: null } })), /Portfolio/);
    assert.doesNotMatch(shown(await draw(page)), /Portfolio/);
  });

  it('is forgotten and not drawn without the cookie, and home is not asked', async () => {
    const drawn = await draw({ user: OWNER, kept });
    assert.match(drawn.first.account, /id="account-entry" href="https:\/\/moilolon\.com\/login/);
    assert.doesNotMatch(drawn.first.groups, /Portfolio/);
    assert.equal(drawn.asked.length, 0);
    assert.deepEqual(drawn.saved, {});
  });

  it('is forgotten on sign-out, and an answer still on its way does not bring it back', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER, kept, early: ({ accountPanel }) => accountPanel.submit() });
    assert.equal('account' in drawn.saved, false);
    const later = await draw({ cookie: SIGNED, user: OWNER });
    later.accountPanel.submit();
    await answered();
    assert.equal('account' in later.saved, false);
  });

  it('ignores what does not have its shape', async () => {
    for (const tampered of ['not json', '"owner"', 'null', '{"role":"owner"}', '{"name":1,"avatar":null,"role":"owner"}', '{"name":"Eve","avatar":{},"role":"owner"}', '{"name":"Eve","avatar":null,"role":["owner"]}']) {
      const drawn = await draw({ cookie: SIGNED, fails: true, kept: tampered });
      assert.match(drawn.first.account, /href="https:\/\/moilolon\.com\/login/, tampered);
      assert.doesNotMatch(drawn.first.groups, /Portfolio/, tampered);
    }
  });

  it('writes nothing of its own into the page', async () => {
    const kept = JSON.stringify({ name: '"><img src=x onerror=alert(1)>', avatar: 'javascript:alert(1)', role: '<script>' });
    let panel = '';
    const drawn = await draw({ cookie: SIGNED, fails: true, kept, early: ({ accountPanel }) => (panel = accountPanel.innerHTML) });
    for (const html of [drawn.first.account, panel]) {
      assert.match(html, /&quot;&gt;&lt;img src=x/);
      assert.doesNotMatch(html, /<img|<script|javascript:/);
    }
  });

  it('is neither read nor forgotten when embedded', async () => {
    settings.embed = true;
    try {
      const drawn = await draw({ user: OWNER, kept });
      assert.equal(drawn.asked.length, 0);
      assert.equal(drawn.saved.account, kept);
      assert.doesNotMatch(drawn.account.innerHTML, /class="who"/);
    } finally {
      settings.embed = false;
    }
  });
});

// Home may not say who is there: with an error, whatever it is, or with no answer. It is not nobody
describe('a session that home could not tell', () => {
  const kept = JSON.stringify(OWNER);
  const OF_A1 = { cookie: 'moilolon-session=a1', kept, keptMark: 'a1' };
  const isUnknown = (html: string) => /^<button type="button" class="item" id="account-entry"[^>]* aria-label="Account: Your session could not be checked"/.test(html);
  const everything = (drawn: Awaited<ReturnType<typeof draw>>) => drawn.account.innerHTML + drawn.accountPanel.innerHTML;
  const turn = (drawn: Awaited<ReturnType<typeof draw>>, visibilityState = 'visible') => {
    Object.assign(document, { visibilityState });
    drawn.page.dispatch('visibilitychange');
  };

  it('is said in the entry and its panel, with the way out and nobody\'s name, picture or role', async () => {
    for (const options of [{ cookie: SIGNED }, { cookie: SIGNED, kept }, OF_A1, { ...OF_A1, path: '/p/messages/' }]) {
      const drawn = await draw({ ...options, fails: true });
      assert.ok(isUnknown(drawn.account.innerHTML), JSON.stringify(options));
      assert.match(drawn.account.innerHTML, /Account<\/span>.*Cuenta<\/span><\/button>$/);
      assert.equal(drawn.accountPanel.innerHTML, `<p class="note">Your session could not be checked</p><form method="post" action="https://moilolon.com/logout"><input type="hidden" name="next" id="account-next"><button type="submit">${icon('out')}Sign out</button></form><p class="failed" id="account-failed" role="alert"></p>`);
      assert.doesNotMatch(everything(drawn), /Ana|<img|Owner|class="role"/);
      assert.equal(drawn.account.dataset.painted, undefined, 'nor in what the first paint noted');
      drawn.accountEntry.click();
      assert.equal(drawn.accountPanel.hidden, false);
      assert.equal(drawn.askedServer(), 0, 'nothing private is asked for');
    }
  });

  it('is said in Spanish in a page in Spanish', async () => {
    setLanguage('es');
    try {
      const drawn = await draw({ ...OF_A1, fails: true });
      assert.match(drawn.account.innerHTML, /aria-label="Cuenta: No se ha podido comprobar tu sesión"/);
      assert.match(drawn.accountPanel.innerHTML, /<p class="note">No se ha podido comprobar tu sesión<\/p>.*Salir<\/button>/);
    } finally {
      setLanguage('en');
    }
  });

  it('is any error of home, and nobody is only what home says', async () => {
    for (const status of [401, 403, 429, 500, 503]) {
      assert.ok(isUnknown((await draw({ ...OF_A1, broken: () => new Response('{"user":null}', { status }) })).account.innerHTML), String(status));
    }
    assert.ok(isUnknown((await draw({ ...OF_A1, broken: () => new Response('<html>') })).account.innerHTML));
    assert.match((await draw({ ...OF_A1, user: null })).account.innerHTML, /^<a class="item"/);
  });

  it('leaves the entries of the menu as they are, and keeps them for the next page', async () => {
    const drawn = await draw({ ...OF_A1, fails: true });
    assert.equal(drawn.links(), drawn.painted.links);
    assert.match(shown(drawn), /messages/);
    drawn.show('/groceries/');
    await answered();
    assert.match(shown(drawn), /messages/);
    assert.deepEqual(undated(drawn.saved), { account: kept, menu: { role: 'owner', label: ROLES.owner, groups: OWNERS }, session: 'a1', unchecked: 'a1' });
  });

  it('is what the next page paints from the start, in that session alone', async () => {
    for (const memory of [{ kept, keptMark: 'a1' }, {}]) {
      const next = await draw({ cookie: 'moilolon-session=a1', ...memory, unchecked: 'a1', fails: true });
      assert.ok(isUnknown(next.painted.account));
      assert.equal(next.accountEntry, next.painted.entry, 'and it is left as it is');
      assert.doesNotMatch(next.painted.account + next.first.account + everything(next), /Ana/);
      assert.equal(/messages/.test(next.painted.groups), 'kept' in memory);
      assert.equal(next.saved.unchecked, 'a1');
    }
    for (const [cookie, unchecked] of [['moilolon-session=b2', 'a1'], ['', 'a1']]) {
      const other = await draw({ cookie, unchecked, user: OWNER });
      assert.match(other.painted.account, /^<a class="item"/, cookie);
      assert.equal(other.saved.unchecked, undefined);
    }
  });

  it('ends with a good answer, of the same person, of another one or of nobody', async () => {
    for (const user of [OWNER, { ...OWNER, name: 'Eve' }, null]) {
      const drawn = await draw({ ...OF_A1, fails: true });
      drawn.accountEntry.click();
      drawn.signOut.focus();
      Object.assign(drawn.home, { broken: undefined, user });
      turn(drawn);
      await answered();
      assert.match(drawn.account.innerHTML, user ? new RegExp(`class="who">${user.name.slice(0, 3)}`) : /^<a class="item"/);
      assert.doesNotMatch(everything(drawn), /could not be checked/);
      assert.equal(drawn.accountPanel.hidden, !user);
      assert.equal(drawn.focused(), user ? drawn.signOut : drawn.accountEntry);
      assert.equal(drawn.saved.unchecked, undefined);
    }
  });

  it('is asked for again when the page is seen or the network is back, and at no other time', async () => {
    const drawn = await draw({ ...OF_A1, fails: true });
    let times = 1;
    for (const comeBack of [() => turn(drawn), () => drawn.online(), () => turn(drawn)]) {
      turn(drawn, 'hidden');
      drawn.online();
      await answered();
      assert.equal(drawn.asked.length, times, 'not while it is hidden');
      Object.assign(document, { visibilityState: 'visible' });
      comeBack();
      drawn.online();
      turn(drawn);
      assert.equal(drawn.asked.length, ++times, 'once, though more comes with the answer on its way');
      await answered();
      assert.equal(drawn.asked.length, times);
    }
    Object.assign(drawn.home, { broken: undefined, user: OWNER });
    turn(drawn);
    await answered();
    times = drawn.asked.length;
    turn(drawn);
    drawn.online();
    assert.equal(drawn.asked.length, times, 'not once it is known');
  });

  it('is asked about once when it also changed on another tab', async () => {
    const drawn = await draw({ ...OF_A1, fails: true });
    Object.assign(drawn.home, { broken: undefined, user: OWNER, mark: 'b2' });
    setMarker('b2');
    turn(drawn);
    assert.equal(drawn.asked.length, 2);
    await answered();
    assert.match(drawn.account.innerHTML, /class="who">Ana/);
    assert.equal(drawn.asked.length, 2);
  });

  it('is of nobody when another tab signed out before the error came', async () => {
    const drawn = await draw({ ...OF_A1, fails: true, early: () => setMarker(null) });
    assert.match(drawn.account.innerHTML, /^<a class="item"/);
    assert.deepEqual(drawn.saved, {});
  });

  it('is one with no answer in ten seconds, until it comes', async (test) => {
    const drawn = await draw({ ...OF_A1, user: OWNER });
    let answer = () => {};
    drawn.home.held = new Promise<void>((done) => (answer = done));
    test.mock.timers.enable({ apis: ['setTimeout'] });
    drawn.comeBack();
    test.mock.timers.tick(9_999);
    assert.match(drawn.account.innerHTML, /class="who">Ana/);
    test.mock.timers.tick(1);
    assert.ok(isUnknown(drawn.account.innerHTML));
    turn(drawn);
    assert.equal(drawn.asked.length, 2, 'the same request is waited for');
    test.mock.timers.reset();
    answer();
    await answered();
    assert.match(drawn.account.innerHTML, /class="who">Ana/);
    assert.equal(drawn.asked.length, 2);
  });

  it('is not said of a page left behind, nor after an answer', async (test) => {
    const drawn = await draw({ ...OF_A1, user: OWNER });
    test.mock.timers.enable({ apis: ['setTimeout'] });
    drawn.home.held = new Promise<void>(() => {});
    drawn.comeBack();
    drawn.home.held = undefined;
    drawn.comeBack();
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
    }
    test.mock.timers.tick(60_000);
    test.mock.timers.reset();
    await answered();
    assert.match(drawn.account.innerHTML, /class="who">Ana/);
  });

  it('is not taken for known by what the server says later of the role', async () => {
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    const drawn = await draw({ cookie: 'moilolon-session=a1', user: OWNER, server: () => held.then(() => says('owner', OWNERS)) });
    drawn.home.broken = () => new Response('', { status: 503 });
    drawn.show('/groceries/');
    await answered();
    assert.ok(isUnknown(drawn.account.innerHTML));
    answer();
    await answered();
    assert.ok(isUnknown(drawn.account.innerHTML));
    assert.equal(drawn.saved.unchecked, 'a1');
  });
});

describe('signing out', () => {
  const kept = JSON.stringify(OWNER);
  const OF_A1 = { cookie: 'moilolon-session=a1', kept, keptMark: 'a1', user: OWNER };
  const FAILED = 'Could not sign out. Try again.';
  const refused = () => {
    throw new TypeError('Failed to fetch');
  };

  it('goes to the summary from a private page and stays on a public one', async () => {
    const inside = await draw({ ...OF_A1, path: '/p/messages/' });
    inside.accountPanel.submit();
    await answered();
    assert.deepEqual([inside.went, inside.reloaded], [['https://dashboard.moilolon.com/'], []]);
    const outside = await draw({ ...OF_A1, path: '/groceries/', address: 'https://dashboard.moilolon.com/groceries/?p=milk#list' });
    outside.accountPanel.submit();
    await answered();
    assert.deepEqual([outside.went, outside.reloaded], [[], ['loaded']]);
    for (const drawn of [inside, outside]) {
      assert.deepEqual(drawn.saved, {});
      assert.equal(drawn.signOuts(), 1);
      assert.equal(drawn.failed(), '');
    }
  });

  it('works when the session is unknown', async () => {
    const drawn = await draw({ ...OF_A1, fails: true });
    drawn.accountPanel.submit();
    await answered();
    assert.deepEqual([drawn.reloaded, drawn.saved], [['loaded'], {}]);
  });

  it('says in place that it failed, with everything as it was, and can be tried again', async () => {
    for (const fails of [false, true]) {
      for (const logout of [refused, () => new Response('', { status: 500 })]) {
        const drawn = await draw({ ...OF_A1, fails, logout });
        drawn.accountEntry.click();
        drawn.signOut.focus();
        drawn.accountPanel.submit();
        assert.equal(drawn.signOut.attributes['aria-disabled'], 'true');
        drawn.accountPanel.submit();
        await answered();
        assert.deepEqual([drawn.failed(), drawn.signOuts(), drawn.signOut.attributes['aria-disabled']], [FAILED, 1, undefined]);
        assert.deepEqual([drawn.accountPanel.hidden, drawn.focused() === drawn.signOut, drawn.went, drawn.reloaded], [false, true, [], []]);
        assert.equal(drawn.saved.account, kept);
        drawn.accountPanel.submit();
        assert.equal(drawn.failed(), '', 'while it is tried again');
        await answered();
        assert.deepEqual([drawn.failed(), drawn.signOuts()], [FAILED, 2]);
      }
    }
  });

  it('says that it failed in Spanish in a page in Spanish', async () => {
    setLanguage('es');
    try {
      const drawn = await draw({ ...OF_A1, logout: refused });
      drawn.accountPanel.submit();
      await answered();
      assert.equal(drawn.failed(), 'No se ha podido salir. Inténtalo de nuevo.');
    } finally {
      setLanguage('en');
    }
  });

  it('says no more that it failed after a good answer, though the person is the same, but does after an error', async () => {
    const drawn = await draw({ ...OF_A1, logout: refused });
    drawn.accountEntry.click();
    drawn.accountPanel.submit();
    await answered();
    drawn.home.broken = refused;
    drawn.show('/groceries/');
    drawn.accountEntry.click();
    drawn.accountPanel.submit();
    await answered();
    assert.match(drawn.accountPanel.innerHTML, /could not be checked/);
    assert.equal(drawn.failed(), FAILED);
    Object.assign(document, { visibilityState: 'visible' });
    drawn.home.broken = undefined;
    drawn.online();
    await answered();
    assert.deepEqual([drawn.failed(), drawn.accountPanel.hidden], ['', false]);
    drawn.accountPanel.submit();
    await answered();
    assert.equal(drawn.failed(), FAILED);
    drawn.comeBack();
    await answered();
    assert.equal(drawn.failed(), '');
  });

  it('says no more that it failed once its panel is closed, and says it when that came with it closed', async () => {
    const drawn = await draw({ ...OF_A1, logout: refused });
    drawn.accountEntry.click();
    drawn.accountPanel.submit();
    drawn.accountEntry.click();
    await answered();
    drawn.accountEntry.click();
    assert.equal(drawn.failed(), FAILED);
    drawn.accountEntry.click();
    drawn.accountEntry.click();
    assert.equal(drawn.failed(), '');
  });

  it('shows nobody when home did it with an answer that cannot be read, and empties a private page', async () => {
    const logout = () => {
      setMarker(null);
      return refused();
    };
    const outside = await draw({ ...OF_A1, path: '/groceries/', logout });
    outside.accountPanel.submit();
    await answered();
    assert.match(outside.account.innerHTML, /Sign in/);
    assert.deepEqual([outside.accountPanel.hidden, outside.accountPanel.innerHTML, outside.saved, outside.reloaded], [true, '', {}, []]);
    const inside = await draw({ ...OF_A1, path: '/p/messages/', logout });
    inside.accountPanel.submit();
    await answered();
    assert.deepEqual([inside.reloaded, inside.went, inside.saved], [['emptied', 'loaded'], [], {}]);
  });

  it('leaves aside what home says meanwhile, and asks for it again only if it fails', async () => {
    for (const done of [true, false]) {
      let end = () => {};
      const out = new Promise<void>((resolve) => (end = resolve));
      const drawn = await draw({
        ...OF_A1,
        path: '/p/messages/',
        user: { ...OWNER, name: 'Eve' },
        logout: async () => {
          await out;
          return done ? redirected() : refused();
        },
        early: ({ accountPanel }) => accountPanel.submit(),
      });
      assert.match(drawn.account.innerHTML, /Ana/);
      // Home takes the marker away before its answer is read
      setMarker(done ? null : 'a1');
      drawn.focusWindow();
      assert.deepEqual([drawn.asked.length, drawn.reloaded], [1, []], 'the page does not go to the sign-in');
      end();
      await answered();
      assert.deepEqual([drawn.asked.length, drawn.went.length, drawn.reloaded], done ? [1, 1, []] : [2, 0, []]);
      assert.equal(drawn.failed(), done ? '' : FAILED);
      assert.match(drawn.account.innerHTML, done ? /Ana/ : /Eve/);
    }
  });
});

describe('what was kept in another session', () => {
  const kept = JSON.stringify(OWNER);
  const VIEWER: User = { name: 'Eve', avatar: null, role: 'viewer' };
  const session = (mark: string) => `moilolon-lang=en; moilolon-session=${mark}`;
  // On another tab: the sign-in writes the marker of the new session
  const signIn = (home: Home, user: User, mark: string) => {
    Object.assign(home, { user, mark, justIssued: false, held: undefined });
    setMarker(mark);
  };
  const gate = () => {
    let open = () => {};
    const held = new Promise<void>((done) => (open = done));
    return { held, open };
  };
  const ofOwner = (menu: { account: string; groups: string }) => /class="who"/.test(menu.account) || /messages/.test(menu.groups);

  it('is neither drawn nor kept, even if home does not answer', async () => {
    const drawn = await draw({ cookie: session('b2'), kept, keptMark: 'a1', fails: true });
    assert.equal(ofOwner(drawn.painted), false, 'before the script');
    assert.equal(ofOwner(drawn.first), false, 'before home answers');
    assert.equal(ofOwner({ account: drawn.account.innerHTML, groups: shown(drawn) }), false);
    assert.deepEqual(drawn.saved, { unchecked: 'b2' });
    assert.equal((document.documentElement.dataset as Record<string, string>).visitor, 'unknown', 'the bar keeps room for the answer');
  });

  it('gives way to who home says is in this one, kept with its mark', async () => {
    const drawn = await draw({ cookie: session('b2'), user: VIEWER, kept, keptMark: 'a1' });
    assert.match(drawn.account.innerHTML, /class="who">Eve</);
    assert.deepEqual(undated(drawn.saved), { account: JSON.stringify(VIEWER), session: 'b2', menu: NONE });
  });

  it('is not drawn either when it had no mark, or this one has none', async () => {
    for (const [cookie, keptMark] of [[session('b2'), null], [session('b2'), '1'], [SIGNED, 'a1']] as const) {
      const drawn = await draw({ cookie, kept, keptMark, fails: true });
      assert.equal(ofOwner(drawn.painted) || ofOwner(drawn.first), false, `${keptMark} in ${cookie}`);
      assert.deepEqual(drawn.saved, { unchecked: sessionMark(cookie) });
    }
  });

  it('is forgotten, mark and all, without a session', async () => {
    const drawn = await draw({ kept, keptMark: 'a1' });
    assert.equal(ofOwner(drawn.painted) || ofOwner(drawn.first), false);
    assert.deepEqual(drawn.saved, {});
    assert.equal(drawn.asked.length, 0);
  });

  it('is told from the same session, drawn at once and left as it is, as after a renewed token', async () => {
    // A renewal changes only cookies that are httpOnly: the mark is the same
    const drawn = await draw({ cookie: session('a1'), user: OWNER, kept, keptMark: 'a1' });
    assert.match(drawn.painted.account, /class="who">Ana/);
    assert.match(drawn.painted.groups, /messages/);
    assert.equal(drawn.accountEntry, drawn.painted.entry);
    assert.equal(drawn.links(), drawn.painted.links);
    assert.deepEqual(undated(drawn.saved), { account: kept, menu: { role: 'owner', label: ROLES.owner, groups: OWNERS }, session: 'a1' });
  });

  it('is drawn at once while home gives every session the same mark, with a mark kept or not', async () => {
    for (const keptMark of [null, '1']) {
      const drawn = await draw({ cookie: SIGNED, kept, keptMark, fails: true });
      assert.equal(ofOwner(drawn.painted), true);
      assert.equal(drawn.links(), drawn.painted.links);
    }
  });

  it('takes the mark that home gives in its answer to a session that had none, asking once', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER, kept });
    assert.equal(drawn.asked.length, 1);
    assert.equal(drawn.links(), drawn.painted.links);
    assert.equal(drawn.saved.session, 'a1');
  });

  it('goes with a late answer of the owner, after somebody else signed in on another tab: home is asked anew', async () => {
    const [late, next] = [gate(), gate()];
    const drawn = await draw({
      cookie: session('a1'),
      user: OWNER,
      kept,
      keptMark: 'a1',
      held: late.held,
      early: ({ home }) => {
        signIn(home, VIEWER, 'b2');
        home.held = next.held;
      },
    });
    late.open();
    await answered();
    assert.equal(sessionMark(document.cookie), 'b2', 'home leaves the new marker alone');
    assert.equal(drawn.asked.length, 2);
    assert.equal(ofOwner({ account: drawn.account.innerHTML, groups: shown(drawn) }), false, 'before the second answer');
    assert.deepEqual(drawn.saved, {});
    next.open();
    await answered();
    assert.equal(drawn.asked.length, 2);
    assert.match(drawn.account.innerHTML, /class="who">Eve</);
    assert.deepEqual(undated(drawn.saved), { account: JSON.stringify(VIEWER), session: 'b2', menu: NONE });
  });

  // Then home writes the owner's marker over the new one, and nothing here can tell
  it('stays, under its own mark, with a late answer whose token was issued just now, and goes at the next one', async () => {
    const drawn = await draw({
      cookie: session('a1'),
      user: OWNER,
      kept,
      keptMark: 'a1',
      justIssued: true,
      early: ({ home }) => signIn(home, VIEWER, 'b2'),
    });
    assert.equal(sessionMark(document.cookie), 'a1');
    assert.equal(drawn.saved.session, 'a1', 'never kept as of the new session');
    drawn.show('/groceries/');
    await answered();
    assert.equal(sessionMark(document.cookie), 'b2');
    assert.match(drawn.account.innerHTML, /class="who">Eve</);
    assert.doesNotMatch(shown(drawn), /messages/);
    assert.deepEqual(undated(drawn.saved), { account: JSON.stringify(VIEWER), session: 'b2', menu: NONE });
  });

  it('goes when another tab signs out while an answer is on its way, of home or of the menu', async () => {
    const same = { cookie: session('a1'), user: OWNER, kept, keptMark: 'a1' };
    const atHome = await draw({ ...same, early: () => setMarker(null) });
    const atMenu = await draw({
      ...same,
      keptMenu: null,
      server: () => {
        setMarker(null);
        return says('owner', OWNERS);
      },
    });
    // With the marker of before, the answer writes one: only a sign-out after that is seen
    const unmarked = await draw({ ...same, cookie: SIGNED, keptMark: null, early: ({ home }) => (home.arrived = () => setMarker(null)) });
    for (const [where, drawn] of Object.entries({ atHome, atMenu, unmarked })) {
      assert.equal(ofOwner({ account: drawn.account.innerHTML, groups: shown(drawn) }), false, where);
      assert.deepEqual(drawn.saved, {}, where);
      assert.equal(drawn.asked.length, 1, 'without a session home is not asked');
    }
  });

  it('goes from an open tab when it is shown again, before home answers', async () => {
    const drawn = await draw({ cookie: session('a1'), user: OWNER });
    const turn = (visibilityState: string) => {
      Object.assign(document, { visibilityState });
      drawn.page.dispatch('visibilitychange');
    };
    const links = drawn.links();
    turn('hidden');
    turn('visible');
    assert.equal(drawn.asked.length, 1, 'the same session is not asked about again');
    assert.equal(drawn.links(), links);
    signIn(drawn.home, VIEWER, 'b2');
    turn('hidden');
    assert.equal(drawn.asked.length, 1, 'a hidden tab does nothing');
    turn('visible');
    assert.equal(ofOwner({ account: drawn.account.innerHTML, groups: shown(drawn) }), false);
    assert.deepEqual(drawn.saved, {});
    await answered();
    assert.match(drawn.account.innerHTML, /class="who">Eve</);
    assert.equal(drawn.saved.session, 'b2');
  });

  it('is not kept as of who signs in on another tab while the menu is on its way', async () => {
    let home: Home;
    const drawn = await draw({
      cookie: session('a1'),
      user: OWNER,
      early: (parts) => (home = parts.home),
      server: () => {
        signIn(home, VIEWER, 'b2');
        return says('owner', OWNERS);
      },
    });
    // The second answer, still of the owner, is not for the role home says by then
    assert.deepEqual([drawn.asked.length, drawn.askedServer()], [2, 2]);
    assert.match(drawn.account.innerHTML, /class="who">Eve</);
    assert.doesNotMatch(shown(drawn), /messages/);
    assert.deepEqual(drawn.saved, { account: JSON.stringify(VIEWER), session: 'b2' });
  });

  it('goes from a window that was never hidden when it takes the focus, before home answers', async () => {
    const drawn = await draw({ cookie: session('a1'), user: OWNER });
    Object.assign(document, { visibilityState: 'visible' });
    drawn.focusWindow();
    assert.equal(drawn.asked.length, 1, 'the same session is not asked about again');
    signIn(drawn.home, VIEWER, 'b2');
    drawn.focusWindow();
    assert.equal(ofOwner({ account: drawn.account.innerHTML, groups: shown(drawn) }), false);
    assert.deepEqual(drawn.saved, {});
    assert.deepEqual(drawn.reloaded, []);
    await answered();
    assert.match(drawn.account.innerHTML, /class="who">Eve</);
    assert.equal(drawn.asked.length, 2);
  });

  it('goes from an open page at the next panel, or when it is brought back, before home answers', async () => {
    for (const move of ['show', 'comeBack']) {
      const drawn = await draw({ cookie: session('a1'), user: OWNER });
      assert.match(shown(drawn), /messages/);
      signIn(drawn.home, VIEWER, 'b2');
      if (move === 'show') {
        drawn.show('/groceries/');
      } else {
        drawn.comeBack();
      }
      assert.equal(ofOwner({ account: drawn.account.innerHTML, groups: shown(drawn) }), false, move);
      assert.deepEqual(drawn.saved, {});
      await answered();
      assert.match(drawn.account.innerHTML, /class="who">Eve</);
      assert.equal(drawn.saved.session, 'b2');
    }
  });

  it('leaves what another tab has already kept of the new session', async () => {
    const drawn = await draw({ cookie: session('a1'), user: OWNER });
    signIn(drawn.home, VIEWER, 'b2');
    Object.assign(drawn.saved, { account: JSON.stringify(VIEWER), session: 'b2' });
    delete drawn.saved.menu;
    drawn.show('/groceries/');
    assert.deepEqual(drawn.saved, { account: JSON.stringify(VIEWER), session: 'b2' });
  });
});

describe('a private page left open', () => {
  const PRIVATE = '/p/messages/';
  const kept = JSON.stringify(OWNER);
  const AGAIN = ['emptied', 'loaded'];
  const session = (mark: string) => `moilolon-session=${mark}`;
  const turn = (drawn: Awaited<ReturnType<typeof draw>>, visibilityState: string) => {
    Object.assign(document, { visibilityState });
    drawn.page.dispatch('visibilitychange');
  };

  it('is emptied and loaded again when its tab is shown in another session, or in none', async () => {
    for (const mark of ['b2', null]) {
      const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, kept, keptMark: 'a1' });
      setMarker(mark);
      turn(drawn, 'hidden');
      assert.deepEqual(drawn.reloaded, [], 'not while it is hidden');
      turn(drawn, 'visible');
      assert.deepEqual(drawn.reloaded, AGAIN, String(mark));
      assert.deepEqual(drawn.saved, {});
      turn(drawn, 'visible');
      await answered();
      assert.deepEqual(drawn.reloaded, AGAIN, 'once');
      assert.equal(drawn.asked.length, 1, 'home is not asked: the server decides');
    }
  });

  it('is emptied and loaded again when the session changed while it was on its way, embedded or not', async () => {
    for (const embed of [false, true]) {
      settings.embed = embed;
      try {
        for (const cookie of [session('b2'), 'moilolon-lang=en', '']) {
          const drawn = await draw({ path: PRIVATE, cookie, served: 'a1', user: OWNER, kept, keptMark: 'a1' });
          assert.deepEqual(drawn.reloaded, AGAIN, `${cookie}, embedded: ${embed}`);
          assert.equal(drawn.asked.length, 0, 'home is not asked: the server decides');
          turn(drawn, 'visible');
          drawn.focusWindow();
          assert.deepEqual(drawn.reloaded, AGAIN, 'once');
          assert.deepEqual((await draw({ path: PRIVATE, cookie, user: OWNER })).reloaded, [], 'what comes is of the session that is there');
        }
      } finally {
        settings.embed = false;
      }
    }
  });

  it('is emptied and loaded again when its window, never hidden, takes the focus in another session', async () => {
    for (const embed of [false, true]) {
      settings.embed = embed;
      try {
        const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER });
        Object.assign(document, { visibilityState: 'visible' });
        drawn.focusWindow();
        assert.deepEqual(drawn.reloaded, []);
        setMarker('b2');
        drawn.focusWindow();
        turn(drawn, 'visible');
        assert.deepEqual(drawn.reloaded, AGAIN, `once, embedded: ${embed}`);
      } finally {
        settings.embed = false;
      }
    }
  });

  // Each load is served with the marker that the one before left in the browser
  it('is loaded as many times as it takes to have the mark of home, and no more', async () => {
    const loads = async (marker: string | null, homeMark: string) => {
      const counts: number[] = [];
      let now = marker;
      for (let visit = 0; visit < 2; visit++) {
        let count = 0;
        let again = true;
        while (again && count < 5) {
          const drawn = await draw({ path: PRIVATE, cookie: now === null ? '' : session(now), user: OWNER, homeMark });
          turn(drawn, 'visible');
          drawn.focusWindow();
          await answered();
          count++;
          again = drawn.reloaded.length > 0;
          now = sessionMark(document.cookie);
        }
        counts.push(count);
      }
      return counts;
    };
    assert.deepEqual(await loads('1', '1'), [1, 1], 'the home of before');
    assert.deepEqual(await loads('1', 'a1'), [1, 1], 'home gives its mark to a browser from before');
    assert.deepEqual(await loads('a1', '1'), [2, 1], 'home goes back to the one of before');
    assert.deepEqual(await loads('f0', 'a1'), [2, 1], 'home corrects a random mark');
    assert.deepEqual(await loads(null, 'a1'), [1, 1], 'a session with no marker');
    assert.deepEqual(await loads('a1', 'a1'), [1, 1], 'the usual');
  });

  // How many times each visit of a tab, by a link, loads the page that `load` draws
  const loadsOf = async (tab: ReturnType<typeof newTab>, visits: number, load: () => ReturnType<typeof draw>) => {
    const counts: number[] = [];
    for (let visit = 0; visit < visits; visit++) {
      let count = 0;
      tab.type = 'navigate';
      do {
        const drawn = await load();
        turn(drawn, 'visible');
        drawn.focusWindow();
        await answered();
        count++;
        tab.type = 'reload';
      } while (tab.reloaded.length && count < 6);
      counts.push(count);
    }
    return counts;
  };
  const embeddedOrNot = async (check: (embed: boolean) => Promise<void>) => {
    for (const embed of [false, true]) {
      settings.embed = embed;
      try {
        await check(embed);
      } finally {
        settings.embed = false;
      }
    }
  };

  it('is loaded again only once in each visit where no cookie can be read', () => embeddedOrNot(async (embed) => {
    const tab = newTab();
    const counts = await loadsOf(tab, 2, () => draw({ path: PRIVATE, cookie: '', served: 'a1', user: OWNER, tab }));
    assert.deepEqual(counts, [2, 2], `embedded: ${embed}`);
  }));

  it('is not loaded again where reading the cookies throws, from the start or later', () => embeddedOrNot(async () => {
    const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER });
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => {
        throw new Error('denied');
      },
    });
    turn(drawn, 'visible');
    drawn.focusWindow();
    assert.deepEqual(drawn.reloaded, []);
    // From the start, the settings cannot be read either, and nothing starts
    assert.throws(() => startMenu(PRIVATE), /denied/);
    assert.deepEqual(drawn.reloaded, []);
  }));

  it('is emptied and loaded again when no cookie is left after one was read: it is a sign-out', () => embeddedOrNot(async () => {
    const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER });
    (document as { cookie: string }).cookie = '';
    turn(drawn, 'visible');
    assert.deepEqual(drawn.reloaded, AGAIN);
  }));

  it('is loaded again when the mark of its session goes back to the one of before, though it was served with it', async () => {
    const drawn = await draw({ path: PRIVATE, cookie: SIGNED, user: OWNER });
    assert.equal(sessionMark(document.cookie), 'a1');
    setMarker(UNMARKED);
    turn(drawn, 'visible');
    assert.deepEqual(drawn.reloaded, AGAIN);
  });

  it('is loaded again only once when the marker is hidden from the script, among other cookies', () => embeddedOrNot(async (embed) => {
    const tab = newTab();
    const hidden = () => draw({ path: PRIVATE, cookie: 'moilolon-lang=en', served: 'a1', user: OWNER, tab });
    assert.deepEqual(await loadsOf(tab, 2, hidden), [2, 2], `embedded: ${embed}`);
    assert.deepEqual(tab.kept, { 'loaded-again': JSON.stringify([JSON.stringify(['a1', null])]) }, 'the marks and nothing else');
    // The page that stays still sees another session
    const drawn = await hidden();
    assert.deepEqual(drawn.reloaded, []);
    setMarker('b2');
    turn(drawn, 'visible');
    assert.deepEqual(drawn.reloaded, AGAIN);
  }));

  it('is loaded again only once when it is right at first and the marker changes in every load', () => embeddedOrNot(async (embed) => {
    const tab = newTab();
    const counts = await loadsOf(tab, 1, async () => {
      const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, tab });
      setMarker('b2');
      return drawn;
    });
    assert.deepEqual(counts, [2], `embedded: ${embed}`);
    // The page that stayed is right when its mark is back, and still sees a sign-out
    tab.type = 'reload';
    const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, tab });
    for (const [mark, expected] of [['b2', []], ['a1', []], [null, AGAIN]] as const) {
      setMarker(mark);
      turn(drawn, 'visible');
      assert.deepEqual(drawn.reloaded, expected, `${mark}, embedded: ${embed}`);
    }
  }));

  it('is loaded again until the pairs repeat when the marker goes round a few values', () => embeddedOrNot(async (embed) => {
    for (const marks of [['a1', 'b2'], ['a1', 'b2', 'c3']]) {
      const tab = newTab();
      let at = 0;
      const counts = await loadsOf(tab, 1, async () => {
        const drawn = await draw({ path: PRIVATE, cookie: session(marks[at % marks.length]), user: OWNER, tab });
        setMarker(marks[++at % marks.length]);
        return drawn;
      });
      assert.deepEqual(counts, [marks.length + 1], `${marks}, embedded: ${embed}`);
    }
  }));

  it('is emptied and loaded again in every frame of a page, which share what the tab keeps', () => embeddedOrNot(async (embed) => {
    for (const type of ['navigate', 'reload']) {
      const tab = Object.assign(newTab(), { type });
      const first = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, tab });
      const second = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, tab });
      setMarker('b2');
      turn(first, 'visible');
      // What both do goes to the globals of the last one drawn
      assert.deepEqual(second.reloaded, AGAIN);
      turn(second, 'visible');
      assert.deepEqual(second.reloaded, [...AGAIN, ...AGAIN], `${type}, embedded: ${embed}`);
    }
  }));

  // A page that was already loaded again for these marks
  const stayed = (served: string | null, read: string) => Object.assign(newTab(), { type: 'reload', kept: { 'loaded-again': JSON.stringify([JSON.stringify([served, read])]) } });

  it('is loaded again at the sign-out of one that was served without a mark and stayed', () => embeddedOrNot(async (embed) => {
    const drawn = await draw({ path: PRIVATE, cookie: 'moilolon-lang=en', user: OWNER, tab: stayed(null, 'a1') });
    setMarker('a1');
    turn(drawn, 'visible');
    assert.deepEqual(drawn.reloaded, [], `it stays, embedded: ${embed}`);
    setMarker(null);
    turn(drawn, 'visible');
    assert.deepEqual(drawn.reloaded, AGAIN, `embedded: ${embed}`);
  }));

  it('asks home who is there when it stays', async () => {
    const drawn = await draw({ path: PRIVATE, cookie: session('b2'), served: 'a1', user: OWNER, tab: stayed('a1', 'b2') });
    assert.deepEqual(drawn.reloaded, []);
    assert.equal(drawn.asked.length, 1);
    assert.match(drawn.account.innerHTML, /class="who"/);
  });

  it('is loaded again only once where the tab keeps nothing', () => embeddedOrNot(async (embed) => {
    const tab = Object.assign(newTab(), { storage: false });
    const counts = await loadsOf(tab, 1, () => draw({ path: PRIVATE, cookie: 'moilolon-lang=en', served: 'a1', user: OWNER, tab }));
    assert.deepEqual(counts, [2], `embedded: ${embed}`);
  }));

  it('is loaded again at each sign-out of a tab, though the marks are the same as the last time', () => embeddedOrNot(async (embed) => {
    const tab = newTab();
    for (const time of ['first', 'second']) {
      // The gate sent the tab away after the last one, and a link brings it back
      const drawn = await draw({ path: PRIVATE, cookie: SIGNED, homeMark: '1', user: OWNER, tab });
      assert.deepEqual(drawn.reloaded, []);
      setMarker(null);
      turn(drawn, 'visible');
      assert.deepEqual(drawn.reloaded, AGAIN, `${time}, embedded: ${embed}`);
    }
    const onItsWay = await draw({ path: PRIVATE, cookie: 'moilolon-lang=en', served: '1', user: OWNER, tab });
    assert.deepEqual(onItsWay.reloaded, AGAIN, `while it was on its way, embedded: ${embed}`);
  }));

  it('is loaded again when the browser brings it back in another session', async () => {
    const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER });
    setMarker('b2');
    drawn.comeBack();
    assert.deepEqual(drawn.reloaded, AGAIN);
  });

  it('is loaded again when the session changes while an answer is on its way, or home says there is nobody', async () => {
    const changed = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, early: () => setMarker('b2') });
    assert.deepEqual(changed.reloaded, AGAIN);
    const nobody = await draw({ path: PRIVATE, cookie: session('a1'), user: null });
    assert.deepEqual(nobody.reloaded, AGAIN);
  });

  it('stays in the same session', async () => {
    const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER, kept, keptMark: 'a1' });
    turn(drawn, 'hidden');
    turn(drawn, 'visible');
    drawn.comeBack();
    await answered();
    assert.deepEqual(drawn.reloaded, []);
    assert.match(shown(drawn), /messages/);
  });

  it('is not loaded again just after it was loaded, whatever was kept, with a marker or without one', async () => {
    for (const [cookie, keptMark] of [[session('b2'), 'a1'], [session('b2'), null], ['', 'a1'], [SIGNED, 'a1']] as const) {
      const drawn = await draw({ path: PRIVATE, cookie, user: OWNER, kept, keptMark });
      turn(drawn, 'visible');
      await answered();
      assert.deepEqual(drawn.reloaded, [], `${keptMark} in ${cookie}`);
    }
  });

  it('is not loaded again when home gives its mark to the browser that held the one of before', async () => {
    const drawn = await draw({ path: PRIVATE, cookie: SIGNED, user: OWNER, kept });
    assert.equal(sessionMark(document.cookie), 'a1');
    turn(drawn, 'visible');
    await answered();
    assert.deepEqual(drawn.reloaded, []);
  });

  it('is loaded once when it was another tab that got that mark: no script can tell whose it is', async () => {
    const before = await draw({ path: PRIVATE, cookie: SIGNED, user: OWNER, kept, fails: true });
    setMarker('a1');
    turn(before, 'visible');
    assert.deepEqual(before.reloaded, AGAIN);
    const after = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER });
    turn(after, 'visible');
    assert.deepEqual(after.reloaded, []);
  });

  it('is loaded again when it is embedded too, where there is no menu', async () => {
    settings.embed = true;
    try {
      const drawn = await draw({ path: PRIVATE, cookie: session('a1'), user: OWNER });
      turn(drawn, 'visible');
      assert.deepEqual(drawn.reloaded, []);
      setMarker('b2');
      turn(drawn, 'visible');
      assert.deepEqual(drawn.reloaded, AGAIN);
    } finally {
      settings.embed = false;
    }
  });

  it('is the only one: a public page is never loaded again, embedded or not', async () => {
    for (const embed of [false, true]) {
      settings.embed = embed;
      try {
        for (const mark of ['b2', null]) {
          const drawn = await draw({ path: '/groceries/', cookie: session('a1'), user: OWNER });
          setMarker(mark);
          turn(drawn, 'visible');
          if (!embed) {
            drawn.focusWindow();
            drawn.comeBack();
          }
          await answered();
          assert.deepEqual(drawn.reloaded, []);
        }
      } finally {
        settings.embed = false;
      }
    }
  });
});

describe('the menu in the page, before its script starts', () => {
  const kept = JSON.stringify(OWNER);

  it('is written with the entry of each page marked, whatever the shape of its address', () => {
    const marked = (path: string) => [...menuMarkup(path).matchAll(/class="item current" href="([^"]*)"/g)].map((m) => m[1]);
    for (const path of ['/groceries/', '/groceries', '/groceries/index.html']) {
      assert.deepEqual(marked(path), ['/groceries/'], path);
    }
    assert.deepEqual(marked('/'), ['/']);
    assert.deepEqual(marked('/index.html'), ['/']);
    assert.deepEqual(marked('/_not-found'), []);
  });

  it('says nothing of a private entry, except what its own page writes after its gate', async () => {
    for (const path of ['/', '/groceries/', '/_not-found', '/p/messages/']) {
      assert.doesNotMatch(menuMarkup(path), /messages|mensajes|portfolio/i, path);
    }
    for (const options of [{}, { kept }]) {
      const drawn = await draw({ path: '/p/messages/', cookie: SIGNED, user: OWNER, ...options });
      assert.match(drawn.painted.groups, /class="item current" href="\/p\/messages\/" aria-current="page"/);
      assert.equal(drawn.links(), drawn.painted.links, 'the script leaves it as it is');
    }
  });

  it('has who is signed in and the owner\'s entries, and the script leaves both as they are', async () => {
    const drawn = await draw({ path: '/groceries/', cookie: SIGNED, user: OWNER, kept });
    assert.match(drawn.painted.account, /<span class="who">Ana &lt;b&gt;<\/span>/);
    assert.match(drawn.painted.groups, /href="\/p\/messages\/"/);
    assert.match(drawn.painted.groups, /class="item current" href="\/groceries\/"/);
    assert.equal(drawn.accountEntry, drawn.painted.entry);
    assert.equal(drawn.links(), drawn.painted.links);
    drawn.accountEntry.click();
    assert.equal(drawn.accountPanel.hidden, false);
  });

  it('has no private entry for another role, nor without the cookie', async () => {
    const viewer = await draw({ cookie: SIGNED, fails: true, kept: JSON.stringify({ ...OWNER, role: 'viewer' }), keptMenu: keep('viewer', null) });
    assert.match(viewer.painted.account, /class="who"/);
    assert.doesNotMatch(viewer.painted.groups, /messages/);
    assert.equal((document.documentElement.dataset as Record<string, string>).visitor, undefined, 'the bar waits for nothing: the role has no menu');
    // Until it is known, it waits; and what is of another role is not drawn
    for (const keptMenu of [null, ownerKept()]) {
      const unknown = await draw({ cookie: SIGNED, fails: true, kept: JSON.stringify({ ...OWNER, role: 'viewer' }), keptMenu });
      assert.doesNotMatch(unknown.painted.groups + unknown.first.groups, /messages/);
      assert.equal((document.documentElement.dataset as Record<string, string>).visitor, 'unknown');
    }
    const nobody = await draw({ kept });
    assert.doesNotMatch(nobody.painted.account, /class="who"/);
    assert.doesNotMatch(nobody.painted.groups, /messages/);
    assert.deepEqual(nobody.saved, {});
  });

  it('keeps the owner\'s menu for the next page once home has answered, and only the owner\'s', async () => {
    assert.deepEqual(keptMenuOf((await draw({ cookie: SIGNED, user: OWNER })).saved), { role: 'owner', label: ROLES.owner, groups: OWNERS });
    assert.deepEqual(keptMenuOf((await draw({ cookie: SIGNED, user: { ...OWNER, role: 'viewer' }, kept })).saved), NONE);
    assert.equal('menu' in (await draw({ cookie: SIGNED, user: { ...OWNER, role: null }, kept })).saved, false);
    assert.equal('menu' in (await draw({ cookie: SIGNED, user: null, kept })).saved, false);
  });

  it('is corrected by the server within a day when the menu kept is of another version of the site', async () => {
    const old = [{ title: { en: 'Old', es: 'Viejo' }, entries: [{ path: '/old/', icon: '<path d="M0 0"/>', title: { en: 'Old', es: 'Viejo' } }] }];
    const drawn = await draw({ cookie: SIGNED, user: OWNER, kept, keptMenu: keep('owner', old, ROLES.owner, Date.now() - DAY - 1) });
    assert.match(drawn.painted.groups, /href="\/old\/"/);
    assert.doesNotMatch(shown(drawn), /\/old\//);
    assert.match(shown(drawn), /href="\/p\/messages\/"/);
    assert.deepEqual(keptMenuOf(drawn.saved).groups, OWNERS);
  });

  it('paints no menu kept that does not have its shape', async () => {
    const entry = { path: '/x/', icon: '<path d="M0 0"/>', title: { en: 'X', es: 'X' } };
    const group = (change: object) => [{ title: { en: 'G', es: 'G' }, entries: [{ ...entry, ...change }] }];
    for (const tampered of ['not json', 'null', '[]', '{}', '[null]', '[{"title":{"en":"G","es":"G"}}]', ...[{ path: 'javascript:alert(1)' }, { path: '//evil.example/' }, { path: 'https://evil.example/' }, { icon: '<img src=x onerror=alert(1)>' }, { icon: '<path d="M0 0" onclick="x"/>' }, { title: { en: 1, es: 'X' } }].map((c) => keep('owner', group(c) as Group[])), keep('owner', []), keep('owner', OWNERS, 'Owner' as unknown as Words), JSON.stringify({ role: 'owner', groups: OWNERS })]) {
      const drawn = await draw({ cookie: SIGNED, user: OWNER, kept, keptMenu: tampered });
      assert.match(drawn.painted.groups, /href="\/groceries\/"/, tampered);
      assert.doesNotMatch(drawn.painted.groups, /evil|javascript|onerror|onclick|undefined|messages/, tampered);
      assert.match(shown(drawn), /href="\/p\/messages\/"/, tampered);
    }
    const written = await draw({ cookie: SIGNED, fails: true, kept, keptMenu: keep('owner', group({ title: { en: '<b>', es: '"' } }) as Group[]) });
    assert.match(written.painted.groups, /&lt;b&gt;.*&quot;/);
  });
});

describe('the private entries', () => {
  const kept = JSON.stringify(OWNER);

  it('are asked of the server of the site once, and only when home says that the visitor has a role', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    assert.equal(drawn.askedServer(), 1);
    drawn.show('/groceries/');
    await answered();
    assert.equal(drawn.askedServer(), 1);
    for (const options of [{}, { kept }, { cookie: SIGNED }, { cookie: SIGNED, user: { ...OWNER, role: null } }, { cookie: SIGNED, user: { ...OWNER, role: '' } }, { cookie: SIGNED, kept, fails: true }, { cookie: SIGNED, kept, keptMenu: null, fails: true }, { cookie: SIGNED, kept, user: OWNER }]) {
      assert.equal((await draw(options)).askedServer(), 0, JSON.stringify(options));
    }
  });

  it('are not there, nor kept, when the server says that the role has none', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER, kept, keptMenu: ownerKept(1), server: () => says('owner', null) });
    assert.doesNotMatch(shown(drawn), /messages/);
    assert.equal(keptMenuOf(drawn.saved).groups, null);
  });

  it('stay as they were when the server cannot say', async () => {
    const broken = () => {
      throw new TypeError('fetch failed');
    };
    for (const server of [broken, () => new Response('', { status: 500 }), () => new Response('{"menu":null}', { status: 401 }), () => new Response('not json'), () => new Response('Forbidden', { status: 403 }), () => says('owner', [{ title: 1 }] as unknown as Group[]), () => says('owner', OWNERS, 'Owner' as unknown as Words)]) {
      const known = await draw({ cookie: SIGNED, user: OWNER, kept, keptMenu: ownerKept(1), server });
      assert.equal(known.askedServer(), 1);
      assert.equal(known.links(), known.painted.links);
      assert.equal(known.saved.menu, ownerKept(1));
      const unknown = await draw({ cookie: SIGNED, user: OWNER, server });
      assert.match(unknown.account.innerHTML, /class="who"/);
      assert.doesNotMatch(shown(unknown), /messages/);
      assert.equal('menu' in unknown.saved, false);
    }
  });

  it('are not kept when their answer comes after signing out', async () => {
    let signOut = () => {};
    const drawn = await draw({
      cookie: SIGNED,
      user: OWNER,
      early: ({ accountPanel }) => (signOut = () => accountPanel.submit()),
      server: () => {
        signOut();
        return says('owner', OWNERS);
      },
    });
    assert.deepEqual(drawn.saved, {});
  });

  // The other tab takes the cookie away and forgets what both had kept
  it('are not kept, nor who it was, when another tab signs out while an answer is on its way', async () => {
    const elsewhere = () => {
      document.cookie = '';
      localStorage.removeItem('account');
      localStorage.removeItem('menu');
      localStorage.removeItem('session');
    };
    const atMenu = await draw({
      cookie: 'moilolon-session=a1',
      user: OWNER,
      server: () => {
        elsewhere();
        return says('owner', OWNERS);
      },
    });
    assert.equal(atMenu.askedServer(), 1);
    assert.deepEqual(atMenu.saved, {});
    const atHome = await draw({ cookie: 'moilolon-session=a1', user: OWNER, kept, keptMark: 'a1', early: elsewhere });
    assert.equal(atHome.asked.length, 1);
    assert.deepEqual(atHome.saved, {});
  });
});

describe('going to another page', () => {
  it('moves the mark, keeps the links and asks home again', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    const links = drawn.links();
    drawn.show('/groceries/');
    assert.deepEqual(current(drawn), ['/groceries/']);
    assert.deepEqual(links.filter((a) => a.getAttribute('aria-current') !== null).map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')]), [['/groceries/', 'page']]);
    assert.ok(links.length > 2, 'the private ones are among them');
    assert.equal(drawn.links(), links);
    await answered();
    assert.equal(drawn.asked.length, 2);
    drawn.show('/groceries/index.html');
    assert.equal(drawn.asked.length, 2, 'the same page is not another one');
  });

  // The answers may come in another order than the pages were shown
  it('takes only what home answers the last page, whenever the one before it is answered', async () => {
    for (const order of ['before', 'after']) {
      let open = () => {};
      const held = new Promise<void>((done) => (open = done));
      const drawn = await draw({ cookie: 'moilolon-session=a1', user: OWNER, held });
      const [viewer, drawnFirst] = [{ name: 'Eve', avatar: null, role: 'viewer' }, drawn.account.innerHTML];
      let openLast = () => {};
      Object.assign(drawn.home, { user: viewer, held: new Promise<void>((done) => (openLast = done)) });
      drawn.show('/groceries/');
      if (order === 'before') {
        open();
        await answered();
        assert.equal(drawn.account.innerHTML, drawnFirst, 'home has not answered the last page');
        assert.deepEqual(drawn.saved, {});
      }
      openLast();
      await answered();
      open();
      await answered();
      assert.equal(drawn.asked.length, 2, order);
      assert.match(drawn.account.innerHTML, /class="who">Eve</, order);
      assert.doesNotMatch(shown(drawn), /messages/, order);
      assert.deepEqual(undated(drawn.saved), { account: JSON.stringify(viewer), session: 'a1', menu: NONE }, order);
    }
  });

  it('takes out what home no longer gives', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    drawn.home.user = null;
    drawn.show('/groceries/');
    await answered();
    assert.doesNotMatch(shown(drawn), /messages/);
    assert.match(drawn.account.innerHTML, /href="https:\/\/moilolon\.com\/login/);
    assert.deepEqual(drawn.saved, {});
  });

  it('is of nobody when the browser brings the page back after signing out', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    drawn.accountPanel.submit();
    (globalThis.document as { cookie: string }).cookie = '';
    drawn.comeBack();
    await answered();
    assert.doesNotMatch(shown(drawn), /messages/);
    assert.match(drawn.account.innerHTML, /href="https:\/\/moilolon\.com\/login/);
    assert.deepEqual(drawn.saved, {});
  });

  it('takes out the private entry on leaving its page when home has not said who is the owner', async () => {
    const drawn = await draw({ path: '/p/messages/', cookie: SIGNED, fails: true });
    assert.match(shown(drawn), /messages/);
    drawn.show('/');
    assert.doesNotMatch(shown(drawn), /messages/);
    assert.deepEqual(current(drawn), ['/']);
  });

  it('closes an open panel, and signing out follows the page', async () => {
    const drawn = await draw({ path: '/p/messages/', cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    drawn.show('/groceries/');
    assert.equal(drawn.accountPanel.hidden, true);
    assert.equal(drawn.accountEntry.attributes['aria-expanded'], 'false');
    (globalThis.location as { href: string }).href = 'https://dashboard.moilolon.com/groceries/';
    drawn.accountEntry.click();
    assert.equal((drawn.accountNext as Element & { value?: string }).value, 'https://dashboard.moilolon.com/groceries/');
    drawn.show('/groceries/index.html');
    assert.equal(drawn.accountPanel.hidden, false);
  });

  it('closes the panel of the account as it was last drawn', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    const before = drawn.accountEntry;
    drawn.accountEntry.click();
    drawn.home.user = { ...OWNER, name: 'Eva' };
    drawn.comeBack();
    await answered();
    assert.notEqual(drawn.accountEntry, before);
    assert.deepEqual([drawn.accountPanel.hidden, drawn.accountEntry.attributes['aria-expanded']], [false, 'true']);
    drawn.show('/groceries/');
    assert.deepEqual([drawn.accountPanel.hidden, drawn.accountEntry.attributes['aria-expanded']], [true, 'false']);
  });

  it('never says of the sign-in link that it opens something', async () => {
    const nobody = await draw();
    const signedOut = await draw({ cookie: SIGNED, user: OWNER });
    signedOut.accountEntry.click();
    signedOut.home.user = null;
    signedOut.comeBack();
    await answered();
    for (const drawn of [nobody, signedOut]) {
      for (const path of ['/groceries/', '/']) {
        drawn.show(path);
        assert.match(drawn.account.innerHTML, /^<a class="item" id="account-entry"/);
        assert.equal(drawn.accountEntry.getAttribute('aria-expanded'), null);
        assert.equal(drawn.accountPanel.hidden, true);
      }
    }
  });
});

describe('the settings of the menu', () => {
  let page: Element;
  let panel: Element;
  let button: Element;
  let elsewhere: Element;
  let saved: Record<string, string>;
  // What reaches the page, as the menu of the switcher of nav.js needs to close itself
  let inPage: Element[];

  beforeEach(async () => {
    inPage = [];
    ({ page, settingsPanel: panel, settingsButton: button, saved } = await draw());
    elsewhere = new Element(page);
    page.addEventListener('click', (event) => inPage.push(event.target));
  });

  it('open and close with their button', () => {
    button.click();
    assert.equal(panel.hidden, false);
    assert.equal(button.attributes['aria-expanded'], 'true');
    button.click();
    assert.equal(panel.hidden, true);
    assert.equal(button.attributes['aria-expanded'], 'false');
  });

  it('stay open on a click inside and close on one outside', () => {
    button.click();
    panel.click();
    assert.equal(panel.hidden, false);
    elsewhere.click();
    assert.equal(panel.hidden, true);
  });

  it('stay open when choosing an option redraws them under the click', () => {
    button.click();
    const option = new Element(panel);
    option.dataset = { key: 'mode', value: 'dark' };
    option.click();
    assert.equal(option.parent, undefined, 'the panel was drawn again');
    assert.equal(JSON.parse(saved.settings).mode, 'dark');
    assert.match(panel.innerHTML, /data-value="dark" class="current"/);
    assert.equal(panel.hidden, false);
  });

  it('let their clicks reach the page, so the site switcher closes', () => {
    button.click();
    panel.click();
    assert.deepEqual(inPage, [button, panel]);
  });

  // What the panel shows: each label with its options, and a star on the chosen one
  const drawnIn = (html: string) => html.split('<div class="label">').slice(1).map((group) => [
    group.slice(0, group.indexOf('<')),
    ...[...group.matchAll(/<button data-key="(\w+)" data-value="(\w+)" class="(current)?">(?:<span class="swatch">.*?<\/span>)?([^<]*)<\/button>/g)].map(([, key, value, chosen, text]) => `${key}=${value} ${text}${chosen ? ' *' : ''}`),
  ]);

  it('are drawn each time they open, with every option and the chosen ones marked', async () => {
    const drawn = await draw();
    assert.equal(drawn.settingsPanel.innerHTML, '', 'not before');
    drawn.settingsButton.click();
    assert.deepEqual(drawnIn(drawn.settingsPanel.innerHTML), [
      ['Language', 'lang=en English *', 'lang=es Español'],
      ['Theme', 'theme=cool Cool *', 'theme=warm Warm'],
      ['Mode', 'mode=auto Auto *', 'mode=light Light', 'mode=dark Dark'],
      ['Menu', 'menu=top Top', 'menu=side Side *'],
      ['Width', 'width=narrow Narrow', 'width=full Full *'],
    ]);
    assert.match(drawn.settingsPanel.innerHTML, /<div class="button-group"><button data-key="theme" data-value="cool" class="current"><span class="swatch"><i style="background:#f5f6f8"><\/i>(<i style="background:#\w{6}"><\/i>){4}<\/span>Cool<\/button>/);
    drawn.settingsButton.click();
    // Another tab may have changed them since
    drawn.saved.settings = '{"theme":"warm","menu":"top"}';
    drawn.settingsButton.click();
    assert.deepEqual(drawnIn(drawn.settingsPanel.innerHTML).flat().filter((text) => text.endsWith('*')), ['lang=en English *', 'theme=warm Warm *', 'mode=auto Auto *', 'menu=top Top *', 'width=full Full *']);
  });

  it('are in Spanish in a page in Spanish', async () => {
    setLanguage('es');
    try {
      const drawn = await draw();
      drawn.settingsButton.click();
      assert.deepEqual(drawnIn(drawn.settingsPanel.innerHTML).map(([label]) => label), ['Idioma', 'Tema', 'Modo', 'Menú', 'Ancho']);
      assert.match(drawn.settingsPanel.innerHTML, /class="current">Español</);
    } finally {
      setLanguage('en');
    }
  });

  it('are kept as they are chosen: the language loads the page again, and the others do not', async () => {
    const drawn = await draw();
    drawn.settingsButton.click();
    const choose = (key: string, value: string) => {
      const option = new Element(drawn.settingsPanel);
      option.dataset = { key, value };
      option.click();
    };
    drawn.settingsPanel.click();
    assert.equal(drawn.saved.settings, undefined, 'a click beside the options keeps nothing');
    choose('theme', 'warm');
    choose('width', 'narrow');
    assert.deepEqual([JSON.parse(drawn.saved.settings), drawn.reloaded], [{ theme: 'warm', width: 'narrow' }, []]);
    choose('lang', 'es');
    assert.deepEqual([JSON.parse(drawn.saved.settings), drawn.reloaded], [{ theme: 'warm', width: 'narrow', lang: 'es' }, ['loaded']]);
  });

  it('close when another page is shown, and stay open when it is the same one', async () => {
    const drawn = await draw();
    drawn.settingsButton.click();
    drawn.show('/');
    assert.equal(drawn.settingsPanel.hidden, false);
    drawn.show('/groceries/');
    assert.deepEqual([drawn.settingsPanel.hidden, drawn.settingsButton.attributes['aria-expanded']], [true, 'false']);
  });

  it('do not open in an embedded page, which has no menu', async () => {
    settings.embed = true;
    try {
      const drawn = await draw();
      drawn.settingsButton.click();
      assert.deepEqual([drawn.settingsPanel.hidden, drawn.settingsPanel.innerHTML, drawn.page.listeners.map((l) => l.type)], [true, '', []]);
    } finally {
      settings.embed = false;
    }
  });
});
