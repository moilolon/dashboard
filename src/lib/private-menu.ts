// The private entries of the menu, for the owner alone. Only the server reads this file, once the
// session is checked: /p/menu/ and the private pages. No script of the browser may import it, or
// its entries would reach everybody: public-scripts.test.ts looks for them in what is built.
//
// A new private dashboard is an entry here and its folder, with its gate and its <PrivateMenu>.

import { type Group, html, PUBLIC_MENU, type Words } from './menu-markup.ts';

/** The address of the messages panel, which its page marks in the menu too. */
export const MESSAGES_PATH = '/p/messages/';

export const PRIVATE_MENU: Group[] = [
  {
    title: { en: 'Portfolio', es: 'Portfolio' },
    entries: [{ path: MESSAGES_PATH, icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>', title: { en: 'Messages', es: 'Mensajes' } }],
  },
];

const same = (a: Words, b: Words) => a.en === b.en && a.es === b.es;

/** The owner's whole menu: the private entries go last in the public group of their title, or in a group of their own after the public ones. */
export function ownerMenu(shown = PUBLIC_MENU, hidden = PRIVATE_MENU): Group[] {
  return [
    ...shown.map((g) => ({ title: g.title, entries: [...g.entries, ...hidden.filter((h) => same(h.title, g.title)).flatMap((h) => h.entries)] })),
    ...hidden.filter((h) => !shown.some((g) => same(g.title, h.title))),
  ];
}

// Inside a <script>, no text may close it
const literal = (value: string) => JSON.stringify(value).replaceAll('<', '\\u003c');

/** What puts the owner's menu in a private page, with the entry at `path` marked. As paintMenu, it notes what it draws. */
export function privateMenuScript(path: string) {
  const menu = ownerMenu();
  return `(function(){var e=document.getElementById('entries');e.innerHTML=${literal(html.entries(menu, path))};e.dataset.painted=${literal(JSON.stringify(menu))};})();`;
}
