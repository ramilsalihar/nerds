# Demo Day — Jury page and rubric

Status: **All phases built (1–5).** Builds on `commands/demo-day.md` (phases 1–8, all built). This doc is the plan we implement from, phase by phase.

## 1. Goal

Today the admin types every judge's scores into the **Scores** tab. We want judges to score for themselves, on their own phone or laptop, against a written rubric:

1. The admin sends the jury one link.
2. A judge opens it, types their name, and sees the list of teams.
3. For each team they fill a sheet: one 1–10 score per criterion, with the rubric shown beside each criterion.
4. The total out of 100 is calculated automatically, and the results page uses it as it does today.

The ranking formula, results page, podium and leaderboard bonus stay as they are. What's new is who enters the scores and the rubric they see.

## 2. Decisions (agreed)

| Topic | Decision |
|---|---|
| Judge sign-in | One shared, secret jury link. The judge types a name and a judge is created. If they type the **same name** on another device, they continue the same sheet. |
| Scale | Whole numbers **1–10** on every criterion. No halves, no 0. |
| Language | The jury page interface is in **Russian**. The rubric text is whatever the admin writes. The rest of the app stays in English. |
| Default rubric | The rubric below becomes the **default for new demo days** and stays editable per event. Existing demo days get a **"Load standard rubric"** button. |

## 3. The rubric

### Content

The standard rubric, seeded for new demo days:

**Goal:** Оценить способность студента самостоятельно реализовать программный продукт, решить реальную проблему и достичь практических результатов.

| Criterion | Weight | What to look for |
|---|---|---|
| Актуальность и ценность | 20 | Какую проблему решает продукт? Кто целевая аудитория? Насколько полезно решение? |
| Реализация и инициативность | 20 | Что студент сделал самостоятельно? Какие трудности преодолел? Насколько эффективно использовал доступные ресурсы? |
| Качество продукта | 20 | Работает ли продукт? Насколько он удобен, функционален и готов к использованию? |
| Коммерческий потенциал и результаты | 25 | Есть ли реальные клиенты, доход, подтверждённый спрос или перспективы монетизации? |
| Презентация и ответы на вопросы | 15 | Насколько понятно студент представил проект, продемонстрировал продукт и аргументировал свои решения? |

**Scale bands:**

| Scores | Meaning |
|---|---|
| 1–2 | Критерий практически не раскрыт |
| 3–4 | Слабый результат |
| 5–6 | Удовлетворительный результат |
| 7–8 | Хороший, убедительный результат |
| 9–10 | Выдающийся результат, подкреплённый фактами |

**Notes for judges:**
- Отсутствие дохода не означает низкую оценку, если студент подтвердил востребованность продукта другими способами.
- Использование ИИ не снижает оценку, если студент понимает свой продукт и способен обосновать принятые решения.

**Key point:** Главный акцент — не количество написанного кода, а способность создавать ценность и достигать реальных результатов.

The "11 individual projects" line is not stored. The page shows the real team count from the lineup.

### Storage

- **Criteria:** use the existing `DemoDayCriterion` rows. `description` holds the "What to look for" text, and its length limit goes up to 500 characters. `maxScore` stays at 10.
- **Rest of the rubric:** a new `DemoDay.rubric` JSON column holding the goal, bands, notes and key point:

```ts
interface Rubric {
  goal: string | null
  bands: { from: number; to: number; label: string }[]   // must cover 1..10 with no gaps or overlaps
  notes: string[]
  emphasis: string | null
}
```

- `STANDARD_RUBRIC` and the new `DEFAULT_CRITERIA` live in `demo-day.rules.ts`, unit-tested: weights sum to 100, and the bands cover 1–10 exactly.

### Editing rules

- **Criteria lock rule is unchanged:** criteria (names, weights) lock once any score exists.
- **Rubric text:** the goal, bands, notes and key point are display-only, so they stay editable until results are published.
- **"Load standard rubric":** replaces the criteria and the rubric with the standard one, after a confirmation. Once scores exist the criteria are locked, so it loads only the guidance text (goal, bands, notes, key point) and keeps the criteria.

## 4. Scoring rules

These changes apply to both the jury page and the admin Scores tab.

- **Valid values:** `isValidScore` becomes a whole number from **1 to maxScore**. The admin grid drops the 0.5 step.
- **Existing scores:** scores already saved stay as they are, because validation applies on write only.
- **Totals:** the formula is unchanged. A judge's total is `Σ (value / maxScore) × weight`, so 10s on everything gives 100 and 1s on everything gives 10.
- **When judges can score:** while the status is `published`, `voting_open` or `voting_closed`, so scoring can start once the board is public.
  - At `results_published` the sheet becomes read-only, as the admin grid does today.
  - In `draft` the jury link returns 404.
- **Who entered a score:** `DemoDayScore.enteredById` becomes nullable, and a new `enteredByJudge` boolean is added. The admin grid shows a small "entered by admin" marker when an admin overrode a judge's own score.
- **Overrides:** the admin can still enter or correct any score. The judge sees the new value when their page next refreshes.

## 5. Judge sign-in

### Jury code

- A new `DemoDay.juryCode`: 8 characters from the same alphabet as the viewer join code. It is **separate from and longer than** the viewer join code.
  - It is never shown on the board or the projector.
  - Only admins can read it.
- The link format is `/demo-day/:id/jury?code=XXXXXXXX`.
- The admin can **rotate** the code. Rotating also signs out every judge device, and judges sign in again with the new link. This covers a leaked link.

### Joining

`POST /demo-days/:id/jury/join { code, name }`, rate-limited like the viewer join.

- **Name cleanup:** the name is cleaned the same way as viewer names: one line, trimmed, 1–60 characters.
- **Matching:** the name is matched case-insensitively to existing judges of this demo day.
  - **Match:** the device signs in as that judge. This covers judges the admin added beforehand, and a second device.
  - **No match:** a new judge is created.
- **Token:** returns `{ token, judge }`. The token is stored as a hash, as with viewers, in a new `DemoDayJudgeSession` table (`judgeId`, `tokenHash`, `createdAt`, `lastSeenAt`). A judge can have several devices.
- **Header:** `X-Judge-Token`, checked by a `JudgeGuard` modeled on the viewer guard. A token from another demo day is rejected.
- **After joining:** the front end removes `?code=` from the address bar. Anyone looking at the screen sees no code, and a refresh uses the stored token.

**Trust model:** anyone with the link can sign in under any name, including an existing judge's name. That is acceptable for a small jury in one room using a secret link. Section 8 lists the admin's tools to clean up: see who joined, remove, merge, and rotate the link.

## 6. Jury page (`/demo-day/:id/jury`)

No app shell, mobile-first, and it also works on a tablet or laptop. Russian interface. New `DemoDayJury` page (not the admin `DemoDayJury.tsx`; that one gets renamed `DemoDayJuryAdmin.tsx`).

### 6.1 Name screen

```text
Жюри · QA Demo Day — Winter 2026
20 дек. 2026, 21:00 · Main hall

Ваше имя        [______________]
                [   Войти   ]
Если вы уже оценивали на другом устройстве, введите то же имя.
```

- **Wrong or missing code:** "Ссылка недействительна. Попросите у организатора новую."
- **Draft or unknown demo day:** "Демо-день не найден."

### 6.2 Team list

```text
Жюри · QA Demo Day                      Айша К. ▾ (сменить имя / выйти)
Оценено 4 из 11  ▓▓▓▓░░░░░░░

[▸ Как оценивать]   ← collapsible rubric: goal, bands, notes, key point

СЕЙЧАС ВЫСТУПАЕТ
 ┌ #5  BuildFlow · Abubakr T.            Не оценено   → ┐

ВСЕ КОМАНДЫ
  #1  Ulush · Akmaral                    ✓ 78 / 100
  #2  SpaSentra · Ataybek                3 из 5
  #3  AI Assistant · Sultanbekov N.      Не оценено
  …
```

- **Order:** running order, with the team on stage pinned at the top. The page polls every 10 s, the same as the like page.
- **Row status:**
  - "Не оценено"
  - "N из 5" (partly filled)
  - "✓ total / 100" (complete)
- **Rubric panel:** open on the first visit, collapsed after that; the state is kept in `localStorage`.
- **Other judges:** judges never see other judges' scores, totals or rankings.

### 6.3 Score sheet (`/demo-day/:id/jury/:presenterId`)

```text
← Все команды                                   #5 из 11
[photo] BuildFlow — Abubakr Talantbekov

Актуальность и ценность                              20%
Какую проблему решает продукт? Кто целевая аудитория? …
 [1][2][3][4][5][6][7][8][9][10]
 7–8 · Хороший, убедительный результат          ← band of the selected value

… one card per criterion …

Комментарий (видят только вы и организаторы)
[______________________________]

──────────────── sticky footer ────────────────
Итог  72 / 100      ✓ Сохранено      [← Пред.] [След. →]
```

- **Score buttons:** 1–10 as large tap targets, in one row on wide screens and 2 × 5 on phones. Tapping the selected value again clears it, after a confirmation.
- **Autosave:** every tap saves at once (`PUT …/jury/me/scores`). The footer shows "Сохранение…", "✓ Сохранено" or "Не сохранено — повторить". Failed saves retry automatically; a value that isn't saved yet stays highlighted.
- **Total:** recalculated live with the same `judgeTotal` used on the server.
  - While the sheet is partly filled, the footer shows "Заполнено 3 из 5" instead of a total.
  - The weight of each criterion is visible, so the total isn't a mystery.
- **Comment:** optional and private, one per judge per team, saved on blur. A new `DemoDayJudgeNote` table. Admins see it in the Scores tab. It is never shown on the results page.
- **Navigation:** Prev and Next follow the running order. A swipe does the same on phones (nice-to-have).
- **At `results_published`:** the buttons are disabled, with the banner "Итоги опубликованы — оценки закрыты".
- **Rubric bands:** the band label under each criterion comes from the rubric. Tapping "?" next to a criterion opens the full band table.

### 6.4 States

These reuse the Phase 8 patterns:
- **Server unreachable:** "Нет связи с сервером…" with a **Повторить** button and automatic retries.
- **Slow first load:** a "waking the server up" hint.
- **Unknown token** (the judge was removed, or the code was rotated): the stored token is cleared and the name screen comes back.

## 7. API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/demo-days/:id/jury/join` | code (rate-limited) | Name → judge + token |
| GET | `/demo-days/:id/jury/me` | judge token | Everything the page needs: demo day (title, date, status, `currentPresenterId`), rubric, criteria, presenters, **own** scores and notes, `editable` |
| PUT | `/demo-days/:id/jury/me/scores` | judge token | `{ presenterId, criterionId, value: 1..max \| null }` |
| PUT | `/demo-days/:id/jury/me/notes` | judge token | `{ presenterId, text }` (empty text deletes the note) |
| POST | `/demo-days/:id/jury/me/sign-out` | judge token | Delete this device's session |
| PUT | `/demo-days/:id/rubric` | admin | Save goal, bands, notes, key point |
| POST | `/demo-days/:id/rubric/standard` | admin | Load the standard criteria and rubric (only the rubric text when criteria are locked) |
| POST | `/demo-days/:id/jury-code` | admin | Rotate the jury code and sign out every judge device |
| POST | `/demo-days/:id/judges/:judgeId/merge` | admin | `{ intoJudgeId }`: move scores and notes; on a conflict the target's existing value wins; delete the source judge |

- **`GET /demo-days/:id` for admins** also returns `juryCode` and `rubric`.
- **`GET …/jury` (admin sheet)** also returns, per judge: `source` (`admin` or `link`), `devices`, `lastSeenAt`, and progress.
- **Score validation:** shared through `isValidScore`. The status check reuses the existing lock.
- **Write path:** scores go through the same `upsert` as the admin path, with `enteredByJudge: true`.

## 8. Admin changes (`/admin/demo-days/:id`)

### Jury tab

1. **"Ссылка для жюри" card**
   - the link, **Copy**, and **Show QR** (a large QR for a laptop at the jury table);
   - **Rotate link**, with a confirmation that names its effect: "All judges will need the new link."
   - a hint: "Don't show this on the projector."
2. **Rubric card**
   - **Goal:** a text field.
   - **Bands:** five rows, each with a from/to range and a label, with a check that they cover 1–10.
   - **Notes:** a list.
   - **Key point:** a text field.
   - **Load standard rubric**, available while the criteria are unlocked.
   - The criteria editor stays where it is. Its description field becomes a textarea labelled "What judges should look for".
3. **Judges list**
   - Each judge shows:
     - their name;
     - "joined via link" or "added by admin";
     - the number of devices;
     - when they were last active;
     - progress, e.g. "7 of 11 teams".
   - **Actions:** rename, remove (removes their scores, with a confirmation), and **Merge into…** for duplicates such as "Aisha" and "Айша".

### Scores tab

- The grid stays as it is for corrections and paper fallback, now with whole numbers 1–10.
- A "✎ admin" marker shows on cells an admin entered over a judge's own score.
- A small judge-comment icon appears per row when that judge left a note.

### Before publishing

The existing "N presenters are missing jury scores" gate also catches empty judges. For example, a typo'd duplicate judge with no scores makes every team incomplete. The confirm dialog suggests: "Remove or merge judges with no scores."

## 9. Data model changes (one migration)

```prisma
model DemoDay {
  // …
  juryCode String @unique          // backfilled for existing rows
  rubric   Json?                   // Rubric; null = no extra guidance
}

model DemoDayJudge {
  // …
  source   JudgeSource @default(admin)   // admin | link
  sessions DemoDayJudgeSession[]
  notes    DemoDayJudgeNote[]
}

model DemoDayJudgeSession {
  id         String       @id @default(cuid())
  judgeId    String
  judge      DemoDayJudge @relation(fields: [judgeId], references: [id], onDelete: Cascade)
  tokenHash  String       @unique
  createdAt  DateTime     @default(now())
  lastSeenAt DateTime     @default(now())
}

model DemoDayJudgeNote {
  id          String           @id @default(cuid())
  judgeId     String
  judge       DemoDayJudge     @relation(fields: [judgeId], references: [id], onDelete: Cascade)
  presenterId String
  presenter   DemoDayPresenter @relation(fields: [presenterId], references: [id], onDelete: Cascade)
  text        String
  updatedAt   DateTime         @updatedAt
  @@unique([judgeId, presenterId])
}

model DemoDayScore {
  // …
  enteredById    String?          // admin user id; null when the judge entered it
  enteredByJudge Boolean @default(false)
}
```

- **Migration:** add `juryCode` as nullable, backfill random codes in the SQL, then set it `NOT NULL UNIQUE`.
- **Judge name uniqueness:** matching is case-insensitive in code. The DB unique `(demoDayId, name)` stays.

## 10. Build order

Each phase is one PR.

1. **Rubric + scale.**
   - Migration: rubric, juryCode, session and note tables, nullable `enteredById`.
   - New defaults (`DEFAULT_CRITERIA`, `STANDARD_RUBRIC`).
   - Whole 1–10 validation; the admin Scores tab moves to whole numbers.
   - Admin rubric card and "Load standard rubric".
   - Tests: rubric validation (band coverage), defaults sum to 100, `isValidScore` rejects 0 and 7.5.
2. **Judge sign-in + API.**
   - Jury code, rotate, join, `JudgeGuard`, `me`, scores, notes, sign-out.
   - Admin link card with QR.
   - Tests:
     - a wrong code is rejected;
     - the same name in different case joins the same judge;
     - a token from another demo day is rejected;
     - a write is rejected at `results_published` and in `draft`;
     - a judge can't read or write another judge's scores;
     - rotating the code invalidates sessions.
3. **Jury page.**
   - Name screen, team list with progress and the team on stage, score sheet with autosave and live total, comments, read-only after publishing, Russian copy, error and slow-load states.
   - Headless check at phone and tablet widths.
4. **Admin monitoring.**
   - Judge source, devices and last seen, per-judge progress, merge, admin-override marker, notes in the Scores tab, publish-gate hint about empty judges.
5. **Rehearsal pass.**
   - Run a fake event with three judges on three devices, the admin moving teams on stage, then results and podium.
   - Fix rough edges.

## 11. Out of scope (for now)

- Personal per-judge links, and a judge picking their name from a list.
- Judges seeing a ranking or other judges' scores.
- Offline queueing beyond retrying failed saves while the page is open.
- Translating the rest of the app into Russian.
- Per-criterion scales other than 1–10. `maxScore` stays editable for the admin grid, but the jury page assumes 1–10 and renders as many buttons as `maxScore` allows.

## 12. Open questions

1. **Comments:** should judges' comments reach the students after results (e.g. on the project page)? This plan says no: comments are private to judges and admins.
2. **"Done" step:** should a judge be able to mark their sheet "done", so the admin sees "Aisha finished"? This plan uses "all teams fully scored" as done; no extra button.
3. **When scoring opens:** should scoring open only while a team is on stage, or after its pitch, to stop judges scoring in advance? This plan says no: any team, any time, until results are published.
