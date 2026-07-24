# SWuR Jeopardy

A local-first retrieval-practice app for the SWuR flashcard deck. It generates Jeopardy-style study boards that balance unseen material, weak cards, recency, core priority, and variety. There is no backend and all progress remains in the browser.

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. For a production build:

```bash
npm run build
npm run preview
```

Run the unit tests with `npm test`.

## GitHub Pages

Pushes to `main` run the test suite, build the app, and deploy `dist` to GitHub Pages. The production build uses `/swur-jeopardy-web/` as its base path; local development continues to use `/`.

## Windows Start Menu shortcut

Install a **SWuR Jeopardy** shortcut, following the same pattern as Dashy:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install_swur_shortcut.ps1
```

You can then launch it from Start or Windows Search. The launcher starts the
local server and opens the app. If the server is already running, it simply
opens the existing app without starting another process.

## Features

- Weighted 5 × 5 standard, focused, weak-area, and core-only grids
- Balanced, weakness-weighted, or least-attempted focus sessions restricted to chosen main sections
- Immediate review of cards missed in the last completed grid
- Review boards drawn from every unique card ever marked incorrect
- Reveal-first self-grading with keyboard shortcuts
- Persistent active sessions and attempt history using IndexedDB/Dexie
- Overall and section-level accuracy and coverage statistics
- Searchable card browser with main-section and subsection filters, per-card mastery, and direct card attempts
- Progress backup, restore, and confirmed reset actions
- Validated manual JSONL deck import that preserves matching progress
- Responsive, keyboard-accessible interface

## Local data and deck import

The initial deck is loaded automatically from `public/SWuR_Flashcards_FINAL.jsonl`. Each non-empty line must be a JSON object with a unique `id` and all fields described in the project brief. A replacement deck can be loaded from Settings and remains active after reload; Settings can also restore the bundled SWuR deck.

Decks, attempts, sessions, and preferences are stored only in that browser's IndexedDB. Existing attempts remain linked by stable card ID when decks change. Progress export/import transfers attempts, sessions, and preferences without replacing the active deck, so import the matching JSONL deck separately when moving custom-deck progress to another browser.

## Selection algorithm

The generator first selects five eligible sections without replacement. Section weights combine smoothed accuracy, coverage, review recency, and a penalty for appearing in the last grid. It then selects five unique cards per section using unseen status, smoothed card accuracy, incorrect streak, review recency, priority, and a strong previous-grid penalty. Roughly 25% of columns use broad exploration weighting. The random source is injectable, allowing deterministic seeded tests.

When a focused selection contains fewer than five distinct subsections, the
generator fills remaining columns with additional non-overlapping sets from
subsections that contain enough cards. Cards are never repeated within a grid.
In least-attempted mode, these extra columns go first to the subsection with
the lowest ratio of unique attempted cards to available cards; randomness only
breaks ties after comparing total attempts per available card as a secondary
measure.

Within each selected subsection, least-attempted cards use an inverse-square
attempt-frequency weight. A card attempted half as often therefore receives
roughly four times the base selection weight. Weakness is a small tie-breaker,
while cards from the immediately previous grid receive a repetition penalty.

Accuracy uses a neutral prior:

```text
smoothedAccuracy = (correct + 2) / (attempts + 4)
```

All correctness is stored as immutable attempt events; statistics and mastery labels are derived from those events.
