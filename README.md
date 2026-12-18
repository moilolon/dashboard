<div align="center">

# <img src="assets/icon.png" alt="" width="40" align="absmiddle"> Dashboards

**Dashboards of home data, served with Vercel**

[![Open the dashboards](https://img.shields.io/badge/Open%20the%20dashboards-dashboard.moilolon.com-1F6FEB?style=for-the-badge&logo=vercel&logoColor=white)](https://dashboard.moilolon.com/)

[![No build](https://img.shields.io/badge/HTML%20%C2%B7%20CSS%20%C2%B7%20JS-no%20build-E34F26?style=for-the-badge&logo=html5&logoColor=white)](#-how-it-works)
[![n8n](https://img.shields.io/badge/Data-n8n-EA4B71?style=for-the-badge&logo=n8n&logoColor=white)](https://n8n.io/)
[![Home Assistant](https://img.shields.io/badge/Source-Home%20Assistant-41BDF5?style=for-the-badge&logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)

<img src="assets/cover.png" alt="The name Dashboards beside a window with the groceries dashboard in its dark theme: figure tiles with the basket cost and its changes" width="820">

</div>

---

## ✨ What this is

A static site with **dashboards that draw data from home**. There is no server and no
build step: what is on `main` is the site. The data is not edited here by hand: n8n
writes it from the NAS at home, and each dashboard reads it when it loads.

| | Dashboard | What it shows |
|---|---|---|
| 🏠 | [**Summary**](https://dashboard.moilolon.com/) | A card per dashboard with its figures, and alerts of what has changed |
| 🛒 | [**Groceries**](https://dashboard.moilolon.com/groceries/) | What each product costs at Mercadona, Alcampo, Gadis and Eroski, which store is cheapest and how the prices change |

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

**Products.** A card per product, with its offer at Mercadona, Alcampo, Gadis and Eroski and which one is cheapest.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/products-dark.png">
  <img src="assets/screenshots/products-light.png" alt="The product list of the groceries dashboard: a grid of cards, each with the product photo, its cheapest price and its offers at each store compared" width="820">
</picture>
</p>

---

## 📦 What it includes

| Area | What it holds |
|---|---|
| `index.html` | The summary page: a card per dashboard and the alerts |
| `styles.css`, `common.js`, `i18n.js` | What every page shares: themes (light and dark), menu, settings, formats and charts, and every text in English and Spanish |
| `groceries/` | The groceries dashboard: its page, its script and `prices.json`, the price history that n8n writes |
| `.github/` | The checks workflow, the script that validates `prices.json`, the labeler, Dependabot and the code owners |
| `assets/` | `draw-images.ps1`, which draws the cover, the icon and the social preview; `screenshots.json` and `screenshots/`, the captures of the real interface |
| `robots.txt`, `favicon.svg` | Asks search engines not to index the site; the site icon |

---

## 🧭 How it works

```mermaid
flowchart LR
    HA["🏠 Home Assistant<br/>shopping list"]
    N8N["🔁 n8n<br/>on the NAS"]
    STORES["🏪 Mercadona · Alcampo<br/>Gadis · Eroski"]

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

- **Publishing.** Vercel serves `main` as it is. Every commit is live in a few seconds,
  including the ones n8n makes after each reading of the prices (`Prices: N changes`).
- **One dashboard per folder**, with its page, its script and its data file. The charts
  are hand-written SVG: no libraries to update.
- **Settings** (language, theme, light or dark, menu, width) are saved in each visitor's
  browser. Language and mode are shared with the other moilolon.com sites through two
  cookies of the domain.
- **Embedding.** `?embed=1` hides the menu, to show a dashboard inside another page such
  as a Home Assistant view; the same address can fix its language and mode.

---

## 🔐 What is public

This repo and its site are **public**, so only what each store already shows of an
article gets here: its name, code, photo and prices, with its name, unit and category in
the catalogue. The quantities, the suggestions and the rest of the catalogue stay in the
private repo. Whatever is published stays in the history even if it is deleted later, so
each new piece of data is decided before it is added.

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
| A web server | Local use | The browser cannot read the JSON files from `file://` (see Getting started) |

---

## 🚀 Getting started

The browser needs a server to read the JSON files:

```bash
python -m http.server 8765
```

Then open `http://localhost:8765/`.

---

<div align="center">
<sub><a href="https://moilolon.com">moilolon.com</a> · <a href="https://github.com/moilolon">@moilolon</a></sub>
</div>
