# Build plan

How this repo gets built when a request is too large for one pull request: what each phase
delivers, what it leaves out, where its files live, how it is proven, and what has to be answered
first. This file describes the current plan only; when the plan changes, the text changes with
it. What is built is what `main` holds; this file is the plan for the rest.

## 1. Ground rules

1. Static pages with hand-written SVG charts: no libraries and no build.
2. The repo is public and holds only what the stores already show (`CLAUDE.md`, *The data*).
3. `groceries/prices.json` is written by n8n, never by hand and never by a phase. A change to its
   shape changes the validator in the same pull request.
4. Every text is in English and Spanish (`i18n.js`).
5. Git as `.claude/rules/git-workflow.md` says.

## 2. What the environment allows

A phase that finds one of these facts wrong, or a new one, corrects this list in its pull request.

- Vercel serves `main` as it is and deploys a preview of every pull request.
- n8n commits the prices straight to `main` as the `moilolon-datos` app, several times a day and
  outside any review: a branch falls behind `main`'s data quickly, and since no phase touches that
  file nothing conflicts.
- Whatever writes the data lives outside this repo (an n8n workflow): a phase cannot change it.

## 3. Shape

Where everything is: `CLAUDE.md`, *Structure*. A phase that adds a dashboard adds its folder, and
lines in shared files: its entry in `MENU` (`common.js`), its texts (`i18n.js`), its card
(`index.html`) and its row in the README table. Two such phases conflict only in those lines and
both are kept. A phase that rewrites `common.js` or `styles.css` says so in its **Files** and runs
alone.

## 4. How a phase is proven and merged

The roles, what a phase is and what waits for the owner are in `.claude/rules/orchestration.md`.
In this repo:

- **Checks:** the job `checks` (`CLAUDE.md`, *Checks*).
- **Proof:** the preview Vercel deploys for the pull request, opened in both languages, both
  themes (`cool`, `warm`) and in light and dark by whoever built it.
- **Waits for the owner**, beyond the common rule: a change to the shape of the data, since its
  writer has to change with it.

## 5. Spikes

A spike delivers yes or no with the proof, and what changes if the answer is no. Spike code is
thrown away; an answered spike moves to the second table with what follows from it.

### Open

| Id | Question | Before | If no |
| --- | --- | --- | --- |

None is open.

### Answered

| Id | Question | Answer | What follows |
| --- | --- | --- | --- |

None yet.

## 6. Phases

No phase is planned. A request too large for one pull request becomes phases here first.

## 7. Task graph

No task is planned. A plan's phases go here as a graph, with the waves that run in parallel and
what each one waits for from the owner.
