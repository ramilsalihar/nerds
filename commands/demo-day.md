# Demo Day — Plan

Status: **All phases built** (schema, admin CRUD, public board + QR, guest likes, jury criteria + judges + score entry, results page, leaderboard bonus + award badges, podium reveal, polish), plus **On stage** tracking. This doc is the plan we implement from, phase by phase.

## 1. Goal

Run a demo day inside the app:

1. **Presenter board.** A public board of who presents. Each card shows the student's photo, name, and the project they present, in running order.
2. **Viewer's choice.** Viewers scan a QR code, type their name (no account), and like the projects they enjoyed. The project with the most likes wins Viewer's Choice.
3. **Jury scores and ranking.** Judges score each presenter on weighted criteria, admins enter the scores, and the app ranks the presenters.
4. **Podium reveal.** A full-screen, game-show style podium that reveals jury 3rd, 2nd and 1st, then Viewer's Choice.
5. **Leaderboard bonus.** Jury top 3 and Viewer's Choice earn bonus points on the main project leaderboard.

## 2. Terms

| Term | Meaning |
|---|---|
| **Demo Day** | One event: title, date, status. There can be several (one per cohort or term). |
| **Presenter** | One slot on a demo day: a project, the student(s) presenting it, and a running-order position. |
| **Viewer** | An audience member without an account. Identified by the name they type and a token stored in their browser. |
| **Demo-day like** | A viewer's like on one presenter. One like per viewer per presenter, at most 3 per viewer (configurable). |
| **Criterion** | One thing the jury judges, e.g. Pitch or Product, with a weight. Defined per demo day. |
| **Judge** | A named jury member for one demo day. No account; an admin types in their scores. |
| **Jury score** | A presenter's final jury result: weighted criteria scores, averaged across judges, on a 0–100 scale. |
| **Demo-day ranking** | Presenters ordered by jury score. |
| **Viewer's Choice** | The presenter with the most demo-day likes. A separate award. |
| **Award** | A demo-day result that earns bonus points on the main leaderboard: jury 1st, 2nd, 3rd and Viewer's Choice. |
| **Podium reveal** | The animated reveal on the projector: jury 3rd, 2nd, 1st, then Viewer's Choice. |

Two separate results, never mixed:

- **Jury ranking** comes only from jury scores. Viewer likes do not count toward it.
- **Viewer's Choice** comes only from demo-day likes.

Demo-day likes are separate from regular project likes (`Like` / `Project.likeCount`). The main leaderboard changes only through **awards**, once results are published (section 9).

## 3. Lifecycle

A demo day moves through one status field. Admin changes it by hand.

```
draft ──► published ──► voting_open ──► voting_closed ──► results_published
```

"Voting" below means viewer likes.

| Status | Board visible | Voting | Jury scores editable | Results visible |
|---|---|---|---|---|
| `draft` | admin only | no | yes | no |
| `published` | public | no | yes | no |
| `voting_open` | public | **yes** | yes | no |
| `voting_closed` | public | no | yes | admin only |
| `results_published` | public | no | no (locked) | **public** |

Criteria and judges can be edited only before `voting_closed`, so scores already entered keep their meaning.

Moving to `results_published` creates the awards. An admin can move back to `voting_closed` (to fix a mistake), which deletes the awards; publishing again recreates them.

## 4. Data model (Prisma)

New migration, e.g. `2026xxxx_add_demo_day`.

```prisma
enum DemoDayStatus {
  draft
  published
  voting_open
  voting_closed
  results_published
}

model DemoDay {
  id          String        @id @default(cuid())
  title       String
  date        DateTime
  location    String?
  description String?
  status      DemoDayStatus @default(draft)
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt

  // Short code printed in the QR link. Stops people outside the room from voting
  // without knowing the link. Admin can regenerate it.
  joinCode   String        @unique
  maxLikesPerViewer Int    @default(3)

  presenters DemoDayPresenter[]
  viewers    DemoDayViewer[]
  criteria   DemoDayCriterion[]
  judges     DemoDayJudge[]
  awards     DemoDayAward[]
}

// One slot on the board. A project presents at most once per demo day.
model DemoDayPresenter {
  id        String  @id @default(cuid())
  demoDayId String
  demoDay   DemoDay @relation(fields: [demoDayId], references: [id], onDelete: Cascade)
  projectId String
  project   Project @relation(fields: [projectId], references: [id])
  position  Int                 // running order, 1-based
  // Optional override; defaults to the project owner's avatar.
  photoUrl  String?
  pitchNote String?             // one-line tagline shown on the board

  students DemoDayPresenterStudent[]
  likes    DemoDayLike[]
  scores   DemoDayScore[]

  @@unique([demoDayId, projectId])
  @@unique([demoDayId, position])
}

// Students on stage for a slot. Usually the project owner; teams can add more.
model DemoDayPresenterStudent {
  presenterId String
  presenter   DemoDayPresenter @relation(fields: [presenterId], references: [id], onDelete: Cascade)
  studentId   String
  student     User             @relation(fields: [studentId], references: [id])

  @@id([presenterId, studentId])
}

// A guest in the audience. No account: they type a name, the server returns a
// random token, and the browser keeps it in localStorage for this demo day.
model DemoDayViewer {
  id        String   @id @default(cuid())
  demoDayId String
  demoDay   DemoDay  @relation(fields: [demoDayId], references: [id], onDelete: Cascade)
  name      String              // 1–40 chars, trimmed
  tokenHash String   @unique    // sha256 of the token; the raw token lives only in the browser
  createdAt DateTime @default(now())

  likes DemoDayLike[]
}

// A viewer's like on a presenter. One per viewer per presenter; can be removed
// while voting is open. Separate from the regular project Like table.
model DemoDayLike {
  id          String           @id @default(cuid())
  viewerId    String
  viewer      DemoDayViewer    @relation(fields: [viewerId], references: [id], onDelete: Cascade)
  presenterId String
  presenter   DemoDayPresenter @relation(fields: [presenterId], references: [id], onDelete: Cascade)
  createdAt   DateTime         @default(now())

  @@unique([viewerId, presenterId])
}

// What the jury judges. New demo days are seeded with defaults (section 7).
model DemoDayCriterion {
  id        String  @id @default(cuid())
  demoDayId String
  demoDay   DemoDay @relation(fields: [demoDayId], references: [id], onDelete: Cascade)
  name      String              // e.g. "Pitch"
  description String?           // what judges should look for
  weight    Int                 // percent; all criteria of a demo day sum to 100
  maxScore  Int     @default(10) // judges score 0..maxScore
  position  Int                 // column order in the grid

  scores DemoDayScore[]

  @@unique([demoDayId, name])
}

// A jury member. No account; admins enter scores on their behalf.
model DemoDayJudge {
  id        String  @id @default(cuid())
  demoDayId String
  demoDay   DemoDay @relation(fields: [demoDayId], references: [id], onDelete: Cascade)
  name      String

  scores DemoDayScore[]

  @@unique([demoDayId, name])
}

// One cell: one judge's score for one presenter on one criterion.
model DemoDayScore {
  id          String           @id @default(cuid())
  presenterId String
  presenter   DemoDayPresenter @relation(fields: [presenterId], references: [id], onDelete: Cascade)
  judgeId     String
  judge       DemoDayJudge     @relation(fields: [judgeId], references: [id], onDelete: Cascade)
  criterionId String
  criterion   DemoDayCriterion @relation(fields: [criterionId], references: [id], onDelete: Cascade)
  value       Decimal          @db.Decimal(5, 2)   // 0..criterion.maxScore
  note        String?
  enteredById String           // admin who typed it in
  createdAt   DateTime         @default(now())
  updatedAt   DateTime         @updatedAt

  @@unique([presenterId, judgeId, criterionId])
}

enum DemoDayAwardKind {
  jury_first
  jury_second
  jury_third
  viewers_choice
}

// Snapshot written when results are published. The main leaderboard reads
// these instead of recomputing demo-day results on every request.
model DemoDayAward {
  id        String           @id @default(cuid())
  demoDayId String
  demoDay   DemoDay          @relation(fields: [demoDayId], references: [id], onDelete: Cascade)
  projectId String
  project   Project          @relation(fields: [projectId], references: [id])
  kind      DemoDayAwardKind
  points    Int              // bonus copied from the constants at publish time
  createdAt DateTime         @default(now())

  @@unique([demoDayId, kind, projectId])   // ties: several projects can share a kind
}
```

Back-relations to add: `Project.demoDayPresenters`, `Project.demoDayAwards`, `User.demoDayPresentations`.

**Photos.** The board uses `presenter.photoUrl ?? owner.avatarUrl`, with an initials fallback. Uploads reuse the existing `uploads` module. Students already set `avatarUrl` on their profile, so most presenters need no extra step.

## 5. Feature 1 — Presenter board

**Public page:** `/demo-day/:id` (and `/demo-day` → the latest published demo day).

- Header: title, date, location, status badge.
- Grid of presenter cards in `position` order: large photo, student name(s), project title, pitch note, running-order number.
- Card links to the existing project page (`/projects/:id`) and student page (`/students/:id`).
- Layout must read well on a projector (big type, works full screen) and on a phone.
- The join code is returned only to admins, so the QR appears on the board only when an admin is signed in (the projector laptop). Anyone opening the public board from home sees no code.
- While `voting_open`, the board shows a large QR code that opens the like page (`/demo-day/:id/like?code=<joinCode>`), plus the link in text for people who can't scan.

**Admin page:** `/admin/demo-days` (list) and `/admin/demo-days/:id` (edit).

- Create and edit the event (title, date, location, description).
- Add a presenter: pick a project (search existing projects). Its owner is added as presenter student automatically. Admin can add or remove extra students.
- Reorder presenters (drag, or up and down buttons). Saves `position`.
- Optional photo override and pitch note per presenter.
- Status control with a confirmation step for each transition.
- Show and regenerate the join code. Open a full-screen QR view for the projector.

### On stage (who is presenting now)

`DemoDay.currentPresenterId` points at the presenter pitching right now (null before the first pitch and after the last). Removing that presenter clears it (`ON DELETE SET NULL`); publishing results clears it too.

- **Admin:** an "On stage" row on the Event status card: current team, "Up next", **← Prev**, **Next →** (or **Start with #1** / **Finish pitches**), and a dropdown to jump to any team if the order changes. `PUT /demo-days/:id/current-presenter { presenterId | null }`, admin only, refused once results are published.
- **Board:** a "Now presenting" spotlight above the grid (photo, title, students, pitch note, up next). The card on stage gets a ring and an "On stage" tag; the next card gets "Up next". The board polls every 5 s (paused while the tab is hidden), so a projector follows along without a reload.
- **Like page:** the team on stage is pinned to the top with an "On stage now" label, so liking them mid-pitch is one tap. It refreshes on its existing 10 s poll.
- **Scores tab:** the team on stage is highlighted and scrolled into view.

## 6. Feature 2 — Viewer's Choice (guest likes)

**Flow:**

1. Viewer scans the QR code on the screen. It opens `/demo-day/:id/like?code=<joinCode>`.
2. First visit: a single field, **"Your name"**, and a **Join** button. No account, no email, no password.
3. The server creates a `DemoDayViewer` and returns a random token. The browser saves it in `localStorage` under a per-demo-day key and sends it as a header (`X-Viewer-Token`) on later requests. Reloading the page or rescanning keeps the same viewer.
4. Viewer sees every presenter card with a **heart** button. Tap to like, tap again to remove.
5. Header shows "Hi, <name>" and "2 of 3 likes left". When all 3 are used, the remaining hearts are dimmed with a hint: "Remove a like to pick another project."

**Rules (enforced server-side):**

- Joining needs a valid `joinCode` for that demo day. Liking needs a valid viewer token for that demo day.
- Likes can be added or removed only while status is `voting_open`. Outside that, the page shows "Voting opens soon" or "Voting closed" and hearts are disabled.
- One like per viewer per presenter (unique index).
- At most `maxLikesPerViewer` likes per viewer (default 3, admin can change it per demo day before voting opens). Check the count and insert in one transaction so two fast taps can't go over the cap.

**Why a cap of 3.** With unlimited likes, most viewers like almost everything, so counts bunch together and the winner is whoever brought the most friends. With a single vote, viewers feel forced to pick between a friend and the project they thought was best. Three keeps each like a real choice and spreads the counts out.
- The presenter must belong to the demo day.
- Name: trimmed, 1–40 characters, basic profanity filter optional. The name is shown to admins only, never on the public screen.
- Rate-limit join and like endpoints per IP (e.g. `@nestjs/throttler`).
- Live like counts are hidden from viewers until results, so the race stays a surprise for the podium.

**Known weakness.** Someone can join again from a private tab or another phone and like twice. That's accepted for an audience award. Admins can see the viewer list with names and delete obvious spam viewers (their likes go with them via cascade).

**Winner:** the presenter with the most demo-day likes. Ties: both share the place.

These likes do **not** feed the jury ranking or the main project `likeCount`. Only the Viewer's Choice *award* reaches the main leaderboard, as a fixed bonus (section 9).

## 7. Feature 3 — Jury criteria, scores and ranking

### Criteria

Each demo day has its own criteria. A new demo day is seeded with these defaults, and an admin can rename, add, remove or reweight them until the first score is entered (or results are published). Once any score exists the criteria lock, so every score is against the same scale; clearing every score unlocks them:

| Criterion | Weight | What judges look for |
|---|---|---|
| Problem & idea | 20% | Real problem, clear audience, original angle |
| Product & demo | 30% | Working product, quality of the live demo, UX |
| Technical execution | 20% | Architecture, difficulty, code quality |
| Traction | 15% | Users, revenue, feedback, growth |
| Pitch | 15% | Clarity, storytelling, handling questions |

- Each criterion is scored 0–10 (`maxScore`, editable per criterion, whole number 1–100). Up to 10 criteria; names must be unique.
- Weights must add up to 100. The editor shows the running total and blocks saving otherwise.
- The description is shown to judges in the grid, so everyone scores against the same meaning.

### Judges

- Admin adds judges by name on the **Jury** tab (e.g. "Aisha K.", "Judge 2"). Judges don't log in.
- Admin types each judge's scores in. Typically the judge fills a paper or shared sheet during the pitch, and the admin enters it.
- Judge names are unique per demo day. Judges can be added, renamed or removed until results are published; removing a judge deletes their scores.

### Score entry

**Admin page:** a **Scores** tab on `/admin/demo-days/:id`.

- Pick a judge at the top (dropdown, since the jury can be large). The grid shows rows = presenters (in running order), columns = criteria, plus a computed **Total /100** column for that judge.
- Each cell takes 0..maxScore, step 0.5. Autosaves when the cell loses focus (Enter also saves, Esc reverts). A comma decimal (`8,5`) is accepted. Clearing a cell deletes that score. Invalid values are rejected inline.
- A progress line per judge: "12 of 15 presenters fully scored". The Total stays "—" until every criterion has a score.
- Optional note per judge per presenter — not built in Phase 4; add later if judges ask for it.
- On phones the grid scrolls sideways with the presenter column pinned.
- Locked once status is `results_published`.

### Ranking formula

For each presenter:

1. For each criterion, average the values of the judges who scored it.
2. `juryScore = Σ (criterionAverage / maxScore) × weight` → a number from 0 to 100, rounded to 1 decimal.

Averaging per criterion (not per judge) means one missing cell doesn't wipe out a judge's other scores. A presenter with any missing cells gets an **incomplete** badge in the admin view, so the admin can chase the missing score before publishing.

- Rank by `juryScore` descending. Ties share a rank (1, 2, 2, 4).
- A presenter with no scores at all is "not scored" and listed at the bottom.
- Computed on read, like the existing `withRanking`. Nothing is stored until publish (awards, section 9).
- Publishing is blocked while any presenter is incomplete, unless the admin confirms "Publish anyway". The API answers `409 "N presenters are missing jury scores."`; the editor asks, then resends `PATCH /status { status: "results_published", force: true }`.
- "Incomplete" means at least one judge × criterion cell is empty. With no judges, every presenter counts as incomplete.
- A criterion nobody scored counts as 0 in the total (the presenter still ranks, and is flagged incomplete).
- Pure functions in `backend/src/demo-days/demo-day.results.ts` (`rankJury`, `rankLikes`, `juryPodium`, `viewersChoiceWinners`), unit-tested.

### Results page

`/demo-day/:id/results` (public once `results_published`, admin any time).

- Static podium (jury top 3) plus a Viewer's Choice card, then the full ranked table: rank, photo, student, project, jury score.
- Each row expands to show the per-criterion averages (e.g. Product 8.4/10).
- Viewer's Choice section: like counts for every presenter.
- Admins also see per-judge scores and "N missing" / "Not scored" badges, plus a preview banner before publishing. The public sees only criterion averages and totals.
- Linked from the board ("See the results →" once published; "Results" for admins) and from the admin editor ("Preview results →").

## 8. Feature 4 — Podium reveal

A full-screen, game-show style reveal on the projector at the end of the event. Our own design and assets, built from the app's tokens; no third-party branding, music or artwork.

**Page:** `/demo-day/:id/podium`. Admin only (the admin drives it from the laptop connected to the projector).

**Stage layout:**

```
                 ┌───────┐
                 │ photo │
                 │ name  │
     ┌───────┐   │ proj  │
     │ photo │   ├───────┤   ┌───────┐
     │  2nd  │   │       │   │ photo │
     ├───────┤   │  1st  │   │  3rd  │
     │       │   │       │   ├───────┤
─────┴───────┴───┴───────┴───┴───────┴─────
```

Three columns for the jury top 3: 2nd on the left, 1st in the middle (tallest), 3rd on the right. Viewer's Choice gets its own reveal after them (step 6).

**Reveal sequence (admin presses Space / → / a "Next" button for each step):**

1. Title card: "Demo Day Results". Empty podium.
2. Drumroll pause → **3rd place** column rises from the floor, then the photo drops in and name, project and jury score fade in.
3. Pause → **2nd place** the same way.
4. Longer drumroll → **1st place** column rises highest, photo lands with a bounce, confetti burst, winner glow.
5. Transition: podium slides back and dims. Title: "And the audience chose…" with a live-looking count-up of total likes cast.
6. **Viewer's Choice** spotlight: one large card in the centre with photo, name, project and like count, heart-shaped confetti. If the same project is also on the jury podium, its column glows too and a "Double winner" ribbon appears.
7. Optional: "Show full ranking" slides up the rest of the jury list (4th and below).

**Details:**

- Animations in CSS (`transform` / `@keyframes`) and an in-house canvas confetti helper (`lib/confetti.ts`, rectangles or hearts) — no animation or confetti dependency.
- Sound: optional, off by default, synthesized with Web Audio (`lib/podiumSound.ts`: snare drumroll + rising chord) — no audio files to license. Toggled by the Sound button or `M`. Browsers block audio until a user gesture, so the first key press or click unlocks it.
- Step order is planned by `lib/podium.ts` (`planPodium`): title → places that exist (3 → 2 → 1) → audience + Viewer's Choice (skipped with zero likes) → full ranking (skipped when nobody is below 3rd).
- During the drumroll, pressing Next again skips straight to the reveal. Presentation clickers work (PageDown / PageUp).
- Entry points: "Rehearse podium →" / "Podium reveal →" in the admin editor, "Podium reveal" on the results page (admins). A "Rehearsal — results not published" tag shows while status is `voting_closed`.
- Ties: two people on the same step share the column, shown side by side. A tied Viewer's Choice shows both cards.
- Fewer than 3 scored presenters: show only the steps that exist.
- `prefers-reduced-motion`: skip rises and confetti, just fade in.
- Keyboard: Space/→ next, ← back one step, `F` full screen, `M` mute.
- Runs from `/results` data fetched once at page load; no live updates needed.
- Allowed only when status is `voting_closed` or `results_published` (rehearse privately at `voting_closed`, then publish).

**Optional later — live sync to phones.** Viewers' like page could switch to a "Results on screen" view and show each winner when the admin reveals it. Needs polling or SSE; leave out of v1.

## 9. Feature 5 — Bonus on the main leaderboard

Demo-day results add bonus points to the project's main leaderboard score.

**Bonus points** (`DEMO_DAY_AWARD_POINTS` next to `SCORE_WEIGHTS` in `backend/src/projects/score.ts`, tune there):

| Award | Points |
|---|---|
| Jury 1st | +30 |
| Jury 2nd | +20 |
| Jury 3rd | +10 |
| Viewer's Choice | +15 |

For scale: today `deployed` is worth 15 and each like 2, so a jury win is a strong but not overwhelming boost.

**How it works:**

- When status moves to `results_published`, the service computes the jury top 3 and the Viewer's Choice winner and writes `DemoDayAward` rows in the same transaction, copying the current point values. Copying means later changes to the constants don't silently rewrite old results.
- Moving back to `voting_closed` deletes that demo day's awards.
- Ties: every tied project gets the award.
- A project can earn several awards (e.g. jury 1st + Viewer's Choice = +45) and awards from several demo days. They add up.
- `scoreOf` gains a `demoDayBonus` input: the sum of the project's award points. `findAll` / `findOne` load it with a grouped query on `DemoDayAward`, so ranking stays one pass.
- Project cards and the project page show award badges ("🏆 Demo Day Dec 2026 — 1st", "❤️ Viewer's Choice") so the score jump is explained.
- Leaderboard scoring moved from `projects.service.ts` to `projects/score.ts` with its first unit tests: bonus applied, multiple awards stack, no awards = unchanged score, stored points win over current constants.
- Awards are computed by `awardsFromResults` (pure, in `demo-day.results.ts`) and written in the same transaction as the status change; republishing replaces them.
- Badges: compact on project cards and the dashboard podium ("🏆 Demo Day 1st", "❤️ Viewer's Choice", tooltip with event and points); full on the project page, linking to that demo day's results, plus "Score includes +N from Demo Day awards".

## 10. API

New Nest module: `backend/src/demo-days/`. Admin routes use `JwtAuthGuard` + `RolesGuard` with `@Roles('admin')`, like the existing admin endpoints. Viewer routes use a small `ViewerTokenGuard` that reads `X-Viewer-Token`, hashes it, and loads the `DemoDayViewer`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/demo-days` | public | List demo days that are not `draft` (admins see all) |
| GET | `/demo-days/current` | public | Latest non-draft demo day |
| GET | `/demo-days/:id` | public | Event + presenters (photo, students, project) |
| POST | `/demo-days` | admin | Create (generates `joinCode`, seeds default criteria) |
| PATCH | `/demo-days/:id` | admin | Edit fields, incl. `maxLikesPerViewer` |
| PATCH | `/demo-days/:id/status` | admin | Move status (validate transitions; writes/deletes awards) |
| POST | `/demo-days/:id/join-code` | admin | Regenerate join code |
| DELETE | `/demo-days/:id` | admin | Delete (only while `draft`) |
| POST | `/demo-days/:id/presenters` | admin | Add project as presenter |
| PATCH | `/demo-days/:id/presenters/:pid` | admin | Photo, pitch note, students |
| PUT | `/demo-days/:id/presenters/order` | admin | Body: ordered presenter ids |
| DELETE | `/demo-days/:id/presenters/:pid` | admin | Remove |
| POST | `/demo-days/:id/viewers` | public | Body `{ name, code }`. Returns `{ token, viewer }` |
| GET | `/demo-days/:id/viewers/me` | viewer | Name, liked presenter ids, likes left |
| PUT | `/demo-days/:id/presenters/:pid/like` | viewer | Add like (idempotent; 409 when cap reached) |
| DELETE | `/demo-days/:id/presenters/:pid/like` | viewer | Remove like |
| GET | `/demo-days/:id/viewers` | admin | Viewer list with names and like counts |
| DELETE | `/demo-days/:id/viewers/:vid` | admin | Remove a spam viewer and their likes |
| GET | `/demo-days/:id/criteria` | admin | List criteria |
| PUT | `/demo-days/:id/criteria` | admin | Replace the full list (names, weights summing to 100, maxScore, order) |
| GET | `/demo-days/:id/judges` | admin | List judges |
| POST | `/demo-days/:id/judges` | admin | Add judge `{ name }` |
| PATCH / DELETE | `/demo-days/:id/judges/:jid` | admin | Rename / remove (removes their scores) |
| GET | `/demo-days/:id/scores?judgeId=` | admin | Score grid for one judge (or all) |
| PUT | `/demo-days/:id/scores` | admin | Body `{ presenterId, judgeId, criterionId, value, note? }`. Upsert one cell |
| GET | `/demo-days/:id/results` | public after publish; admin always | Jury ranking with criterion averages + Viewer's Choice counts (feeds results page and podium) |

Project endpoints (`/projects`, `/projects/:id`) add `demoDayBonus` to the score and return an `awards` list.

## 11. Frontend

New routes in `App.tsx`:

| Route | Page | Access |
|---|---|---|
| `/demo-day` | redirects to current demo day | public |
| `/demo-day/:id` | `DemoDayBoard` | public |
| `/demo-day/:id/like` | `DemoDayLike` (name entry → like list) | public, needs join code |
| `/demo-day/:id/results` | `DemoDayResults` | public once published |
| `/demo-day/:id/podium` | `DemoDayPodium` (full screen, no sidebar/topbar) | admin |
| `/admin/demo-days` | `DemoDaysAdmin` | admin |
| `/admin/demo-days/:id` | `DemoDayEditor` (tabs: Details, Presenters, Jury, Scores, Viewers) | admin |

- Add a **Demo Day** link to `Sidebar`.
- The like page and podium render without the app shell (no sidebar), mobile-first for the like page.
- New components: `PresenterCard`, `Avatar` (photo with initials fallback, if no shared one exists yet), `LikeButton`, `CriteriaEditor`, `ScoreGrid`, `Podium`, `AwardBadge`, `QrCode` (small dependency such as `qrcode.react`).
- `lib/viewer.ts`: read/write the per-demo-day viewer token in `localStorage`, attach `X-Viewer-Token` header.
- Types in `lib/types.ts`. Calls in `lib/api.ts`.
- Reuse existing `Card`, `Button`, `SegmentedControl`, `Skeleton`, and the token colors in `styles/tokens.css`.
- **Link previews.** `vercel.json` rewrites `/demo-day/:id` and `/demo-day/:id/results` to `api/share.ts?kind=demo-day[-results]`, which injects OG/Twitter tags; `api/og.ts?demoDay=:id` draws the card (status, date · place · teams, team photos; jury and Viewer's Choice winners once results are published). Data comes from the public endpoints only, so drafts get the generic card. Board and published results have a **Share** button.
- **Load failures.** A 404 is final ("not found"). Anything else is treated as the Render backend waking up: "Can't reach nerds right now" with **Try again**, and the page keeps retrying. Slow first loads say "Waking the server up…" after 4 s. The results page re-checks every 15 s while results aren't out, so phones flip to the results on their own.

## 12. Build order

Each phase is one PR and ships on its own.

1. **Schema + admin CRUD.** Migration (all demo-day models), `demo-days` module, create and edit event, add, remove and reorder presenters, status transitions, join code. Admin pages. Unit tests for transitions and ordering.
2. **Presenter board.** Public board page, photo fallback, sidebar link, projector-friendly layout, QR code.
3. **Guest likes.** Viewer join + token guard, like/unlike with the 3-like cap, rate limit, like page, admin viewer list. Tests: join needs valid code, one like per viewer per presenter, cap enforced (incl. concurrent requests), unlike frees a slot, rejected outside `voting_open`, token from another demo day rejected.
4. **Jury setup + scoring.** Default criteria seeding, criteria editor (weights = 100), judges, score grid with autosave, lock at `results_published`.
5. **Results.** Ranking formula with ties and incomplete handling, Viewer's Choice ranking, results page. Tests for the weighted formula, missing cells, ties, unscored.
6. **Leaderboard bonus.** Awards written on publish / deleted on unpublish, `demoDayBonus` in `scoreOf`, award badges on cards and project page. Tests as in section 9.
7. **Podium reveal.** Full-screen page, jury 3→2→1 then Viewer's Choice spotlight, confetti, keyboard controls, reduced-motion fallback, optional sound.
8. **Polish.** Empty and error states, share preview for `/demo-day/:id` in `frontend/api/share.ts`.

## 13. Decisions

- **Viewers have no accounts.** They scan a QR code, type a name, and like projects. A device token in `localStorage` identifies them.
- **Likes per viewer: up to 3**, adjustable per demo day (`maxLikesPerViewer`). Reasoning in section 6.
- **Viewer likes don't count toward the jury ranking.** Most likes = Viewer's Choice, a separate award.
- **Jury uses weighted criteria**, scored 0–10 by named judges, entered by admins. Default criteria in section 7.
- **Podium:** jury top 3 revealed 3rd → 2nd → 1st, then Viewer's Choice as the fourth reveal. Our own design.
- **Main leaderboard bonus:** jury 1st/2nd/3rd +30/+20/+10, Viewer's Choice +15, applied on publish. Point values still tunable.
