<div align="center">

# <img src="assets/icon.png" alt="" width="40" align="absmiddle"> Dashboards

**Dashboards of home data, served with Vercel**

[![Open the dashboards](https://img.shields.io/badge/Open%20the%20dashboards-dashboard.moilolon.com-1F6FEB?style=for-the-badge&logo=vercel&logoColor=white)](https://dashboard.moilolon.com/)

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](#-how-it-works)
[![n8n](https://img.shields.io/badge/Data-n8n-EA4B71?style=for-the-badge&logo=n8n&logoColor=white)](https://n8n.io/)
[![Home Assistant](https://img.shields.io/badge/Source-Home%20Assistant-41BDF5?style=for-the-badge&logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)

<img src="assets/cover.png" alt="The name Dashboards beside a window with the groceries dashboard in its dark theme: figure tiles with the basket cost and its changes" width="820">

</div>

---

## ✨ What this is

A Next.js site with **dashboards that draw data from home**. Its public pages are made in the
build, with no server code: what is on `main` is the site. Their data is not edited here by hand:
n8n writes it from the NAS at home, and each dashboard reads it when it loads.

<table>
  <thead>
    <tr><th colspan="3">Panel</th><th>What it shows</th></tr>
  </thead>
  <tbody>
    <tr><td>🏠</td><td><a href="https://dashboard.moilolon.com/"><b>Summary</b></a></td><td align="center"><span title="Public">🌐</span></td><td>A card per dashboard with its figures, and alerts of what has changed</td></tr>
    <tr><td>🛒</td><td><a href="https://dashboard.moilolon.com/groceries/"><b>Groceries</b></a></td><td align="center"><span title="Public">🌐</span></td><td>What each product costs at Mercadona and Gadis, which store is cheapest and how the prices change</td></tr>
    <tr><td>✉️</td><td><a href="https://dashboard.moilolon.com/p/messages/"><b>Messages</b></a></td><td align="center"><span title="Private">🔒</span></td><td>The messages sent through the contact form of my portfolio</td></tr>
  </tbody>
</table>

🌐 Public: anyone with the address can open it. 🔒 Private: only I can, signed in, and it is served per request.

---

## 🖼️ A look

**Summary.** The alerts of what changed in the last seven days, and a card per dashboard.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/summary-dark.png">
  <img src="assets/screenshots/summary-light.png" alt="The summary page with its side menu: a line of alerts with the products whose price changed this week, and a card for the groceries dashboard with the basket cost and the changes of the last seven days" width="820">
</picture>
</p>

**Groceries.** Figure tiles, the basket cost over time and the price changes per week.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/groceries-dark.png">
  <img src="assets/screenshots/groceries-light.png" alt="The groceries dashboard with its side menu: figure tiles with the basket cost and its change, a line chart of the basket cost, stacked bars of price changes per week by store, and the first product cards" width="820">
</picture>
</p>

**Products.** A card per product, with its offer at Mercadona and Gadis and which one is cheapest.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/products-dark.png">
  <img src="assets/screenshots/products-light.png" alt="The product list of the groceries dashboard: a grid of cards, each with the product photo, its cheapest price and its offers at each store compared" width="820">
</picture>
</p>

**Messages.** The private panel has no capture: what it shows belongs to whoever wrote.

---

## 📦 What it includes

| Area | What it holds |
|---|---|
| `src/app/` | The pages (the summary, groceries and the private messages), their layout and the styles with the themes (light and dark) |
| `src/lib/` | What the pages share: settings, menu, formats, charts and every text in English and Spanish, with its tests |
| `groceries/prices.json` | The price history that n8n writes; the build serves it at `/groceries/prices.json` |
| `.github/` | The workflows (checks, labels, versions and releases) and their scripts (one validates `prices.json`), Dependabot, the issue forms, how to contribute and the code owners |
| `assets/` | `draw-images.ps1`, which draws the cover, the icon and the social preview; `screenshots.json` and `screenshots/`, the captures of the real interface |
| `public/` | `robots.txt`, which asks search engines not to index the site, and `favicon.svg`, the site icon |

---

## 🧭 How it works

```mermaid
flowchart LR
    HA["🏠 Home Assistant<br/>shopping list"]
    N8N["🔁 n8n<br/>on the NAS"]
    STORES["🏪 Mercadona · Gadis"]

    subgraph PRIV["🔒 asustor-flashstor-6 · private"]
        CAT["catalogue and offers"]
    end

    subgraph PUB["🌍 dashboard · public"]
        JSON["groceries/prices.json"]
        WEB["📊 Vercel"]
    end

    HA -- "new products and changes" --> N8N
    STORES -- "prices" --> N8N
    N8N -- "whole catalogue" --> CAT
    N8N -- "a point per price change" --> JSON
    JSON --> WEB
```

- **Publishing.** Vercel builds `main` and serves the result. Every commit is live in under
  a minute as a rule, including the ones n8n makes after each reading of the prices
  (`Prices: N changes`).
- **One dashboard per page**, with its script and its data file. The charts are hand-written
  SVG: no charting libraries to update.
- **The private panel.** `/p/messages` asks for the session of moilolon.com
  ([`@moilolon/auth`](https://github.com/moilolon/auth)): without one it goes to the sign-in,
  and the database lets only the owner's session read. The other pages come from the build;
  only the menu of whoever is signed in asks the server, for the entries of their role.
- **Settings** (language, theme, light or dark, menu, width) are saved in each visitor's
  browser. Language and mode are shared with the other moilolon.com sites through two
  cookies of the domain.
- **Embedding.** `?embed=1` hides the menu, to show a dashboard inside another page such
  as a Home Assistant view; the same address can fix its language and mode. Embedded, a link
  to a store opens in the whole window, not in a new tab, so the page that embeds it has to
  allow that (in Home Assistant, `allow_open_top_navigation: true` on the webpage card).

---

## 🔐 What is public

This repo and its site are **public**, so only what each store already shows of an
article gets here: its name, code, photo and prices, with its name, unit and category in
the catalogue. The quantities, the suggestions and the rest of the catalogue stay in the
private repo. Whatever is published stays in the history even if it is deleted later, so
each new piece of data is decided before it is added.

The contact messages are not public: they are in neither the repo nor the build. They stay in
the database and are read when the owner opens the panel.

The pages ask search engines not to index them, but anyone with the address can see them.

---

## ⚙️ Configuration

| Setting | Where | Values |
|---|---|---|
| `embed` | Address of a page | `?embed=1` hides the menu; `?embed=0` undoes it |
| `lang`, `theme`, `mode`, `width` | Address of a page, with `embed` | `en` or `es`; `cool` or `warm`; `auto`, `light` or `dark`; `narrow` or `full`. They fix that frame only, without saving |
| Saved settings | The browser (`localStorage`) | The visitor's choices, per browser |
| `moilolon-lang`, `moilolon-theme` | Cookies of `.moilolon.com` | Language and mode shared with the other moilolon.com sites; they win over the saved settings |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_MOISES` | Secret and variable of the `telegram` environment | Only for the checks workflow, to report a failure on `main` on Telegram |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Vercel, or `.env.local` | Where the private panel reads; the other pages need neither |
| `AUTH_COOKIE_DOMAIN` | Vercel, Production only | `.moilolon.com`, so the session is the one of the other sites |
| `next dev` | Local use | The dashboards need the Next.js server to read `prices.json` (see Getting started) |

---

## 🚀 Getting started

You need Node.js 26. Install the dependencies and start the development server:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000/`. `npm run lint`, `npm test` and `npm run build` are the checks.

---

<div align="center">
<sub><a href="https://moilolon.com">moilolon.com</a> · <a href="https://github.com/moilolon">@moilolon</a></sub>
</div>
