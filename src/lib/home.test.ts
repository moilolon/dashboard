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
    for (const host of ['localhost', 'not-moilolon.com', 'moilolon.com.example', 'a.moilolon.com.example', 'dashboard.vercel.app', '']) {
      assert.equal(isOfHome(host), false, host);
    }
  });
});

describe('a cookie of home', () => {
  it('is read by its whole name, wherever it is, and is null when it is not there', () => {
    assert.equal(readCookie('a=1; moilolon-lang=es; b=2', 'moilolon-lang'), 'es');
    assert.equal(readCookie('moilolon-lang=es', 'moilolon-lang'), 'es');
    assert.equal(readCookie('moilolon-lang=', 'moilolon-lang'), '');
    assert.equal(readCookie('moilolon-session=a=b; c=d', 'moilolon-session'), 'a=b', 'whole, whatever it has');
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

  it('says that there is a session whatever it is, even empty', () => {
    for (const cookie of ['moilolon-session=a1', 'moilolon-lang=es; moilolon-session=1', 'moilolon-session=']) {
      assert.equal(hasSession(cookie), true, cookie);
    }
  });
});

// A second copy would be left behind when home changes one of them, and most of it with no error: the
// script of the first paint would stop drawing who is signed in, and the menu would jump on load
describe('the addresses and the cookies of home', () => {
  const COPIES: Record<string, RegExp> = {
    // Not the other sites under it (dashboard.…), and also as a regular expression writes it. What
    // follows its dot may be a variable
    'the host': /(?:(?<![\w-]\\?\.)|\bwww\\?\.)moilolon\\?\.(?:com|\$\{|['"`])/i,
    'a path': /(?<![\w-])\/(?:login|logout|no-access|api\/session|nav\.js)\b/,
    // As new URL() takes it, or after a variable that ends in one
    'a path without its slash': /(?:\bURL\(\s*['"`]|\+\s*['"`]|\$\{[^}]*\})(?:login|logout|no-access|api\/session|nav\.js)(?=['"`?#])/,
    // <moilolon-nav> is the element of the switcher, and x-moilolon-… the headers of @moilolon/auth.
    // The start of a name is enough: it may be completed with a variable
    'the name of a cookie': /(?<!x-)moilolon-(?!nav\b)/i,
    'a name cut in two': /['"`]moilolon['"`]\s*\+|(?:['"`]|\$\{[^}]*\})-(?:session|lang|theme)\b/i,
    'how a cookie is read': /\(\?:\^\|;|\(\^\|;|\bcookies?\s*\??\.\s*(?:match|matchAll|split|includes|indexOf|replace)\b|\.(?:exec|test)\(\s*(?:[\w.?]+\.)?cookies?\b/,
    'how a cookie is read, through a variable': /\b(\w+)\s*=\s*document\.cookie\b[^]*?(?:\b\1\s*\??\.\s*(?:match|matchAll|split|includes|indexOf|replace)\b|\.(?:exec|test)\(\s*\1\b)/,
    // Next's own way does no harm with a name that comes from home.ts
    'a cookie asked for by a name written there': /\b(?:cookies|cookieStore)(?:\(\))?\)?\s*\??\.\s*(?:get|getAll|has|set|delete)\(\s*['"`{]/,
    'how a cookie is written': /\bdocument\.cookie\s*=(?!=|\s*sharedCookie\()|(?<![?&])\bdomain=|\bsamesite\s*[=:]/i,
  };
  const IMPORTS_TEST = /(?:\bfrom|\bimport|\bimport\(|\brequire\()\s*['"`][^'"`]*\.test(?:\.ts)?['"`]/;
  const copies = (text: string) => Object.keys(COPIES).filter((what) => COPIES[what].test(text));
  const files = readdirSync('src', { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').replace(/^src\//, ''))
    .filter((file) => !/\.(?:png|jpe?g|webp|avif|gif|ico|woff2?)$/.test(file) && !/\.test\.ts$/.test(file) && file !== 'lib/home.ts');

  it('are written in home.ts alone, comments included', () => {
    assert.ok(['proxy.ts', 'app/globals.css', 'components/PrivateMenu.tsx', 'lib/menu.ts'].every((file) => files.includes(file)));
    for (const file of files) {
      const text = readFileSync(`src/${file}`, 'utf8');
      assert.deepEqual(copies(text), [], file);
      // The tests are left out, so nothing of the site may come from one
      assert.doesNotMatch(text, IMPORTS_TEST, file);
    }
  });

  it('are written once there', () => {
    const text = readFileSync('src/lib/home.ts', 'utf8');
    for (const once of ['moilolon.com', SESSION_COOKIE, ...Object.values(SETTING_COOKIES), '/login', '/logout', '/api/session', '/nav.js', '/no-access', '(?:^|; )', 'domain=']) {
      assert.equal(text.split(once).length - 1, 1, once);
    }
  });

  // One put together from smaller pieces is not found
  it('are found in the forms code usually takes, and nothing else is taken for one', () => {
    for (const [text, what] of [
      ['fetch(\'https://moilolon.com/x\')', 'the host'],
      ['/(^|\\.)moilolon\\.com$/', 'the host'],
      ['domain=.moilolon.com', 'the host'],
      ['\'https://www.moilolon.com/x\'', 'the host'],
      ['`https://moilolon.${tld}`', 'the host'],
      ['\'https://moilolon.\' + tld', 'the host'],
      ['new URL(\'/no-access\', login)', 'a path'],
      ['`${HOME}/login`', 'a path'],
      ['new URL(\'login\', SESSION_API)', 'a path without its slash'],
      ['new URL("nav.js", LOGIN).href', 'a path without its slash'],
      ['base + \'api/session\'', 'a path without its slash'],
      ['`${base}logout?next=${next}`', 'a path without its slash'],
      ['\'moilolon-session\'', 'the name of a cookie'],
      ['`moilolon-${name}=`', 'the name of a cookie'],
      ['\'moilolon\' + suffix', 'a name cut in two'],
      ['brand + \'-lang\'', 'a name cut in two'],
      ['`${brand}-session`', 'a name cut in two'],
      ['/(?:^|; )other=/', 'how a cookie is read'],
      ['document.cookie.split(\'; \')', 'how a cookie is read'],
      ['/x=(\\w+)/.exec(document.cookie)', 'how a cookie is read'],
      ['/x=1/.test(request.headers.cookie)', 'how a cookie is read'],
      ['const c = document.cookie; c.split(\';\')', 'how a cookie is read, through a variable'],
      ['const all = document.cookie;\nconst x = /x=(\\w+)/.exec(all);', 'how a cookie is read, through a variable'],
      ['request.cookies.get(\'x\')', 'a cookie asked for by a name written there'],
      ['(await cookies()).get("x")', 'a cookie asked for by a name written there'],
      ['cookieStore.get(`x`)', 'a cookie asked for by a name written there'],
      ['response.cookies.set(\'x\', \'1\')', 'a cookie asked for by a name written there'],
      ['cookieStore.set({ name, value })', 'a cookie asked for by a name written there'],
      ['document.cookie = `a=1`', 'how a cookie is written'],
      ['\'; SameSite=Lax\'', 'how a cookie is written'],
      ['`; domain=${domain}`', 'how a cookie is written'],
      ['response.cookies.set(name, \'1\', { domain, sameSite: \'lax\' })', 'how a cookie is written'],
    ]) {
      assert.ok(copies(text).includes(what), text);
    }
    for (const [text, isOne] of [['import { a } from \'./home.test.ts\'', true], ['await import(\'../lib/x.test.ts\')', true], ['import { a } from \'./home.ts\'', false], ['// see home.test.ts', false]] as const) {
      assert.equal(IMPORTS_TEST.test(text), isOne, text);
    }
    for (const text of [
      'https://dashboard.moilolon.com/',
      '<moilolon-nav current="dashboard">',
      '--moilolon-nav-text',
      '\'x-moilolon-auth-unreachable\'',
      '\'@moilolon/auth\'',
      '\'/p/menu/\'',
      'new URL(NO_ACCESS_PATH, login)',
      'text + \'login failed\'',
      'document.cookie = sharedCookie(name, value)',
      'document.cookie === before',
      'sessionMark(document.cookie) !== mark',
      'const before = document.cookie; sessionMark(before)',
      'request.cookies.get(SESSION_COOKIE)',
      'forEach((cookie) => away)',
      'const cookie = (await headers()).get(\'cookie\') ?? \'\';',
      'let cookie = \'\';',
      'https://example.com/icon?domain=x',
      'https://example.com/icon?size=64&domain=x',
    ]) {
      assert.deepEqual(copies(text), [], text);
    }
  });
});
