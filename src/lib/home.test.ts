import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { hasSession, isOfHome, LOGIN, LOGOUT, NAV_SCRIPT, NO_ACCESS_PATH, readCookie, SESSION_API, SESSION_COOKIE, sessionMark, SETTING_COOKIES, sharedCookie, UNMARKED } from './home.ts';

// The tests write the addresses and the cookies by hand, here and in the other files: they say what
// home really has, and a slip in home.ts turns them red.
describe('what is known of home', () => {
  it('has its addresses', () => {
    assert.deepEqual([LOGIN, LOGOUT, SESSION_API, NAV_SCRIPT, NO_ACCESS_PATH], [
      'https://moilolon.com/login',
      'https://moilolon.com/logout',
      'https://moilolon.com/api/session',
      'https://moilolon.com/nav.js',
      '/no-access',
    ]);
  });

  it('has the names of its cookies, and what the one of the session said before the marks', () => {
    assert.deepEqual([SESSION_COOKIE, SETTING_COOKIES, UNMARKED], ['moilolon-session', { lang: 'moilolon-lang', mode: 'moilolon-theme' }, '1']);
  });

  it('is shared by its host and the ones under it, and by no other', () => {
    for (const host of ['moilolon.com', 'dashboard.moilolon.com', 'a.b.moilolon.com']) {
      assert.equal(isOfHome(host), true, host);
    }
    for (const host of ['localhost', 'not-moilolon.com', 'moilolon.com.example', 'dashboard.vercel.app', '']) {
      assert.equal(isOfHome(host), false, host);
    }
  });
});

describe('a cookie of home', () => {
  it('is read by its whole name, wherever it is, and is null when it is not there', () => {
    assert.equal(readCookie('a=1; moilolon-lang=es; b=2', 'moilolon-lang'), 'es');
    assert.equal(readCookie('moilolon-lang=es', 'moilolon-lang'), 'es');
    assert.equal(readCookie('moilolon-lang=', 'moilolon-lang'), '');
    for (const cookies of ['', 'moilolon-theme=dark', 'not-moilolon-lang=es', 'moilolon-language=es']) {
      assert.equal(readCookie(cookies, 'moilolon-lang'), null, cookies);
    }
  });

  it('is written for the whole domain and a year, or removed', () => {
    assert.equal(sharedCookie('moilolon-lang', 'es'), 'moilolon-lang=es; domain=.moilolon.com; path=/; max-age=31536000; samesite=lax; secure');
    assert.equal(sharedCookie('moilolon-lang', null), 'moilolon-lang=; domain=.moilolon.com; path=/; max-age=0; samesite=lax; secure');
  });
});

describe('the mark of the session', () => {
  it('is the value of the moilolon-session cookie, and null without it', () => {
    assert.equal(sessionMark('moilolon-lang=es; moilolon-session=a1; other=2'), 'a1');
    assert.equal(sessionMark('moilolon-session=1'), '1');
    for (const cookie of ['', 'moilolon-lang=es', 'not-moilolon-session=a1']) {
      assert.equal(sessionMark(cookie), null, cookie);
      assert.equal(hasSession(cookie), false, cookie);
    }
  });
});

// A second copy would be left behind when home changes one of them, and most of it with no error: the
// script of the first paint would stop drawing who is signed in, and the menu would jump on load
describe('the addresses and the cookies of home', () => {
  const COPIES: Record<string, RegExp> = {
    // Not the other sites under it (dashboard.…), and also as a regular expression writes it
    'the host': /(?<![\w-]\\?\.)moilolon\\?\.com/i,
    'a path': /(?<![\w-])\/(?:login|logout|no-access|api\/session|nav\.js)\b/,
    // <moilolon-nav> is the element of the switcher, and x-moilolon-… the headers of @moilolon/auth.
    // The start of a name is enough: it may be completed with a variable
    'the name of a cookie': /(?<!x-)moilolon-(?!nav\b)/i,
    'how a cookie is read': /\(\?:\^\|;|\(\^\|;|\bcookies?\s*\??\.\s*(?:match|matchAll|split|includes|indexOf|replace)\b/,
    'how a cookie is written': /\bcookie\s*=(?!=|>|\s*sharedCookie\()|\bdomain=|\bsamesite=/i,
  };
  const copies = (text: string) => Object.keys(COPIES).filter((what) => COPIES[what].test(text));
  const files = readdirSync('src', { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').replace(/^src\//, ''))
    .filter((file) => /\.(?:[cm]?[jt]sx?|css|json|html)$/.test(file) && !/\.test\.ts$/.test(file) && file !== 'lib/home.ts');

  it('are written in home.ts alone, comments included', () => {
    assert.ok(['proxy.ts', 'app/globals.css', 'components/PrivateMenu.tsx', 'lib/menu.ts'].every((file) => files.includes(file)));
    for (const file of files) {
      assert.deepEqual(copies(readFileSync(`src/${file}`, 'utf8')), [], file);
    }
  });

  it('are written once there', () => {
    const text = readFileSync('src/lib/home.ts', 'utf8');
    for (const once of ['moilolon.com', SESSION_COOKIE, ...Object.values(SETTING_COOKIES), '/login', '/logout', '/api/session', '/nav.js', '/no-access', '(?:^|; )', 'domain=']) {
      assert.equal(text.split(once).length - 1, 1, once);
    }
  });

  it('are found however they are written, and nothing else is taken for one', () => {
    for (const [text, what] of [
      ['fetch(\'https://moilolon.com/x\')', 'the host'],
      ['/(^|\\.)moilolon\\.com$/', 'the host'],
      ['domain=.moilolon.com', 'the host'],
      ['new URL(\'/no-access\', login)', 'a path'],
      ['`${HOME}/login`', 'a path'],
      ['\'moilolon-session\'', 'the name of a cookie'],
      ['`moilolon-${name}=`', 'the name of a cookie'],
      ['/(?:^|; )other=/', 'how a cookie is read'],
      ['document.cookie.split(\'; \')', 'how a cookie is read'],
      ['document.cookie = `a=1`', 'how a cookie is written'],
      ['\'; SameSite=Lax\'', 'how a cookie is written'],
    ]) {
      assert.ok(copies(text).includes(what), text);
    }
    for (const text of ['https://dashboard.moilolon.com/', '<moilolon-nav current="dashboard">', '--moilolon-nav-text', '\'x-moilolon-auth-unreachable\'', '\'@moilolon/auth\'', 'document.cookie = sharedCookie(name, value)', 'sessionMark(document.cookie) !== mark', 'forEach((cookie) => away)', '\'/p/menu/\'']) {
      assert.deepEqual(copies(text), [], text);
    }
  });
});
