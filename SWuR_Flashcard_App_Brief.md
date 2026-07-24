# SWuR Flashcard Grid App — Build Brief

## 1. Goal

Build a small local-first web app for learning the SWuR flashcard set.

The core interaction should feel loosely inspired by a Jeopardy board:

- show a grid with **5 columns**
- each column represents a **section or subsection**
- each column contains **5 cards/questions**
- clicking a tile opens the question
- the user reveals the answer
- the user marks the card as:
  - **Correct**
  - **Incorrect**
- completed tiles remain visibly marked
- once the grid is complete, the user can generate a new grid

There is no money or scoring ladder. The purpose is repeated retrieval practice and weakness-focused revision.

---

## 2. Recommended implementation

Use:

- **React**
- **TypeScript**
- **Vite**
- **CSS modules or plain CSS**
- **IndexedDB**, preferably through **Dexie**, for local persistence
- no backend
- no authentication
- no cloud dependency

The app should run locally with:

```bash
npm install
npm run dev
```

Also provide:

```bash
npm run build
npm run preview
```

The flashcard source file is JSONL and should be imported into the app.

Recommended project structure:

```text
src/
  components/
  pages/
  data/
  db/
  logic/
  types/
  styles/
public/
  SWuR_Flashcards_FINAL.jsonl
```

The app should work entirely in the browser.

---

## 3. Flashcard data

Each card has fields similar to:

```json
{
  "id": "swur-001",
  "section": "4.3",
  "chapter": "§ 4 III. Befristung",
  "source": "Folien Sportarbeitsrecht – Befristung",
  "type": "norm",
  "priority": "core",
  "front": "Welche Voraussetzungen ...?",
  "back": " ... ",
  "tags": ["Befristung", "core"],
  "difficulty": 2
}
```

Important fields:

- `id`: unique card identifier
- `section`: e.g. `4`, `4.1`, `4.2`
- `chapter`: display label
- `type`: e.g. `definition`, `norm`, `fall`, `schema`
- `priority`: `core` or `detail`
- `front`: question
- `back`: answer
- `tags`: topic labels
- `difficulty`: existing static difficulty estimate

The app must preserve these fields.

---

## 4. Core user flow

### Start screen

Show:

- app title
- overall accuracy
- number of answered cards
- current streak or recent-session summary
- button: **Start New Grid**
- button: **Statistics**
- button: **Card Browser**
- optional filters before starting:
  - all cards
  - core only
  - core + detail
  - chosen sections
  - weak areas only

### Grid screen

Default grid:

- 5 columns
- 5 cards per column
- 25 cards total

Each column should have:

- section/subsection heading
- short chapter label
- 5 clickable tiles

Tile states:

- unanswered
- correct
- incorrect

After a tile is completed, keep it visible but visually marked.

At the top or side show:

- progress, e.g. `13 / 25 completed`
- correct count
- incorrect count
- current grid accuracy
- button to leave grid
- button to regenerate only after confirmation

### Card interaction

Clicking a tile opens a modal or focused card view.

Flow:

1. show question only
2. button: **Reveal Answer**
3. show answer
4. buttons:
   - **Correct**
   - **Incorrect**
5. optional:
   - keyboard shortcuts
   - `Space` = reveal
   - `1` or `Y` = correct
   - `2` or `N` = incorrect
   - `Esc` = close

Do not mark a card before the answer has been revealed.

### Grid completion

When all 25 cards are answered, show:

- total correct
- total incorrect
- grid accuracy
- strongest section in the grid
- weakest section in the grid
- newly identified weak cards
- button: **Generate New Grid**
- button: **Review Incorrect Cards**
- button: **View Statistics**

---

## 5. Statistics

Track statistics persistently.

### Overall statistics

Show:

- total attempts
- total correct
- total incorrect
- overall accuracy
- unique cards seen
- percentage of deck seen
- number of grids completed
- recent accuracy, for example last 25 and last 100 attempts
- current correct streak
- best correct streak

### By main section

Aggregate cards into main sections:

- `1`
- `2`
- `3`
- `4`
- `5`
- `6`
- `7`
- `8`

For a card with section `4.3`, the main section is `4`.

Show per main section:

- attempts
- correct
- incorrect
- accuracy
- unique cards seen
- deck coverage
- average recent performance

### By subsection

Show the same metrics for subsections such as:

- `3.6`
- `4.3`
- `5.2`
- `7.2`
- `8.3`

### By individual card

Track:

- total attempts
- correct attempts
- incorrect attempts
- accuracy
- consecutive correct count
- consecutive incorrect count
- last reviewed timestamp
- first reviewed timestamp
- recent result history
- current weakness score
- current mastery state

Suggested mastery labels:

- unseen
- weak
- learning
- reliable
- mastered

### Statistics UI

Include:

- sortable table
- section and subsection filters
- accuracy bars
- coverage bars
- weakest areas panel
- strongest areas panel
- most-missed cards
- cards not seen recently

Do not require charts for the MVP, but simple bar charts are welcome.

---

## 6. Persistent data model

Use IndexedDB.

Suggested tables:

```ts
cards
attempts
cardStats
sessions
settings
```

### Card

```ts
type Flashcard = {
  id: string;
  section: string;
  chapter: string;
  source: string;
  type: string;
  priority: "core" | "detail";
  front: string;
  back: string;
  tags: string[];
  difficulty: number;
};
```

### Attempt

```ts
type Attempt = {
  id?: number;
  cardId: string;
  sessionId: string;
  correct: boolean;
  answeredAt: string;
  mainSection: string;
  subsection: string;
};
```

### Session

```ts
type StudySession = {
  id: string;
  createdAt: string;
  completedAt?: string;
  cardIds: string[];
  answers: Record<string, boolean>;
  selectionMode: string;
};
```

### Card statistics

These may either be stored or derived:

```ts
type CardStats = {
  cardId: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracy: number;
  consecutiveCorrect: number;
  consecutiveIncorrect: number;
  lastReviewedAt?: string;
  weaknessScore: number;
  mastery: "unseen" | "weak" | "learning" | "reliable" | "mastered";
};
```

---

## 7. Grid generation

The grid should not be fully random.

It should be weighted toward weaknesses while still providing variety.

### Column selection

Default:

- choose 5 distinct subsections
- prefer subsections with lower accuracy
- also include unseen or under-seen subsections
- avoid showing exactly the same 5 subsections in consecutive grids
- maintain some random exploration

Suggested subsection weight:

```text
subsectionWeight =
  1.0
  + weaknessComponent
  + unseenComponent
  + recencyComponent
```

Example:

```text
weaknessComponent = 1 - subsectionAccuracy
unseenComponent = 0.5 if coverage is low
recencyComponent = up to 0.4 if not reviewed recently
```

Use smoothing so that a subsection with only one incorrect answer is not treated as definitively weak.

Suggested smoothed accuracy:

```text
smoothedAccuracy = (correct + 2) / (attempts + 4)
```

This gives each subsection a neutral prior of 50%.

### Card selection within each column

Choose 5 cards from the selected subsection.

Card weight should consider:

- unseen cards
- low card accuracy
- recent incorrect answers
- consecutive incorrect answers
- time since last review
- priority
- repetition avoidance

Suggested base weighting:

```text
weight = 1
```

Add:

```text
+ 2.0 if unseen
+ 2.5 * (1 - smoothedCardAccuracy)
+ 0.75 per consecutive incorrect answer, capped
+ recency bonus for cards not seen recently
+ 0.35 if priority is core
```

Subtract:

```text
- strong penalty if card appeared in the immediately previous grid
- smaller penalty if card appeared in one of the previous 3 grids
```

Do not completely exclude mastered cards. Give them a low probability so knowledge is periodically maintained.

### Exploration vs exploitation

Use roughly:

- 75% weakness-weighted selection
- 25% broader random selection

This prevents the app from becoming repetitive and ensures deck coverage.

### Initial use

When there is little or no performance history:

- prioritize core cards
- spread cards across multiple sections
- favor unseen cards
- avoid repeated cards
- gradually introduce detail cards

---

## 8. Core/detail handling

Provide a setting:

- Core only
- Mostly core
- Core and detail equally

Suggested default:

- 75% core
- 25% detail

In weak-area mode, priority should matter less than demonstrated weakness.

A weak detail card may be shown more often than a mastered core card.

---

## 9. Section hierarchy

Interpret section values as follows:

```ts
function getMainSection(section: string): string {
  return section.split(".")[0];
}
```

Examples:

- `4.3` → main section `4`
- `7.2` → main section `7`
- `8` → main section `8`

Cards with a whole-section value such as `5`, `6`, `7`, or `8` are chapter-wide cards.

They may either:

- appear in a special chapter-wide column, or
- be grouped into their main section

For the MVP, group them into their main section but label them as `Chapter-wide`.

---

## 10. Card browser

Include a searchable card browser.

Features:

- search question and answer text
- filter by:
  - main section
  - subsection
  - core/detail
  - card type
  - tags
  - mastery
- sort by:
  - weakest
  - strongest
  - most attempted
  - least attempted
  - longest since review
  - card ID

Each card row should show:

- ID
- section
- question
- priority
- attempts
- accuracy
- mastery

Clicking a card should open the full card and its history.

---

## 11. Review modes

MVP should include:

### Standard Grid

Five subsections, five cards each.

### Weak Areas

Use only the weakest sections, subsections and cards.

### Incorrect From Last Grid

Immediately repeat only cards marked incorrect in the previous grid.

### Core Sprint

Core cards only.

Later optional modes:

- one-section drill
- one-subsection drill
- norm cards only
- cases only
- definitions only
- timed mode
- endless mode

---

## 12. UX and visual design

Style should be clean, compact and slightly game-like without looking childish.

Suggested visual direction:

- dark navy or charcoal background
- bright section headers
- strong tile borders
- green for correct
- red for incorrect
- muted neutral for unanswered
- responsive layout
- usable on laptop and tablet
- mobile support is desirable but not the primary target

The grid should remain readable without horizontal scrolling on a normal laptop screen.

Accessibility:

- good contrast
- keyboard navigation
- visible focus states
- buttons should have text labels, not color alone
- semantic HTML
- screen-reader labels for controls

---

## 13. Import and reset

The app should load the supplied JSONL deck.

Provide:

- automatic initial import from `/public/SWuR_Flashcards_FINAL.jsonl`
- optional manual JSONL import
- validate required fields
- reject duplicate IDs
- display useful import errors
- preserve statistics when the same cards are re-imported
- add newly introduced cards without deleting existing stats

Provide settings actions:

- export all progress as JSON
- import saved progress
- reset progress
- reset only session history
- reload card deck

Reset actions must require confirmation.

---

## 14. Deterministic testing

Make the random selection logic injectable with a seeded random function.

This is important so the weighting algorithm can be unit-tested.

Create tests for:

- JSONL parsing
- duplicate-ID detection
- main-section extraction
- smoothed accuracy
- weakness scoring
- weighted random selection
- no duplicate card in one grid
- five distinct subsection columns where possible
- previous-grid repetition penalty
- persistence and reload

Use:

- Vitest
- React Testing Library

---

## 15. MVP acceptance criteria

The MVP is complete when:

1. The app loads the full JSONL deck.
2. A user can generate a 5 × 5 grid.
3. The grid contains 5 subsection columns with 5 unique cards each where the deck permits.
4. A user can open a card, reveal the answer, and mark it correct or incorrect.
5. The grid visibly tracks completed cards.
6. A completed grid produces a result summary.
7. Attempts persist after page refresh.
8. Statistics are available overall, by main section, by subsection and by card.
9. Grid selection is weighted toward weak and unseen material.
10. Recently shown cards are less likely to repeat immediately.
11. Core/detail filtering works.
12. Incorrect cards from the last grid can be reviewed.
13. Progress can be exported and imported.
14. The app runs locally without a backend.

---

## 16. Suggested implementation order

### Phase 1

- scaffold React + TypeScript + Vite
- define types
- parse JSONL
- load and validate deck
- create IndexedDB schema

### Phase 2

- implement grid-generation logic
- create grid UI
- create card modal
- record correct/incorrect attempts

### Phase 3

- calculate aggregate statistics
- build statistics page
- add weak-area weighting

### Phase 4

- add browser, filters and review modes
- add import/export/reset
- add tests

### Phase 5

- polish layout
- add keyboard shortcuts
- improve responsive design
- add optional animations

---

## 17. Important implementation rules

- Do not mutate the original card content.
- Use card IDs as the stable key for all progress.
- Do not store correctness directly on the card object.
- Store every attempt as an event.
- Derive or update statistics from attempt history.
- Never show the same card twice in one grid.
- Avoid repeating the same grid.
- Do not make selection purely random.
- Do not make selection purely weakness-based.
- Keep all data local.
- Keep the code modular so the selection algorithm can be changed later.
- Prefer a functional MVP over excessive visual complexity.

---

## 18. Optional later features

Do not block the MVP on these:

- spaced-repetition due dates
- confidence rating from 1–4
- XP and levels
- achievements
- daily goals
- streak calendar
- sound effects
- animated board completion
- multiple user profiles
- installable PWA
- desktop packaging with Tauri
- automatic cloud backup
- AI-generated explanations

---

## 19. Deliverables

Codex should produce:

- complete project source
- `README.md`
- installation and run instructions
- deck import instructions
- description of the weighting algorithm
- tests
- sample screenshots if practical
- no backend requirement
- no proprietary external service dependency

The supplied SWuR JSONL flashcard file should be placed in the public directory and used as the initial deck.
