# Dashboards — Project Memory

Site of dashboards that draw data from home: Next.js 16 (App Router, TypeScript), served by
Vercel from `main`. Its public pages are made in the build; `/p/messages`, only for the owner, is
served per request.

`README.md` is the cover for visitors, laid out like every moilolon repo: *What this is*, *How
it works*, *Getting started* and the shared footer, with no folder tree, long code or roadmap.
The details below are for Claude. `docs/plan.md` is the build plan: ground rules, shape, how a
phase is proven and merged, spikes and phases (`.claude/rules/orchestration.md` has the roles and
the process).

## Structure

- `src/app/page.tsx` is the summary: a card per dashboard and the alerts. `src/app/layout.tsx`
  holds what every page shares: the styles, the script that applies the settings before the first
  paint, the menu, and Vercel Web Analytics and Speed Insights.
- `src/app/globals.css` (themes, light and dark) and `src/lib/` are shared by every page:
  `settings.ts` (the settings and where they come from), `format.ts` (language, texts and
  formats), `strings.ts` (every public text, by key, in English and Spanish), `panels.ts`
  (the public panels), `menu-markup.ts`,
  `menu.ts` (the life of the menu: its entries, and what is asked of home and of the server), with its
  parts in `menu-account.ts` (the account entry), `menu-settings.ts` (the panel of the settings) and
  `menu-popup.ts` (how a button opens its panel, for both), `navigation.ts`,
  `charts.ts` (hand-written SVG, no libraries: lines of dates and values, written as money unless
  the chart is given another `format`, and bars of counts; it imports nothing of the prices),
  `panel.ts` (what every panel draws and does the same way: the cards of the figures, the button of
  a chart's table, the redraw when the width changes), `search.ts` (the search of every panel,
  whatever the case and the accents; "ñ" is a letter of its own), `prices.ts` (the data, the
  `STORES` list and `storeLink`) and
  `home.ts` (the addresses of home and its cookies: their names, how they are read and written, and
  the mark of the session). Those are written in `home.ts` and nowhere else in `src/`, not even in a
  comment: `home.test.ts` fails with a copy written whole, or in the other forms that it lists, but
  does not see one put together from smaller pieces. The tests do write them by hand, to say what home
  has. An inline script gets them as arguments, as it can import nothing.
  The pages are drawn in the browser by `summary.ts` and `groceries.ts`, started by the `boot.tsx`
  beside each `page.tsx`, which holds the HTML. What groceries shows (filters, figures, changes per
  week, orders) is worked out in `groceries-view.ts`, from the prices and the filters alone. A script
  starts each time its page is shown and gets a signal that ends when the visitor leaves: whatever it
  adds to `document` or `window` takes that signal, and after an `await` it checks it.
- **The menu is in the first paint.** The build writes its HTML in every page
  (`src/components/Menu.tsx`, from `menu-markup.ts`), with both languages in it and the stylesheet
  showing one. The inline script after it (`paintMenu`) completes it with what the browser remembers:
  who is signed in and the menu of their role. `menu.ts` takes it as it is and corrects it. From then on
  React must not write it again: that is why `Menu.tsx` keeps its first HTML.
  - **Nothing of a private entry (name, group, path, icon), nor of the texts of its panel, nor the name or
    the label of a role, reaches a visitor without a session**: not in the HTML, the data or the manifests
    of the build, nor in the scripts and the styles that a public page names (for those of a private page,
    see *Private panels hang from `/p/`*, below). The catalogue of panels is in two files for that: the public
    ones in `panels.ts`, and the private ones, each with the `roles` that may enter it, in
    `private-menu.ts`, with `ROLES` (every role that the site knows and its label, the only place where
    they are written), which only the server reads (the proxy, `/p/menu/` and the private pages): a script
    of the browser must never import it, nor the texts of a private panel (`messages-strings.ts`).
    `public-scripts.test.ts` looks for all of it, and for the tables that the private panels read, in
    what is built, and follows every script a public page names.
  - `private-words.ts`, which only the tests import, takes those words from the catalogue, the
    `*-strings.ts` and the source, and looks for them anywhere (in a script, as a word of its own).
    What the site says or uses never makes a word public, or a leak would hide itself.
    - A new panel or role needs no edit in the tests, unless a title, a group or an address of its, or the
      name or the label of the role, is a word that the site or Next use for something else («Home»,
      «Settings», «family», which is in the `fontFamily` of the pages): the tests fail, with
      what is around the word and what to do. If it is no leak, the word goes by hand in `COMMON`
      (`private-words.ts`), in small letters: `'alone'`, to look for it only as a whole text, or
      `'never'` if a public file has that very text, which also covers a text of the panel that is only
      that word. The whole address, the icon, the tables and the rest of the texts are always looked
      for: when one of those is in a public file with no leak, it is changed in the panel.
    - **A word goes into `COMMON` only with the owner's yes**: a later leak of it would not be seen. When
      nothing public has it any more, a test fails until it is taken out.
    - Limits: a word cut by a value, in base64 or built by code is not found; nor is a text of one or
      two words that a public page shows too («Show table»), leak or not. The name and the label of a role
      are looked for anywhere in the pages and the data, but in a script only as a whole word: it is not
      found inside a longer name (`ownerMenu`, `owners`), unless it ends it (`isOwner`), as React and Next
      have `ownerDocument` and `ownerStack`.
    - A text written by hand in a private page fails too. It is not found in a constant, a list with
      `map`, a prop of a component (`heading="…"`), the `value` of a button, `innerHTML`, the argument of
      a function or the title in `metadata` or `generateMetadata`. `&nbsp;` and a unit (`kWh`) are taken
      for one with no fault: they go in the texts of the panel.
  - The menu of a role comes from `/p/menu/` (`src/app/p/menu/route.ts`), which checks the session by
    itself and says whom it answers for: 200 `{ role, label, menu }`; 403 `{ role, label, menu: null }`
    to a role that has no private panel; and 401 `{ menu: null }` without a session, or when it could not
    be known. `label` is the name of the role in both languages (`labelOf`, in `private-menu.ts`), null
    for one that the site does not know. No cache keeps it.
  - `menu.ts` asks for it once and keeps the answer in `localStorage` (`menu`: `{ role, label, at, groups }`,
    of the session whose mark is beside it), from where the inline script draws it in the next page, once its
    shape is checked. It asks when home has said that the visitor has a role and nothing is kept of that role
    in this session, by this tab or another, or it is over a day old: a session lasts weeks, and a new panel
    has to show before. That a role has no private panel (`groups: null`) is kept too, so it is not asked for
    in every page. The pages shown while the answer is on its way wait for that same call, which gives up
    after ten seconds: the next page asks again.
    - **What is kept is only drawn for the role that home says**: the scripts compare the two, and so have
      no list of roles. An answer for another role is left aside, and without one the menu stays as it was.
    - The panel of the account names the role with that `label`, and has no line for it when it is null.
  - A private page writes its menu itself, after its gate (`src/components/PrivateMenu.tsx`), before the
    first paint: the whole menu of the role of whoever entered, which it notes with its label (`data-role`
    and `data-label` of `#entries`). So the menu does not move after it, and `menu.ts` keeps it without
    asking `/p/menu/`, unless home says another role. It also says the panel the page is of (`data-path`),
    which is how `menu.ts` knows that the page is private.
  - **An address belongs to the panel whose path it starts with**, the longest if several do: so
    `/p/<panel>/more/` opens to the roles of `/p/<panel>/` (`panelAt`, for the proxy and the gate).
- **A public page keeps its place after the first paint**, embedded or not. The build writes what the page opens
  with, from `groceries/prices.json` and in both languages (`src/lib/both.ts`,
  `src/components/Built.tsx`), with the same functions its script draws it with (`summaryParts`,
  `builtGroceries`); `PagePaint` ends the page with a small script (how long ago the update was, and
  in Spanish the options) and holds the first paint until then. What is only drawn in the browser (the
  charts, the products) has its room kept in `globals.css`. What still moves:
  *Settings* slides when the name of who has just signed in takes the place of *Sign in*, and when an
  unknown session takes it or gives it back; a reload of
  groceries with filters opens with the figures of none; and the notice that the prices did not come.
  - The bar at the top wraps at the same widths with a scrollbar and without: its last entry has a
    margin that makes up for it. With a session nobody has spoken of yet (`data-visitor="unknown"`,
    set by `paintMenu`) it has two rows from the start, and says nothing of why.
    From 431 to 760 px it has them too with whoever is signed in and with an unknown session, so that it is
    as tall with the name as with *Account*; the second one may go when home says that there is nobody.
- **Going from a panel to another does not load the page again** (`navigation.ts`): a click on a link
  to another public panel goes through Next's router, and the menu stays. The browser follows the
  rest: a link to the same page, and every link when embedded. The prices are kept five minutes for
  the visit (`pricesOfVisit`), and the filters of groceries with their entry of the history.
  - **A private page is always entered and left with a full load**, and never prefetched: otherwise
    its content stays in the document of a public page, which the browser may bring back with no
    request. The script it carries (`guardPrivatePage`) empties it as it goes and loads it again if
    the browser brings it back, so that the gate of the server always decides.
- Each dashboard is a folder of `src/app/` with its `page.tsx` and a script in `src/lib/`; its JSON
  stays where n8n writes it, at the root of the repo (`groceries/prices.json`), and
  `src/app/groceries/prices.json/route.ts` serves it in the build on `/groceries/prices.json`,
  where the page reads it: locally, the dashboards need the Next.js server (`npm run dev`) for that.
- **Private panels hang from `/p/`.** Next publishes the matcher of `src/proxy.ts` in a manifest that
  anybody can download, so it says only `/p/:path*`: no panel is named there, and a new one needs no
  change in it. The proxy renews the session and sends whoever may not enter (`mayEnter`, from
  the roles of the catalogue) to the sign-in or to «no access», from any address under `/p/` (but
  `/p/menu/`, which says by itself who may have it), with an empty body: the redirect of a page has
  one, where Next names the scripts and the styles of the page.
  Where there is no panel it lets through only a role that may enter all of them, so that no other
  learns which addresses exist. It is not the gate: the page checks the session again (`enterPanel`)
  and lets nobody in on the word of the proxy. It takes from it the cookies as the renewal left them,
  whose token it verifies, the address asked for, and that Supabase did not answer or refused the
  renewal, which can keep a visitor out of that request but let nobody in. The script and
  the styles of a private page can be downloaded by whoever has their address, which nothing that the
  site serves gives without a session. They have none of its texts, which the server sends with the page,
  nor the group, path or icon of the entry, nor the name of a role, but they do have the name of the
  entry, in the keys of those texts and in a class. Every other address must keep coming from the build.
- **`/p/messages`** is the one private page: the contact messages of portfolio's form, read from
  Supabase on the server (`src/lib/messages-data.ts`) with the visitor's own session, under the
  row-level policy that lets only the owner read them (migrations and login live in home).
  The server writes each message as a card; the search, the filters and the figures
  (`messages.ts`, `messages-view.ts`) work in the browser on those cards.
  A session that has ended elsewhere reads no rows, with no error, until its token runs out: that is why
  the text of an empty list says to sign in again.
  When the newest copy of a session has run out and Supabase refuses its renewal for something else
  than the session (an error of its own, a hook), the package may let the page in on an older copy in
  its last 90 seconds: the read then has no session, to which the database gives nothing, and the page
  says that the messages could not be loaded. With no answer in time, the visitor goes to the sign-in.
  For about an hour after a sign-out, a browser that still has the signed-out session in another copy
  than the one read first has Supabase asked before that copy says who is visiting (since
  `@moilolon/auth` 0.3.4). Unless Supabase says that the session is valid, it lets nobody in:
  `/p/messages` goes to the sign-in and `/p/menu/` answers 401, also for a valid one when Supabase
  answers with an error, or not in 5 seconds. When Supabase says that it is over and the browser has
  another session of the same person, the visit goes on with that one.
  Who it takes a visitor for, and what it asks Supabase at a visit or a renewal, are in the
  [package's README](https://github.com/moilolon/auth#readme).
  `enterPanel` is the gate, with the roles of its entry (`owner` alone). Its texts are
  only in `messages-strings.ts`, plain strings: the page writes the English ones from there and sends
  them all to its script as a property. Its title is only written for the owner.
  - Variables, set in Vercel: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, and in Production
    only `AUTH_COOKIE_DOMAIN`. The integration also leaves a secret key, a JWT secret and
    `POSTGRES_*` there: nothing here reads them.
  - `src/lib/messages.test.ts` runs the built page against a Supabase made in the test, which notes
    every read of every private page: only a panel of the owner alone may ask for the messages.
- The account entry is dashboard's own, after *Settings* in the menu (`src/lib/menu-account.ts`
  draws it, when `menu.ts` says): the sign-in of home, or who is signed in and *Sign out*, which
  goes back to the page, or to the summary from a private one; or, when the session is unknown, that it
  could not be checked and the same *Sign out*. It asks home's `/api/session` once
  per page shown, only with the `moilolon-session` cookie (`readSession`, in `src/lib/session.ts`;
  the address and the cookie are in `src/lib/home.ts`); the private entries are asked for after its
  answer, when they are not kept. The last answer (name, avatar and role) stays in `localStorage`,
  and the menu is drawn from it until home answers. It is forgotten without the cookie, on *Sign
  out* and when home says there is nobody; when the session is unknown, it stays.
  - **An unknown session is not nobody.** It is unknown when home answers with an error, whatever it is
    (a 503, as for a renewal the hook refuses), cannot be reached, or has said nothing in ten seconds; an
    answer that comes later still counts. Then the entry and its panel say so, as home's `nav.js` does,
    with no name, picture or role, while the entries of the menu stay as they were and nothing private is
    asked for. Only a good answer brings the person back: the mark of the session is kept meanwhile
    (`unchecked` in `localStorage`), and the next page says so from its first paint. It is asked for
    again at each page shown and, only while it is unknown, when the page is seen again or the network is
    back: never with a timer.
  - *Sign out* is asked for with `fetch` (`signOut`, in `session.ts`), from the submit of a form that is
    also good by itself, so that a failure stays in the page: the panel says so (`role="alert"`) until it
    is closed, tried again or home gives a good answer. It went well when home's redirect can be read,
    which home lets this site do (CORS). Otherwise, or with no answer in fifteen seconds, it failed and
    nothing is forgotten, unless the mark of the session is gone or is another one by then.
  - What is kept (name and menu) belongs to one session: its mark, the value of `moilolon-session`,
    goes beside it (`session` in `localStorage`), and with another mark nothing kept is drawn and it
    is forgotten: before the first paint, at a change of panel, and when the page is brought back, its
    tab is shown again or its window takes the focus. The session cookie itself is `httpOnly`, so that
    value is all a script can compare: home writes one per session, which stays when the token is
    renewed and gives nothing of it away. `1` is what home wrote for every session before, and an
    older browser may still hold it: what was kept with no mark counts as of `1`, and the first mark
    that takes its place while home answers is taken as of the same session.
  - A private page is of the session the server let in: `PrivateMenu.tsx` writes in it the mark that
    came with the request (`data-mark`). When the browser's is another one or is gone, as the script
    starts, at those moments or after an answer, the page is emptied and loaded again (`loadAgain` in
    `menu.ts`), and its gate decides. What comes has the mark the browser sent, so it does not loop.
    Should it come as it was, it is not asked for twice: the pairs of marks (written and read) it was
    loaded again for stay in `sessionStorage` (`loaded-again`), until the page is opened by anything
    but a reload. A browser that hides its cookies from the scripts loads it twice in each visit.
    - Limit: with `sessionStorage` refused, a page got by a reload is never emptied again.
    - Limit: a private frame does not hear the focus of the page around it, only its own and the
      window being hidden and shown.
- `public/` holds `favicon.svg` and `robots.txt`. `vercel.json` fixes the framework.
- Tests are `src/**/*.test.ts`, run with `npm test` (`node --test`); `npm run lint` is ESLint with
  Stylistic, the same as portfolio's. Four test files check the built site (the inline scripts and
  the menu, what the public files say, and the old addresses and `/p/messages`, which start
  `next start`): what they ask of it is skipped without a build, so run `npm run build` first, as
  the `checks` job does. `messages.test.ts` also runs the built page alone, without the proxy, so
  that its own gate is tested.
- **`/index.html` and `/groceries/index.html` are kept:** while the site was a folder of HTML files
  they answered with the page, and something outside links to them. `next.config.ts` rewrites them
  to `/` and `/groceries/` (a rewrite, not a redirect, so the query string goes along and Vercel
  needs no function); `addresses.test.ts` fails if they stop answering. A new dashboard that
  replaces a folder with an `index.html` does the same.
- `assets/draw-images.ps1` (`powershell -NoProfile -File assets/draw-images.ps1`) draws the README
  cover (`cover.png`), the icon (`icon.png`, also the project's icon in Orca) and the GitHub social
  preview (`social-preview.png`, uploaded by hand in Settings). The window of the cover and the
  preview holds a capture of the real interface (`assets/screenshots/cover.png`, through
  `Draw-Screenshot`); the rest is drawn from shapes. Redraw it when what it shows changes.
- **Captures:** `assets/screenshots.json` says what to capture (the site is built and started with
  a command) and `assets/screenshots/` holds them: `cover.png` (the
  groceries dashboard, narrow and dark; its width and height are chosen so the cut at the bottom
  falls between two rows of cards) and the README gallery, `<view>-<light|dark>.png` (`summary`,
  `groceries`, the top of the dashboard, and `products`, the list, reached with `scrollTo`). They
  are the page as a visitor sees it, menu included, in English (`lang`; the page takes its language
  from `navigator.language`) and the theme comes from `prefers-color-scheme`. Repeat them when the
  interface changes with `capture.js --apply` from the repo root (Chrome needed; `capture.js` is in
  moilolon's workbench repo and runs from its checkout), then redraw the images above.
- **Adding a dashboard:** its folder in `src/app/` with its `page.tsx`, its script in `src/lib/`
  started from its `boot.tsx`, its entry in `MENU` (`panels.ts`), with its icon in `ICONS`
  (`menu-markup.ts`), its texts in both languages (`strings.ts`), its card in `src/app/page.tsx` and
  its row in the README table. A private one has its folder in `src/app/p/`, with
  `const { role } = await enterPanel(PATH)` first (the gate, over `requireRole` of `@moilolon/auth`)
  and `<PrivateMenu path={PATH} role={role} />` before its content (its menu, and the script that
  empties the page when it is left), its entry in `private-menu.ts` instead of `MENU`, with the
  shapes of its icon written in it (never in `ICONS`, which every visitor downloads) and its `roles`
  (a new one goes in `ROLES` first, in the same file, with its label), its title in
  `generateMetadata` through `titleToEnter`, which gives it only to who may enter, its texts in a
  `src/lib/*-strings.ts` that only the server imports (`public-scripts.test.ts` finds it by that
  name, and fails with a text written by hand in the page) and no card. A page under the one of a
  panel (`/p/<panel>/more/`) needs no entry, but the same gate first: that test fails with any page
  under `/p/` that does not start with it. That table is in HTML, for the *Panel* header to span
  three cells; the third cell of every row marks its access: 🌐 for a public panel, 🔒 for a private
  one, each in a `<span>` that names it (`title`: *Public* or *Private*; GitHub strips
  `aria-label`).
- `?embed=1` hides the menu; `lang` (`en`, `es`), `theme` (`cool`, `warm`), `mode` (`auto`,
  `light`, `dark`) and `width` (`narrow`, `full`) fix that frame's settings without saving them.
  Embedded, the links to the stores open in the whole window (`storeLinkTarget` in `prices.ts`):
  the stores refuse a frame, and Home Assistant's app drops the new tab a frame asks for.
- Language and mode are also kept in the domain cookies `moilolon-lang` and `moilolon-theme`,
  which win over the saved settings; automatic mode removes `moilolon-theme`.

## The data: `groceries/prices.json`

One entry per offer (a product at a store), keyed `<store>:<article code>`, so renaming a
product keeps its history. Fields: `name` (the catalogue product; offers with the same name are
one card), `store`, `unit` (`ud` or `kg`), `category`, `active` (`false` when it leaves the
catalogue: no longer drawn, history kept), and the optional `article`, `image` and `ref`
(reference price and its unit). `prices` holds `[date, price]` points, one per change; a price
holds until the next point.

- Offers of a product are compared by reference price when all give it in the same unit, by
  pack price otherwise. The basket is each product at its cheapest store.
- Each line links to the article at its store; Gadis has no address by code, so its link comes from
  `article`. A new store is one entry in `STORES` (`src/lib/prices.ts`), which the pages, the
  validator and the tests read: its name (one word with no accents, as the keys have it in lower
  case), its colour (one of `s1` to `s4` of `src/app/globals.css`) and its link. It also needs its
  name in `README.md`, which names the stores.
- n8n commits after each reading of the prices, also when none has changed (`Prices: no changes`:
  the date of `updated` moves). Each commit is a build on Vercel (under a minute, one at a time on
  Hobby), so the prices take a little longer to show.
- **Public repo:** only what the stores already show (name, code, photo, prices) plus the
  catalogue name, unit and category. Anything else stays in the private repo.
- **Private data never comes into the repo or the build:** the contact messages (name, email,
  subject and text of whoever wrote) live only in Supabase and are read per request, for the
  owner. No real message in a test, a capture or an example, and no key in a file.

## Checks

`.github/workflows/checks.yml` (job `checks`) runs on every pull request and every push to
`main`: `groceries/prices.json` has the shape above (`.github/scripts/validate-prices.mjs`: the
key, a store in `STORES` (imported from `src/lib/prices.ts`), the unit, `ref`, and dated prices in
order and not after `updated`), and then lint, build and tests. n8n's commits skip review, so on
`main` a failure also comes to Moisés on Telegram from the `notify` job (secret
`TELEGRAM_BOT_TOKEN` and variable `TELEGRAM_CHAT_MOISES` of the `telegram` environment, as in
asustor-flashstor-6). A change to the data's shape changes the validator in the same PR.

## Git

The full workflow (commits, branches and pull requests) is in `.claude/rules/git-workflow.md`.

- **`gh`:** always as `GH_TOKEN=$(gh auth token --user moilolon) gh …`, command by command. gh's
  active account is the work one, which must not act on this repo; do not switch it. `git`
  already uses `moilolon` through the `includeIf` of `C:/Developer/PERSONAL/`.
