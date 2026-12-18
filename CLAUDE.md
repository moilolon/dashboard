# Dashboards — Project Memory

Static site of dashboards that draw data from home, served by Vercel from `main` with no build
step.

`README.md` is the cover for visitors, laid out like every moilolon repo: *What this is*, *How
it works*, *Getting started* and the shared footer, with no folder tree, long code or roadmap.
The details below are for Claude. `docs/plan.md` is the build plan: ground rules, shape, how a phase is proven and merged,
spikes and phases (`.claude/rules/orchestration.md` has the roles and the process).

## Structure

- `index.html` is the summary: a card per dashboard and the alerts.
- `styles.css` (themes, light and dark), `common.js` (menu, settings, formats, charts, the
  `STORES` list and `storeLink`) and `i18n.js` (every text, by key, in English and Spanish) are
  shared by every page.
- Each dashboard is a folder with its `index.html`, its script and its JSON, loading
  `../styles.css`, `../i18n.js` and `../common.js`. Charts are hand-written SVG, no libraries.
- `assets/draw-images.ps1` (`powershell -NoProfile -File assets/draw-images.ps1`) draws the README
  cover (`cover.png`), the icon (`icon.png`, also the project's icon in Orca) and the GitHub social
  preview (`social-preview.png`, uploaded by hand in Settings). The window of the cover and the
  preview holds a capture of the real interface (`assets/screenshots/cover.png`, through
  `Draw-Screenshot`); the rest is drawn from shapes. Redraw it when what it shows changes.
- **Captures:** `assets/screenshots.json` says what to capture (the folder is served as it is, since
  the dashboards read their JSON over HTTP) and `assets/screenshots/` holds them: `cover.png` (the
  groceries dashboard, narrow and dark; its width and height are chosen so the cut at the bottom
  falls between two rows of cards) and the README gallery, `<view>-<light|dark>.png` (`summary`,
  `groceries`, the top of the dashboard, and `products`, the list, reached with `scrollTo`). They
  are the page as a visitor sees it, menu included, in English (`lang`; the page takes its language
  from `navigator.language`) and the theme comes from `prefers-color-scheme`. Repeat them when the
  interface changes with `capture.js --apply` from the repo root (Chrome needed; `capture.js` is in
  moilolon's workbench repo and runs from its checkout), then redraw the images above.
- **Adding a dashboard:** its folder, its entry in `MENU` (`common.js`), its texts in both
  languages (`i18n.js`), its card in `index.html` and its row in the README table.
- `?embed=1` hides the menu; `lang` (`en`, `es`), `theme` (`cool`, `warm`), `mode` (`auto`,
  `light`, `dark`) and `width` (`narrow`, `full`) fix that frame's settings without saving them.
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
- Each line links to the article at its store, built in `storeLink`; Gadis has no address by
  code, so its link comes from `article`. A new store is a line in `STORES`, a case in
  `storeLink` and its colour in `styles.css`.
- **Public repo:** only what the stores already show (name, code, photo, prices) plus the
  catalogue name, unit and category. Anything else stays in the private repo.

## Checks

`.github/workflows/checks.yml` (job `checks`) runs on every pull request and every push to
`main`: the scripts parse (`node --check`) and `groceries/prices.json` has the shape above
(`.github/scripts/validate-prices.mjs`: the key, a store in `STORES`, the unit, `ref`, and dated
prices in order and not after `updated`). n8n's commits skip review, so on `main` a failure also
comes to Moisés on Telegram from the `notify` job (secret `TELEGRAM_BOT_TOKEN` and variable
`TELEGRAM_CHAT_MOISES` of the `telegram` environment, as in asustor-flashstor-6). A
change to the data's shape changes the validator in the same PR.

## Git

The full workflow (commits, branches and pull requests) is in `.claude/rules/git-workflow.md`.

- **`gh`:** always as `GH_TOKEN=$(gh auth token --user moilolon) gh …`, command by command. gh's
  active account is the work one, which must not act on this repo; do not switch it. `git`
  already uses `moilolon` through the `includeIf` of `C:/Developer/PERSONAL/`.
