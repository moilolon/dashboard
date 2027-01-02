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

A Next.js site with **dashboards that draw data from home**. An automation at
home (n8n, on the NAS) writes the prices in this repo, and the public dashboards read them
when they load.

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

🌐 Public: anyone with the address can open it. 🔒 Private: only I can, signed in.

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
| `src/app/` | The pages, their layout and the styles, with the light and dark themes |
| `src/lib/` | What the pages share (settings, menu, formats, charts, texts in English and Spanish), with its tests |
| `groceries/prices.json` | The price history that n8n writes |
| `.github/` | The automatic checks and releases, the Dependabot settings, the issue forms, how to contribute and the code owners |
| `assets/` | The screenshots of the interface, and the script that draws the cover, the icon and the social preview |
| `public/` | The site icon and `robots.txt` |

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

- **Publishing.** Vercel builds the site from `main` and serves it. Every commit is usually live in
  under a minute, including the ones n8n makes after each reading of the prices.
- **Dashboards.** Each one is a page of its own, with its own script.
- **Charts.** They are hand-written SVG, with no charting libraries to update.
- **Private panel.** Messages uses the sign-in of moilolon.com
  ([`@moilolon/auth`](https://github.com/moilolon/auth)). The database lets only the owner
  read the messages.
- **Settings.** You choose the language, the theme, light or dark mode, where the menu goes and the
  width. Your browser keeps them. The language and the mode are shared with the other
  moilolon.com sites.
- **Embedding.** Add `?embed=1` to show a dashboard inside another page, such as a Home
  Assistant view. The menu is hidden, and a link to a store opens in the whole window.

---

## 🔐 What is public

This repo and its site are **public**. They hold what each store already shows of an
article: its name, code, photo and prices. They also hold the name, unit and category it has
in my shopping catalogue. The rest of that catalogue, with the quantities and the
suggestions, stays in a private repo. What is published stays in the history, so each new
piece of data is decided before it is added.

The contact messages are not public. They are in neither the repo nor the build: they stay
in the database, and are read when the owner opens the panel.

The public pages ask search engines not to index them, but anyone with the address can
open them.

---

## ⚙️ Configuration

| Setting | Where | Values |
|---|---|---|
| `embed` | Address of a page | `?embed=1` hides the menu; `?embed=0` undoes it |
| `lang`, `theme`, `mode`, `width` | Address of a page, with `embed` | `lang`: `en` or `es`. `theme`: `cool` or `warm`. `mode`: `auto`, `light` or `dark`. `width`: `narrow` or `full`. Only for that frame, without saving |
| `allow_open_top_navigation` | The webpage card of Home Assistant | `true`, so that the links to the stores open from an embedded dashboard |
| Saved settings | The browser (`localStorage`) | The visitor's choices |
| `moilolon-lang`, `moilolon-theme` | Cookies of `.moilolon.com` | Language and light or dark mode, shared by all moilolon.com sites |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Vercel, or `.env.local` | Address and publishable key of the database that the private panel reads. The public pages need neither |
| `AUTH_COOKIE_DOMAIN` | Vercel, Production only | `.moilolon.com`, to share the session with the other sites |

---

## 🚀 Getting started

You need Node.js 26. Install the dependencies and start the development server:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000/`. The checks are `npm run lint`, `npm run build` and
`npm test`.

---

<div align="center">
<sub><a href="https://moilolon.com">moilolon.com</a> · <a href="https://github.com/moilolon">@moilolon</a></sub>
</div>
