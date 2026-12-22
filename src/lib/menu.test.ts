import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { page as settings } from './format.ts';
import { logoutNext, renderMenu, visibleMenu } from './menu.ts';
import type { User } from './session.ts';

// Just enough of a page for renderMenu: a click goes from its target up to the document, as far
// as nobody stops it.
type Click = { target: Element; composedPath: () => Element[]; stopPropagation: () => void };

class Element {
  hidden = false;
  children: Element[] = [];
  dataset: Record<string, string> = {};
  private html = '';
  className = '';
  attributes: Record<string, string> = {};
  listeners: ((event: Click) => void)[] = [];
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

  addEventListener(_type: string, listener: (event: Click) => void) {
    this.listeners.push(listener);
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  // Only for the selector of the menu: an option of the settings
  closest(selector: string) {
    return selector === 'button[data-key]' && this.dataset.key ? this : null;
  }

  appendChild() {}

  querySelector() {
    return null;
  }

  insertAdjacentHTML(_where: string, html: string) {
    this.html += html;
  }

  click() {
    const path: Element[] = [this];
    while (path.at(-1)!.parent) {
      path.push(path.at(-1)!.parent!);
    }
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const event = { target: this as Element, composedPath: () => path, stopPropagation: stop };
    for (const element of path) {
      element.listeners.forEach((listener) => listener(event));
      if (stopped) {
        break;
      }
    }
  }
}

// A page with the elements the menu's markup makes, drawn as on the given entry. Home answers
// `user`; `asked` holds the requests made to it.
async function draw({ current = 'summary', root = '', address = 'https://dashboard.moilolon.com/', cookie = '', user = null as User | null } = {}) {
  const page = new Element();
  const menu = new Element(page);
  const inMenu = () => new Element(menu);
  const [entries, settingsPanel, settingsButton, account, accountEntry, accountPanel, accountNext] = [inMenu(), inMenu(), inMenu(), inMenu(), inMenu(), inMenu(), inMenu()];
  settingsPanel.hidden = true;
  accountPanel.hidden = true;
  const ids: Record<string, Element> = { 'menu': menu, 'entries': entries, 'settings': settingsPanel, 'settings-button': settingsButton, 'account': account, 'account-entry': accountEntry, 'account-panel': accountPanel, 'account-next': accountNext };
  const saved: Record<string, string> = {};
  const asked: string[] = [];
  const globals = {
    localStorage: { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => (saved[key] = value) },
    sessionStorage: { getItem: () => null },
    window: { dispatchEvent: () => true },
    document: Object.assign(page, {
      documentElement: { dataset: {}, lang: '' },
      cookie,
      head: new Element(),
      getElementById: (id: string) => ids[id],
      createElement: () => new Element(),
      querySelector: () => new Element(),
    }),
    location: { search: '', hostname: 'localhost', href: address },
    fetch: async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ user }));
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  renderMenu(root, current);
  // They are what the menu's markup makes, so they hang from it once it is written
  for (const element of [entries, settingsPanel, settingsButton, account, accountEntry, accountPanel, accountNext]) {
    element.parent = menu;
  }
  await new Promise((done) => setTimeout(done, 10));
  return { page, menu, entries, settingsPanel, settingsButton, account, accountEntry, accountPanel, accountNext, saved, asked };
}

const OWNER: User = { name: 'Ana <b>', avatar: 'https://example.com/a.png', role: 'owner' };
const SIGNED = 'moilolon-session=1';
// What the groups of the menu hold: written at first with the rest of the menu, and again for the owner
const shown = (drawn: { menu: Element; entries: Element }) => drawn.entries.innerHTML || drawn.menu.innerHTML;

describe('the groups of the menu', () => {
  const names = (owner: boolean, menu?: Parameters<typeof visibleMenu>[1]) => visibleMenu(owner, menu).map((g) => [g.group, g.entries.map((e) => e.id)]);

  it('leave out the private entries, and a group with nothing else, without the owner', () => {
    assert.deepEqual(names(false), [['menu.general', ['summary']], ['menu.shopping', ['groceries']]]);
  });

  it('put the messages in Portfolio, after the others, for the owner', () => {
    assert.deepEqual(names(true), [['menu.general', ['summary']], ['menu.shopping', ['groceries']], ['menu.portfolio', ['messages']]]);
  });

  it('may mix public and private entries', () => {
    const entry = (id: string, isPrivate = false) => ({ id, title: id, path: '', icon: 'home', private: isPrivate });
    const mixed = [{ group: 'mixed', entries: [entry('open'), entry('closed', true)] }];
    assert.deepEqual(names(false, mixed), [['mixed', ['open']]]);
    assert.deepEqual(names(true, mixed), [['mixed', ['open', 'closed']]]);
  });
});

describe('the account entry', () => {
  it('is the sign-in back to this page without a session, and home is not asked', async () => {
    const drawn = await draw({ address: 'https://dashboard.moilolon.com/groceries/' });
    assert.equal(drawn.asked.length, 0);
    assert.match(drawn.account.innerHTML, /<a class="item" id="account-entry" href="https:\/\/moilolon\.com\/login\?next=https%3A%2F%2Fdashboard\.moilolon\.com%2Fgroceries%2F">.*Sign in<\/a>/);
    assert.doesNotMatch(shown(drawn), /menu\/?messages|Portfolio|Messages/);
  });

  it('is who is signed in, and the owner gets the private entries, with one request', async () => {
    const drawn = await draw({ cookie: SIGNED, user: OWNER });
    assert.deepEqual(drawn.asked, ['https://moilolon.com/api/session']);
    assert.match(drawn.account.innerHTML, /<img src="https:\/\/example\.com\/a\.png" alt=""><span class="who">Ana &lt;b&gt;<\/span>/);
    assert.match(drawn.accountPanel.innerHTML, /action="https:\/\/moilolon\.com\/logout".*>Sign out<\/button>/);
    assert.match(shown(drawn), /Portfolio<\/div><a class="item" href="messages\/">/);
  });

  it('shows the user icon for an avatar that is not https', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, avatar: 'javascript:alert(1)' } });
    assert.doesNotMatch(drawn.account.innerHTML, /<img/);
    assert.match(drawn.account.innerHTML, /<svg/);
  });

  it('gives no private entry to another role', async () => {
    const drawn = await draw({ cookie: SIGNED, user: { ...OWNER, role: 'viewer' } });
    assert.match(drawn.account.innerHTML, /class="who"/);
    assert.doesNotMatch(shown(drawn), /Portfolio/);
  });

  it('asks once on the private page too, which shows its entry from the start', async () => {
    const drawn = await draw({ current: 'messages', root: '../', cookie: SIGNED, user: OWNER });
    assert.equal(drawn.asked.length, 1);
    assert.match(drawn.menu.innerHTML, /Portfolio<\/div><a class="item current" href="\.\.\/messages\/">/);
  });

  it('is not there when embedded, and home is not asked', async () => {
    settings.embed = true;
    try {
      const drawn = await draw({ cookie: SIGNED, user: OWNER });
      assert.equal(drawn.asked.length, 0);
      assert.equal(drawn.menu.innerHTML, '');
      assert.equal(drawn.account.innerHTML, '');
    } finally {
      settings.embed = false;
    }
  });

  it('signs out to the same page on a public one', async () => {
    const address = 'https://dashboard.moilolon.com/groceries/?p=milk';
    const drawn = await draw({ current: 'groceries', root: '../', address, cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    assert.equal((drawn.accountNext as Element & { value?: string }).value, address);
  });

  it('signs out to the summary on a private page', async () => {
    const drawn = await draw({ current: 'messages', root: '../', address: 'https://dashboard.moilolon.com/messages/', cookie: SIGNED, user: OWNER });
    drawn.accountEntry.click();
    assert.equal((drawn.accountNext as Element & { value?: string }).value, 'https://dashboard.moilolon.com/');
    assert.equal(logoutNext('summary', '', 'https://dashboard.moilolon.com/?lang=es'), 'https://dashboard.moilolon.com/?lang=es');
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
});

describe('the settings of the menu', () => {
  let page: Element;
  let panel: Element;
  let button: Element;
  let elsewhere: Element;
  let saved: Record<string, string>;
  // What reaches the page, as the menu of the switcher of nav.js needs to close itself
  const inPage: Element[] = [];

  before(async () => {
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
    button.click();
  });

  it('let their clicks reach the page, so the site switcher closes', () => {
    inPage.length = 0;
    button.click();
    panel.click();
    assert.deepEqual(inPage, [button, panel]);
  });
});
