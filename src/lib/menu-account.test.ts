import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { setLanguage } from './format.ts';
import { popup, renderAccount } from './menu-account.ts';
import { icon } from './menu-markup.ts';
import type { User } from './session.ts';

// Only what these two functions touch, without the rest of the menu (menu.test.ts starts it whole)
class Part extends EventTarget {
  hidden = false;
  innerHTML = '';
  outerHTML = '';
  href = '';
  value = '';
  attributes: Record<string, string> = {};
  /** What is inside, by its selector. */
  inside: Record<string, Part> = {};

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  querySelector(selector: string) {
    return this.inside[selector] ?? null;
  }

  contains(other: Part) {
    return other === this || Object.values(this.inside).includes(other);
  }

  focus() {
    page.activeElement = this;
  }
}

let page: Part & { activeElement?: Part; getElementById?: (id: string) => Part };
let ids: Record<string, Part>;
const as = (part: Part) => part as unknown as HTMLElement;

/** Something that happens in a part and goes up to the page. */
function happen(type: string, part: Part, more: { key?: string } = {}) {
  const path = part === page ? [page] : [part, page];
  path.forEach((target) => target.dispatchEvent(Object.assign(new Event(type), { composedPath: () => path }, more)));
}

beforeEach(() => {
  page = new Part();
  ids = Object.fromEntries(['account', 'account-entry', 'account-panel', 'account-next'].map((id) => [id, new Part()]));
  ids['account-panel'].hidden = true;
  ids['account-panel'].inside = { button: new Part(), img: new Part() };
  ids['account-entry'].inside = { img: new Part() };
  page.getElementById = (id) => ids[id];
  for (const [name, value] of Object.entries({ document: page, location: { href: 'https://dashboard.example.com/?a=1' } })) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
});

describe('a button and its panel', () => {
  let button: Part;
  let panel: Part;
  let openings: number;
  const state = () => [!panel.hidden, button.attributes['aria-expanded'], openings];
  const start = (signal?: AbortSignal) => popup(as(button), as(panel), () => openings++, signal);

  beforeEach(() => {
    [button, panel, openings] = [new Part(), new Part(), 0];
    panel.hidden = true;
  });

  it('open and close with the button, and say each time that it opens', () => {
    start();
    for (const expected of [[true, 'true', 1], [false, 'false', 1], [true, 'true', 2]]) {
      happen('click', button);
      assert.deepEqual(state(), expected);
    }
  });

  it('close with a click outside and not with one inside', () => {
    start();
    happen('click', button);
    happen('click', panel);
    assert.deepEqual(state(), [true, 'true', 1]);
    happen('click', new Part());
    assert.deepEqual(state(), [false, 'false', 1]);
  });

  it('close with Escape, which goes back to the button only if they were open', () => {
    start();
    happen('keydown', page, { key: 'Escape' });
    assert.equal(page.activeElement, undefined);
    happen('click', button);
    happen('keydown', page, { key: 'Tab' });
    assert.equal(panel.hidden, false);
    happen('keydown', page, { key: 'Escape' });
    assert.deepEqual(state(), [false, 'false', 1]);
    assert.equal(page.activeElement, button);
  });

  it('are opened and closed by whoever started them', () => {
    const open = start();
    open(true);
    assert.deepEqual(state(), [true, 'true', 1]);
    open(false);
    assert.deepEqual(state(), [false, 'false', 1]);
  });

  it('hear nothing more once their signal ends', () => {
    const drawn = new AbortController();
    const open = start(drawn.signal);
    open(true);
    drawn.abort();
    happen('click', button);
    happen('click', new Part());
    happen('keydown', page, { key: 'Escape' });
    assert.deepEqual(state(), [true, 'true', 1]);
  });
});

describe('the account entry by itself', () => {
  const USER: User = { name: 'Ana <b>', avatar: 'https://example.com/a.png', role: 'any' };
  const LABEL = { en: 'Reader <i>', es: 'Lectora' };
  const NEXT = 'https://dashboard.example.com/after';
  const draw = ({ user = USER as User | null, label = null as typeof LABEL | null, next = (): string => NEXT, painted = false, drawn = new AbortController() } = {}) =>
    renderAccount(user, label, next, drawn.signal, painted);

  it('is a link to the sign-in for nobody, with nothing in its panel', () => {
    ids['account-panel'].innerHTML = 'somebody';
    ids['account-panel'].hidden = false;
    draw({ user: null });
    assert.match(ids.account.innerHTML, /^<a class="item" id="account-entry" href="https:\/\/moilolon\.com\/login\?next=https%3A%2F%2Fdashboard\.example\.com%2F%3Fa%3D1">/);
    assert.deepEqual([ids['account-panel'].innerHTML, ids['account-panel'].hidden], ['', true]);
  });

  it('takes the sign-in back to the address of the moment it is used', () => {
    draw({ user: null });
    for (const type of ['pointerdown', 'focus', 'click']) {
      location.href = `https://dashboard.example.com/${type}`;
      happen(type, ids['account-entry']);
      assert.equal(ids['account-entry'].href, `https://moilolon.com/login?next=https%3A%2F%2Fdashboard.example.com%2F${type}`);
    }
  });

  it('is who is signed in, whose role has a line only with a name for it, in the language of the page', () => {
    const role = () => ids['account-panel'].innerHTML.match(/<div class="role">(.*?)<\/div>/)?.[1];
    draw();
    assert.match(ids.account.innerHTML, /<span class="who">Ana &lt;b&gt;<\/span>/);
    assert.match(ids['account-panel'].innerHTML, /<div class="name" title="Ana &lt;b&gt;">Ana &lt;b&gt;<\/div><\/div><\/div><form method="post" action="https:\/\/moilolon\.com\/logout">/);
    assert.equal(role(), undefined);
    draw({ label: LABEL });
    assert.equal(role(), 'Reader &lt;i&gt;');
    setLanguage('es');
    try {
      draw({ label: LABEL });
      assert.equal(role(), 'Lectora');
    } finally {
      setLanguage('en');
    }
  });

  it('leaves as it is an entry that is painted, and draws its panel all the same', () => {
    for (const user of [null, USER]) {
      ids.account.innerHTML = 'painted';
      draw({ user, painted: true });
      assert.equal(ids.account.innerHTML, 'painted');
      assert.equal(ids['account-panel'].innerHTML !== '', user !== null);
    }
  });

  it('asks where signing out goes each time its panel opens', () => {
    let next = NEXT;
    draw({ next: () => next });
    assert.equal(ids['account-next'].value, '');
    happen('click', ids['account-entry']);
    assert.equal(ids['account-next'].value, NEXT);
    happen('click', ids['account-entry']);
    next = 'https://dashboard.example.com/';
    happen('click', ids['account-entry']);
    assert.equal(ids['account-next'].value, next);
  });

  it('has its panel hear nothing more once it is drawn again', () => {
    const drawn = new AbortController();
    draw({ drawn });
    drawn.abort();
    happen('click', ids['account-entry']);
    assert.equal(ids['account-panel'].hidden, true);
    draw();
    happen('click', ids['account-entry']);
    assert.equal(ids['account-panel'].hidden, false, 'one click opens it, and is not undone by the one before');
  });

  it('keeps its panel open and the keyboard where it was', () => {
    const [entry, panel] = [ids['account-entry'], ids['account-panel']];
    const { button } = panel.inside;
    const elsewhere = new Part();
    // What had the keyboard, whether the panel was open, who is there now and what has it then
    for (const [from, wasOpen, user, to] of [[entry, true, USER, entry], [button, true, USER, button], [button, false, USER, entry], [button, true, null, entry], [elsewhere, true, USER, elsewhere]] as const) {
      from.focus();
      panel.hidden = !wasOpen;
      draw({ user });
      assert.equal(page.activeElement, to);
      assert.equal(panel.hidden, !(wasOpen && user));
    }
  });

  it('gives way to the icon for a picture that fails, before or after it is drawn', () => {
    const [early, late] = [ids['account-entry'].inside.img, ids['account-panel'].inside.img];
    Object.assign(early, { complete: true, naturalWidth: 0 });
    Object.assign(late, { complete: true, naturalWidth: 40 });
    draw();
    assert.deepEqual([early.outerHTML, late.outerHTML], [icon('user'), '']);
    late.dispatchEvent(new Event('error'));
    assert.equal(late.outerHTML, icon('user'));
  });
});
