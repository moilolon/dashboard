import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { setLanguage } from './format.ts';
import { renderAccount } from './menu-account.ts';
import { icon } from './menu-markup.ts';
import { UNKNOWN, type User } from './session.ts';

// Only what the account entry touches, without the rest of the menu (menu.test.ts starts it whole). How a
// button opens its panel is in menu-popup.test.ts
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

/** Something that happens in a part and goes up to the page. */
function happen(type: string, part: Part) {
  const path = [part, page];
  path.forEach((target) => target.dispatchEvent(Object.assign(new Event(type), { composedPath: () => path })));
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

describe('the account entry by itself', () => {
  const USER: User = { name: 'Ana <b>', avatar: 'https://example.com/a.png', role: 'any' };
  const LABEL = { en: 'Reader <i>', es: 'Lectora' };
  const NEXT = 'https://dashboard.example.com/after';
  const draw = ({ user = USER as User | typeof UNKNOWN | null, label = null as typeof LABEL | null, next = (): string => NEXT, painted = false, drawn = new AbortController(), closed = () => {} } = {}) =>
    renderAccount(user, label, next, drawn.signal, painted, closed);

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

  it('names nobody when home could not tell the session, and has the same way out', () => {
    ids['account-entry'].inside = ids['account-panel'].inside = {};
    for (const [lang, entry, note, out] of [['en', 'Account', 'Your session could not be checked', 'Sign out'], ['es', 'Cuenta', 'No se ha podido comprobar tu sesión', 'Salir']] as const) {
      setLanguage(lang);
      try {
        draw({ user: UNKNOWN });
      } finally {
        setLanguage('en');
      }
      assert.ok(ids.account.innerHTML.startsWith(`<button type="button" class="item" id="account-entry" aria-expanded="false" aria-label="${entry}: ${note}" title="${entry}: ${note}">${icon('unknown')}`));
      assert.match(ids['account-panel'].innerHTML, new RegExp(`^<p class="note">${note}</p><form method="post" action="https://moilolon.com/logout">.*${out}</button></form>`));
      assert.doesNotMatch(ids['account-panel'].innerHTML, /profile|class="role"/);
    }
  });

  it('has a place for what a screen reader reads at once, empty, and says when its panel closes', () => {
    let times = 0;
    const open = draw({ closed: () => times++ })!;
    assert.ok(ids['account-panel'].innerHTML.endsWith('<p class="failed" id="account-failed" role="alert"></p>'));
    open(false);
    assert.equal(times, 0, 'it was not open');
    open(true);
    open(false);
    assert.equal(times, 1);
  });

  it('leaves as it is an entry that is painted, and draws its panel all the same', () => {
    for (const user of [null, USER, UNKNOWN] as const) {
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

  it('says how to open and close its panel, and has nothing to open for nobody', () => {
    const [entry, panel] = [ids['account-entry'], ids['account-panel']];
    const open = draw()!;
    open(true);
    assert.deepEqual([panel.hidden, entry.attributes['aria-expanded'], ids['account-next'].value], [false, 'true', NEXT]);
    open(false);
    assert.deepEqual([panel.hidden, entry.attributes['aria-expanded']], [true, 'false']);
    assert.equal(draw({ user: null }), undefined);
  });

  it('keeps its panel open and the keyboard where it was', () => {
    const [entry, panel] = [ids['account-entry'], ids['account-panel']];
    const { button } = panel.inside;
    const elsewhere = new Part();
    // What had the keyboard, whether the panel was open, who is there now and what has it then
    for (const [from, wasOpen, user, to] of [[entry, true, USER, entry], [button, true, USER, button], [button, false, USER, entry], [button, true, null, entry], [elsewhere, true, USER, elsewhere], [elsewhere, false, null, elsewhere]] as const) {
      from.focus();
      panel.hidden = !wasOpen;
      entry.attributes = {};
      draw({ user });
      assert.equal(page.activeElement, to);
      assert.equal(panel.hidden, !(wasOpen && user));
      assert.equal(entry.attributes['aria-expanded'], wasOpen && user ? 'true' : undefined);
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
