# Build plan

How this repo gets built when a request is too large for one pull request: what each phase
delivers, what it leaves out, where its files live, how it is proven, and what has to be answered
first. This file describes the current plan only; when the plan changes, the text changes with
it. What is built is what `main` holds; this file is the plan for the rest.

## 1. Ground rules

1. Next.js pages (App Router, TypeScript) with hand-written SVG charts: no charting libraries.
   The public pages are made in the build, with no server code; a private page (today only
   `/p/messages`) hangs from `/p/` and is served per request, and its gate is `enterPanel` in the
   page itself, with the roles its entry has in `src/lib/private-menu.ts`. `src/proxy.ts`, on `/p/`
   alone, renews the session and also turns away whoever has none of those roles, with an empty body,
   so that nothing of the page is named. The page checks the session again and lets nobody in on the
   word of the proxy: `CLAUDE.md`, *Structure*, says what it does take from it.
   No public page, nor any file that one names, has the name, group, path or icon of a private entry,
   a text that only its page says, or the name of a role; a word of those may be there with another
   use (`ownerDocument`). What is served of a private page itself, and what it holds: `CLAUDE.md`,
   *Structure*, *Private panels hang from `/p/`*.
2. The repo is public and holds only what the stores already show (`CLAUDE.md`, *The data*).
3. No phase touches `groceries/prices.json`: who writes it is in `.claude/rules/git-workflow.md`,
   *This repo*, and what a change to its shape takes in `CLAUDE.md`, *Checks*.
4. Every text is in English and Spanish (`src/lib/strings.ts`; those of a private panel, in a file
   that only the server reads).
5. Git as `.claude/rules/git-workflow.md` says.

## 2. What the environment allows

A phase that finds one of these facts wrong, or a new one, corrects this list in its pull request.

- Vercel builds `main` (framework Next.js, fixed in `vercel.json`) and deploys a preview of every
  pull request. Hobby runs one build at a time (`CLAUDE.md`, *The data*, says what that means for
  n8n's commits).
- n8n commits the prices straight to `main` as the `moilolon-datos` app, once or twice most days and
  outside any review: a branch falls behind `main`'s data quickly, and since no phase touches that
  file nothing conflicts.
- Whatever writes the data lives outside this repo (an n8n workflow): a phase cannot change it.

## 3. Shape

Where everything is: `CLAUDE.md`, *Structure*. A phase that adds a dashboard adds what *Adding a
dashboard* lists there: its page, its script, and lines in shared files. Two such phases conflict
only in those lines and both are kept. The shared files a phase may have to rewrite are
`src/lib/settings.ts`, `src/lib/format.ts` and `src/app/globals.css`: what that takes is in
`.claude/rules/orchestration.md`, *A phase*.

## 4. How a phase is proven and merged

The roles, what a phase is and what waits for the owner are in `.claude/rules/orchestration.md`.
In this repo:

- **Checks:** the job `checks` (`CLAUDE.md`, *Checks*).
- **Proof:** the preview Vercel deploys for the pull request, opened in both languages, both
  themes (`cool`, `warm`) and in light and dark by whoever built it.
- **Waits for the owner:** nothing beyond the common rule.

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
