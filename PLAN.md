# PLAN — M2 · My own coach (U8–U20), after M1 · Rowable slice (U1–U7)

## M2 · My own coach (proposed 2026-12-15; started before the M1 verdict, at your call)

Goal: the M2 gate in `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`: the program and both paths work day to day with no sensors, then two weeks of daily use with no blocking bugs.

**Against the plan:** M1 is a hard gate ("if the slice isn't fun, the scene and sound change before M2 starts"), and the M1 rows aren't done. So M2 starts with the units the verdict can't change, the data and the program, and the three it can wait for it:
- **Now, in order:** U8 persistence and checkpoints, U9 the Beginner voyage, U10 casual rows, U11 next session, long breaks and voyage progress, U12 the heart-rate model and coaching mode.
- **Then the screens:** U13 onboarding, U14 home, U15 the first-row warning and medication question, U16 settings and export, U20 session end.
- **After the M1 verdict:** U17 rowing mode complete, U18 the ink-wash scene, U19 the audio engine. The rows decide whether these change.
- **Coach:** the packet (`docs/review/coach-review.md`) hasn't gone out. U9's and U10's numbers are built from the draft tables and stay drafts until the coach answers (R17); a change is a data edit, not new code.

Each unit gets its own step here and your approval before its code. This section asks for approval of the order above and of M2a.

### M2e · U12 heart-rate model and coaching mode (proposed 2026-12-22)

**Goal:** turn heart readings into zones, push scores and max-HR proposals, and decide whether bpm or effort leads a row (R4, R30, R35–R37, R50, R57, KTD21). Domain code only, in `src/domain/heart/`: no screens, no tables.

**What already exists, from M1:** ease-off (`easeOff.ts`, R36), and inside `features/rowing/gaugeModel.ts` the bpm band and the zone chip ("In zone", "Build ▼", "Recovering", "Ease off ▲"). Samples are stored on the session clock, the same clock as the plan's segments, so they line up with pushes.

**Steps (one PR):**
1. **`zones.ts`:** the bpm band of a zone at a given max (rounded), and `estimateMaxHeartRate(age)` = round(208 − 0.7 × age). Age 34 gives 184: Steady and Easy 110–129, Intermediate 129–147, Hard 147–156.
2. **`zoneState.ts`:** the zone chip rule moves here from the gauge, unchanged; the gauge calls it. "Build ▼" never in a push's first 90 s, in pushes under 3 min, or with an estimated max (R50).
3. **`coachingMode.ts`:** one function, `coachingModeFor({ maxHeartRate, takesHeartRateMedication, hasStrap, voyageWeek })`. Effort when there's no strap, medication is "yes", max is estimated from age, or it's week 1–4 of the Beginner voyage (R30, KTD21 as revised 2026-11-20); otherwise `hr`. A casual row passes no week (R57). A strap lost mid-row is already handled live by the gauge.
4. **`scoring.ts`:** time in zone for each push (R35). Pushes of 4 min or more are judged on their final 3 min, 3–4 min on their final half, under 3 min not scored. Each sample counts until the next one, up to the 5 s gap ease-off already uses; longer gaps are time with no reading, not time out of zone.
5. **`maxHr.ts`:** max-HR proposals (R37).
   - **Raise:** the highest bpm held above the stored max for at least 5 s in a row; a shorter spike proposes nothing. A sustained 190 against 184 proposes 190.
   - **Lower:** after three hard sessions in a row miss the push zone (decision 2).
6. `effortGuide.ts` stays in `features/rowing/`: only the gauge reads it, and moving it buys nothing.

**Who calls these later:** onboarding uses the estimate (U13), home and the planners use the coaching mode (U14), session complete offers the proposals (U19).

**Tests:** the rebuild plan's U12 scenarios plus AE1, AE7, AE13 and AE19, and a hand-computed fixture session for scoring. The gauge tests and all 28 screenshots must stay the same after step 2.

**Decisions:**
1. **Estimated max and coaching mode.** The rebuild plan's U12 says an estimated max "still allows HR". R30 and KTD21 were revised on 2026-11-20 to make it effort. **Recommended: follow R30**, the newer decision. "Build ▼" stays off with an estimated max either way.
2. **What a "miss" is, and how far to lower** (R37 doesn't say; draft for the coach):
   - A hard session misses when less than half of its scored push time reaches the push zone's lower edge.
   - The proposal lowers max so that the session's median scored bpm sits on that lower edge, taking the highest of the three sessions, so it lowers the least.
   - Sessions with no heart readings (no strap) neither count nor break the run of three.

**Status (2026-12-23): approved with both recommendations (estimated max means effort; the draft miss rule); built on branch `u12-heart-model`; all four four-model reviews' fixes are in; not yet committed.**

- **Built:** `zones.ts`, `zoneState.ts`, `coachingMode.ts`, `scoring.ts`, `maxHr.ts` in `src/domain/heart/`. The gauge now uses `bpmBandOf` and `zoneStateOf`; `ZoneState` moved from the design layer to `zoneState.ts`, so domain code never imports design.
- **One choice made while building:** a reading counts until the next one only if that comes within 5 s, the gap ease-off already uses. A reading with no next one in time holds for no time, so one stray reading before the strap goes quiet can't count as 5 s in zone or as a sustained high.
- **Checks:** typecheck and lint clean; Jest 554 (36 heart tests, plus an AE7/AE13 gauge test); all 28 screenshots unchanged. Each of these fails a test when broken on purpose: an estimated max allowing bpm, an unanswered medication question allowing bpm, judging the whole push, holding readings across gaps, exactly half counting as a miss, spikes counting as sustained, lowering by the most, sessions without readings breaking the run, Build with an estimated max.

- **First review (2026-12-23), fixed:**
  1. **A sparse row no longer counts as a miss.** A hard session is judged only when readings cover at least half its judged push time; otherwise it's `notJudged` and neither counts toward three misses nor breaks the run.
  2. **One pass, weighted by time.** The implied max is the time-weighted median of the held readings in the judged windows, the same data the score uses. The upper median at an exact half keeps "half reached the zone" a pass.
  3. **Misses are decided at the current max** (decision 1, A). A judged session keeps only its unrounded implied max; it's a miss when that is below the max it's compared with, which is the approved rule. **For U19:** the caller passes only sessions since max last changed or a lowering was declined, so old misses can't fire again.
  4. **The week 1–4 rule is tied to the Beginner voyage.** Coaching mode takes the row as casual, or a voyage session with its level and week, so it can't be left out and default to bpm.
  - **Raise cap** (decision 2, A, draft for the coach): a raise is at most 20 bpm above max. A reading past the cap breaks a run, like a gap, so a strap glitch to 240 suggests nothing.
  - **Checks:** typecheck and lint clean; Jest 557. Each fails a test when broken on purpose: weighting by count, dropping the half-coverage check, the lower median, dropping the cap, the cutoff for any level. Deciding a miss with "at or below" instead of "below" gives the same suggestions, since an equal result is then the gentlest and lowers nothing.
  - **Not done:** the review's Consider items (the pause joining runs, medication suppressing suggestions, moving `heldReadings` to its own module, `judgedPartOf` returning a number).

- **Second review (2026-12-23), fixed:**
  1. **The miss rule uses the zone edge the gauge shows.** Each reading's implied max is now the highest whole max at which it still reaches the rounded lower edge (`highestMaxReaching` in `zones.ts`). Before, at maxes such as 157, 177 and 197 in the 85% pushes, a rower shown "In zone" the whole time could be offered a lower max. A session now misses exactly when the push score says less than half its reading time reached the zone; a test checks every max from 140 to 215.
  2. **A raise wins over a lowering.** `proposeMaxChange` gives the one suggestion after a hard session: a rate held above max shows max isn't too high.
  3. **A raise needs two readings,** so one reading held until the next 5 s later isn't sustained.
  4. **Lowering moves at most 20 bpm** (decision A, draft for the coach), matching the raise cap, so a strap reading low can't suggest a max of 118. A max far too high comes down in steps.
  - The lowering's doc comment now says results must come from rows since max last changed or a lowering was declined; after a raise, an earlier pass would read as a miss. **For U19:** enforce that boundary when reading results from the database.
  - **Checks:** typecheck and lint clean; Jest 562. Each fails a test when broken on purpose: the exact edge, one reading counting, no lowering floor, the lowering winning.
  - **Not done:** sharing one pass between `scorePushes` and `judgeHardSession`, moving `heldReadings`, a shared test helper, testing `judgedPartOf` through `scorePushes`.

- **Third review (2026-12-31), fixed:**
  1. **Only rows coached by bpm suggest a new max.** `judgeHardSession` returns `notJudged` for an effort-coached plan, and `reviewHardSession` suggests nothing for one, so a rower on heart-rate medication (R30) never gets a suggestion.
  2. **Each judged result records the max it was rowed at,** and the lowering ignores results from another max, so an accepted raise can't turn old passes into misses. **For U19:** still start `earlier` after the last declined suggestion; only the screen knows about those.
  3. **A session that suggested a raise is never a miss.** `reviewHardSession` (replacing `proposeMaxChange`) judges the session itself, stores `heldAboveMax` for one with a raise, and that breaks the run of misses, so declining a raise doesn't lead to a lowering two rows later.
  4. Tests: a two-zone check that the push score and the miss rule agree at every max from 140 to 215; a leftover rounding removed from a test helper; the implied max's doc corrected for pushes in different zones.
  - **The strap feed's doc** (`HeartFeed` in `rowingSession.ts`) now says it returns null when no new reading has arrived, for the real strap code in U21.
  - **Checks:** typecheck and lint clean; Jest 567; `src/domain/heart/` covered 98.7% of lines and 100% of branches. Each fails a test when broken on purpose: no coaching gate in judging, none in the review, counting results from any max, the score's edge test using `>`. Letting a raise session skip instead of break the run gives the same suggestions, because the last three are taken first.
  - **Noted for the coach:** three sessions each 1 bpm short suggest a 1 bpm lowering; a minimum step would skip those.

- **Fourth review (2026-12-31), fixed:**
  1. **One rule resets a run of misses** (decision A). The history the lowering reads holds each session's result and a `reset` whenever max changes (an accepted suggestion or Settings) or a suggestion is closed without being accepted; only sessions after the last reset count. This replaces the "rowed at" tag and the "held above max" marker, and fixes a max that comes back (190 → 185 → 190) reviving old misses. **For U19:** add each session's result, and a reset at those three moments.
  2. **One entry point for every row.** `reviewSession(plan, samples, history, max)` replaces `reviewHardSession`: any row coached by bpm can suggest a raise (R37), only rows with scored pushes are judged, rows coached by effort suggest nothing. `proposeRaise` and `proposeLowering` are no longer exported; their tests go through `reviewSession`.
  3. **Strap glitches count as no reading** in judging and scoring as well as raises: below 30 bpm, or more than 20 above max (draft for the coach). The strap feed's doc says a reading without skin contact is null.
  4. **A session that isn't judged suggests nothing,** so a sparse row can't repeat the last lowering. Two samples at one moment count once. `highestMaxReaching` refuses a 0% zone edge.
  - **Checks:** typecheck and lint clean; Jest 567. Each fails a test when broken on purpose: ignoring resets, an unjudged session suggesting, no 30 bpm floor, no cap above max, keeping duplicates, no coaching check.

### M2d · U11 next session, long breaks and voyage progress (proposed 2026-12-21)

**Goal:** given what the rower has rowed, decide what to row next on the 4x4 path, handle long breaks, track the ship on both paths, and end voyages (R5, R9, R12, R20–R22, R48, R49, R54, R56, R59, R60, R62).

**Scope:** domain logic only, under `src/domain/schedule/`. There are no screens and no database changes. Home (U14) and Settings (U15) will feed it from the database and show its answers.

**How it works: replay the history.** One pure function, `voyageState(history, today)`, replays the rower's history in order and returns the state home needs. Nothing is stored that the history can't rebuild, so a killed app or a changed answer can't leave the plan out of step with the rows.
- **The history** is a list of dated events:
  - each saved row: its day, identity, path and outcome (from the rows table);
  - each answer to the long-break question: "Pick up" or "Ease back in";
  - each path switch.

  Answers and switches aren't stored anywhere yet. Their table comes with the screens that make them (U14, U15). U11 only defines their shape.
- **The plan is a queue** of voyage sessions, starting as all 23 in order.
  - A completed row of the session at the front removes it.
  - A Partly rowed one leaves it in place (R54).
  - "Ease back in" puts the previous plan week's sessions in front of the waiting one (R60).
  - A 28-day break rewinds the queue to the start of the plan week two before the waiting one: week 5 goes back to week 3 (R60).
- **What it returns:**
  - **The waiting session:** the front of the queue, and the rowing day it has waited since, for "Waiting from Wed" (R21).
  - **Today's session**, after the spacing rule (R9). If yesterday's row was a hard session and the waiting one is hard, today gets the next easy row in the queue instead, and the hard session stays at the front. If no easy row is left, today suggests rest or Row freely.
  - **Whether a plan session can still be rowed today.** It can't once a plan session was completed today (R21). A Partly rowed one can be tried again the same day.
  - **Whether today is a rowing day,** for the rest-day state and "Row it now" (R49).
  - **The long-break question,** if due: after 7–13 days without a completed plan or casual row the default is "Pick up", and after 14–27 days it's "Ease back in". At 28 days or more there's no question: the rewind and the safety warning (R5) are due. Row freely doesn't count toward or reset the gap (R20), and the casual path never asks.
  - **The ship:** stops are completed plan and casual rows (R54, R56, R62). The route's length is the number of stops at landfall.
  - **This week's tally,** Monday to Sunday: completed rows, Partly rowed and Row freely (R20, R48, R62).
  - **Landfall:** on the 4x4 path, the last plan session completed offers a repeat or Just row (R22). On the casual path, the 23rd completed row reaches Reykjavík and offers a new voyage (R62).
- **Switching paths (R59):** switching to 4x4 starts the plan at week 1 with the ship where it is, and the route stretches so landfall comes at the plan's end. Switching to Just row changes nothing else.

**Files:**
- `src/domain/schedule/calendar.ts`: local days, weekdays and Monday-to-Sunday weeks.
- `src/domain/schedule/planQueue.ts`: the queue and the history replay.
- `src/domain/schedule/longBreak.ts`: the gap and the question.
- `src/domain/schedule/voyageState.ts`: today's session, the tally, the ship and landfall.
- Their tests, with one fixture of a full eight-week voyage that has two missed sessions, a 10-day and a 30-day break, and a casual voyage of 23 rows with one Partly rowed.

**Tests** (the rebuild plan's list):
- **Missed sessions and spacing:**
  - AE5: a missed Wednesday easy row is Saturday's session, nothing doubles up, and the ship hasn't moved.
  - AE6: a hard session Monday and a waiting hard session Tuesday give the next easy row Tuesday, and the hard session comes after it.
  - With no easy row left after yesterday's hard session, today suggests rest or Row freely.
- **Rowing days:**
  - AE17: days Mon/Wed/Sat, onboarding on a Tuesday: "Row it now" offers session 1, rowing it moves the ship, and Wednesday shows session 2.
  - A second plan session the same day isn't offered.
  - A row started at 23:50 belongs to that day.
- **Long breaks:**
  - AE15: 8 days away defaults to "Pick up". Either answer leaves the ship in place, and "Ease back in" puts the previous week first.
  - 20 days away defaults to "Ease back in".
  - AE18: 30 days away in week 5 resumes at week 3, with the warning due.
  - 6 days away doesn't ask, and Row freely doesn't reset the gap.
- **The ship and landfall:**
  - AE11: a Partly rowed session stays next, the ship doesn't move, and the tally counts it.
  - AE12: a 20′ Easy and a 60′ Hard casual row each move the ship one stop.
  - AE14: switching casual to 4x4 three stops along keeps the ship there and starts week 1.
  - The 23rd completed casual row reaches landfall.

**Assumptions** (say if any is wrong):
- "Short on time" and the fifth push are saved under the hard session's own index, so they complete it (R12).
- The benchmark row isn't hard for the spacing rule: it's rowed at a fixed 20 spm.
- "Ease back in" in week 1 has no previous week, so it starts week 1 over from its first session.

**Decisions for you:**
1. **When the 4x4 voyage ends if sessions were repeated.** "Ease back in" and the 28-day rewind add real rows that move the ship (R60), so the ship could reach 23 stops before the plan is finished.
   - **A (recommended):** landfall comes when the plan's last session is rowed, and the route stretches by the repeated rows. This matches how R59 stretches the route when switching paths.
   - **B:** landfall at 23 stops, even with plan sessions left.
2. **Whether a Partly rowed hard session yesterday counts for the spacing rule.** R9 says "last row was a hard session".
   - **A (recommended):** it counts, so no hard session falls the day after hard work, even unfinished.
   - **B:** only a completed hard session counts.

**Checks:** typecheck, lint, Jest with the fixtures above, and a break-on-purpose check for each rule. No screen changes, so the 28 screenshots must stay the same.

**Status (2026-12-21): approved with both decisions A (landfall at the plan's end, so repeats stretch the route; a Partly rowed hard session counts for spacing). Built on branch `u11-next-session`, not committed.**
- `calendar.ts`, `longBreak.ts`, `planQueue.ts` (the replay, as `replayVoyage`) and `voyageState.ts`, with tests. The plan's file list said `nextSession.ts` and `voyageProgress.ts`; both live in `voyageState.ts`, which answers them together from one replay.
- **Checks:** tsc and lint clean, Jest 505 (29 new), the 28 screenshots match.
- **The full-voyage test** rows Mon/Wed/Sat as home offers. It misses two rowing days, eases back in after a 10-day break, accepts the warning after a 30-day one, and makes landfall at the plan's end with the route stretched. It never has two rows on one day or hard sessions on consecutive days.
- **Breaking on purpose was caught each time:**
  - only completed hard sessions counting for spacing;
  - no spacing rule;
  - Row freely resetting the gap;
  - easing back in keeping this week's rows;
  - two plan sessions a day;
  - a route that never stretches;
  - a break applied twice. That one first passed, because a second ease-back-in in week 1 adds nothing, so its test now starts from week 3.

**Review (2026-12-21, Opus, Fable, Sonnet, Haiku; all fixes approved, all three decisions A).**
- **Act on, fixed.** The break logic is now one explicit state: the day of the plan's last completed row, plus how far the break since then was applied (an answered question, or a rewind).
  1. An unanswered question used to show the plan as "Pick up", then a row applied the default "Ease back in" under it. Today's plan now already follows the default, so a row rows what was shown, and an answer changes it.
  2. A Partly rowed row during a break used to switch off every later break. Now a longer break still applies: 8 days and a Partly rowed row, then 30 days, rewinds and shows the warning.
  3. An answer recorded after the day's row used to linger and silently answer the next break. An answer now applies only to an open question. Events carry `atMs` and replay in time order.
  4. Home asked how to resume before the plan had a completed row. There's no gap now until the first one, and a switch to 4x4 starts fresh.
  5. The full-voyage test is now strong enough to fail.
     - It rows Mon/Tue/Fri and stops a Monday hard session early, so Tuesday's swap happens.
     - It answers and rows on the same day.
     - It checks the session after each break and the exact number of stops.
     - It now fails by itself when the spacing rule is removed.
  6. `VoyageState` is one shape per path and stage, with the plan only on a 4x4 voyage underway.
- **Decisions:**
  1. Any session that isn't hard can stand in for spacing, the benchmark included. Rest comes only when all that's left is hard.
  2. Both landfall choices start a new voyage. The replay throws on an event after landfall, and a path switch is the Settings one.
  3. Events replay by start time. A "today" earlier than the last row's day is taken as that day, and the replay still throws on what can't happen.
- **Consider, done:**
  - A row on the wrong path is refused.
  - 31 February is refused rather than turned into 3 March.
  - `LocalDay` lives with `localDayOf`, and `RowRecord.day` uses it.
  - "Waiting from" restarts at a break.
  - The weekly tally is `rowsInWeekOf` over every voyage's rows, outside `voyageState`.
  - The silent fallbacks are gone, and the casual route's length comes from the voyage.
  - The replay returns an explicit object.
  - A queue test checks order and no repeats after easing back in and a rewind.
- **Checks:** tsc and lint clean, Jest 513 (37 in `schedule`), the 28 screenshots match.
- **Breaking on purpose was caught each time:**
  - the preview skipping the default;
  - no escalation to a rewind;
  - an answer applied with no question open;
  - the gap counted from the start;
  - no spacing rule;
  - the benchmark not swappable;
  - events in listed order;
  - today not clamped;
  - two plan sessions a day;
  - a row on the wrong path accepted.

**Second review (2026-12-21, Opus, Fable, Sonnet, Haiku; all fixes approved, both decisions A).** Three reviewers confirmed the main bug by running the real code.
- **Act on, fixed.** The plan now keeps the queue as it stood after the last completed row (`base`). Each day's queue is worked out from `base`, that day's break, and the rower's answer, and is never written back until a completed row. So a longer break replaces a shorter one instead of stacking on it.
  1. A Row freely row on the casual path threw "saved on the casual path". Free rows now return before the path check.
  2. "Ease back in" then 28 days rewound from the eased week: week 5 went to week 2, and a rowed session was skipped. The rewind now counts from the session waiting before the break.
  3. A Partly rowed row on the return day after 28 days made the warning stop being due. The break now stays shown until a completed row, and the warning is due from the break's start day plus 28, not worked out backwards from "waiting from".
  4. Any event after landfall threw. Now only a row that moves the ship does. Row freely, an answer or a switch at landfall change nothing, because the next voyage carries the path.
  5. When dates go backwards, the last completed day and "waiting from" now only move forward.
  6. **Tests:**
     - The queue test checks the exact queue.
     - The simulation answers "Pick up" once and "Ease back in" once, rewinds once, and checks hand-worked sessions, breaks, and the warning being due.
- **Decisions:**
  1. A Partly rowed row uses the shown default for that row only. The question stays open until answered or a completed row, so the 14-day default and a later answer still apply.
  2. A row of the session waiting before the break counts that break as "Pick up", because the rower rowed what home showed before the break began (a row started just after midnight).
- **Consider, done:**
  - The replay refuses a row home didn't offer (only the waiting session or the spacing swap) and a second completed plan session on one day.
  - The spacing check uses the throwing lookup.
  - The break's choice can't be `null`.
  - The landfall error reads properly.
- **Noted for later:**
  - A branded `LocalDay` type, checked where rows are read (U14).
  - A change to rowing days re-derives past missed days (U15 to decide).
  - Home must catch a history that can't be replayed instead of crashing (U14).
  - "Row it now" and today's session should use one index (U14).
- **Checks:** tsc and lint clean, Jest 519 (43 in `schedule`), the 28 screenshots match.
- **Breaking on purpose was caught each time:**
  - free rows checked for path and landfall;
  - the rewind stacked on the eased week;
  - a Partly rowed row settling the question;
  - the warning due a day early;
  - any event after landfall throwing;
  - the last completed day moving back;
  - no midnight rule;
  - two sessions a day accepted;
  - an unoffered session accepted.

**Third review (2026-12-21, Opus, Fable, Sonnet, Haiku; all fixes approved, both decisions A).** Opus and Fable confirmed both bugs by running the real code; all four checked the hand-worked simulation numbers.
- **Act on, fixed:**
  1. **The midnight rule refused rows it should accept, and accepted rows it should refuse.**
     - It refused three rows home really offered the evening before: day 27's eased week once day 28 rewinds, any row after an answer, and a spacing swap that changed overnight. Each locked the voyage.
     - It also accepted the old waiting session on any day of a break, which skipped the rewind and the warning.
     - The replay's offered check ignored spacing.

     **Now:** one function, `offerOn`, decides what home offers on a day, spacing and one-a-day included. Home's `today` comes from it, and a row counts if it was offered on its start day or the day before. The plan then follows the queue that offered it. This replaces the narrower rule from round 2's decision 2.
  2. **A completed repeat moved the queue's front back,** so a later rewind went back too far and dropped sessions rowed before it. Breaks now count from the rower's place, the lowest session never completed, and the rewound weeks come back whole.
  3. **Tests added:**
     - both overnight changes, with and without an answer;
     - a swap;
     - the 60-day row refused;
     - hard after hard refused;
     - a rewind after a rowed repeat, and after an earlier rewind;
     - an unanswered question turning into a rewind.

     The switch test now tests stretching.
- **Decisions:**
  1. Offered today or yesterday (above).
  2. A switch to Just row counts only the plan as it stood after the last completed row.
- **Consider, done:**
  - "Waiting from" counts again from the first answer or row during a break.
  - A Partly rowed row after landfall changes nothing.
  - The simulation's comment says 32 days.
- **Dismissed:** two completed sessions on one local day after flying west. Home shows "already rowed today" then, so it never offers the second, and the replay is right to refuse it.
- **Noted for U14:** three near-identical break types, and the landfall rule written twice.
- **Checks:** tsc and lint clean, Jest 527 (51 in `schedule`), the 28 screenshots match.
- **Breaking on purpose was caught each time:**
  - no day-before offer;
  - unoffered rows accepted;
  - breaks counted from the queue front;
  - a switch taking unsettled repeats;
  - a Partly rowed row after landfall throwing;
  - "waiting from" never counting in a break;
  - two sessions a day accepted.

### M2c · U10 casual rows (proposed 2026-12-20)

**Goal:** plan a "Just row" row from an effort (Easy, Intermediate, Hard) and a length (20, 30, 45 or 60 min). Domain and data, plus two small gauge changes the casual row needs. No screens, no database change (the `rows` table already stores a casual row's effort and length).

**Assumptions:**
- The numbers are the coach packet's drafts (section 3): Easy 60–70%, Intermediate 70–80%, Hard 80–85% of max HR, with their perceived-effort words. A coach change is a data edit (KTD16).
- Coaching mode (bpm or perceived effort) is an input, as in U9; choosing it from max HR and the medication answer is U12 (KTD21).
- The scenes are set per effort (easy, swell, rough; R58). How swell and rough water look is the ink-wash scene's job (U18); today they row with the easy and work oar strokes.

**Files:**
- `src/content/efforts.ts`: each effort's zone, drum rate and rate band, scene, and perceived-effort level.
- `src/domain/casual/planCasualRow.ts`: a 5′ warm-up (calm scene), one steady block for the rest, a 5′ cool-down (calm scene). It throws on an effort or length it doesn't know, rather than defaulting (the values reach it from saved data and the card).
- `src/domain/session/sessionPlan.ts`: a segment can carry an `effortLevel` (easy, intermediate, hard), the level its zone is coached at in effort mode.
- `src/features/rowing/effortGuide.ts` and `gaugeModel.ts`: the gauge picks the effort guide by the segment's level when it has one, by its type otherwise; and the R61 stop line shows for a Hard casual row as well as for a session with pushes.
- Tests in `src/domain/casual/__tests__/`, `src/content/__tests__/` and the gauge tests.

**Tests (from the rebuild plan's U10 list, plus):**
- Intermediate, 30 min: warm-up 5′ (easy scene), steady 20′ at 70–80% (swell scene), cool-down 5′ (easy scene); at max HR 184 the gauge shows 129–147 bpm.
- Hard, 20 min, effort mode: the gauge shows "7 of 10" and "a few words", and no bpm.
- Easy, 60 min: a 50′ steady block, calm scene throughout.
- An effort or length outside the lists throws.
- All 12 effort-and-length pairs against a hand-checked fixture table, each one rowable.
- Get seated shows the stop line for Hard, not for Easy or Intermediate.
- The U9 easy rows' steady blocks show the Easy guide (see decision 1).

**Checks:** typecheck, lint, Jest, and the 28 screenshots (the slice has no steady segment, so nothing on them should move).

**Two decisions for you:**
1. **A wording bug from U9 I'd fix here.** The gauge's guide for a `steady` segment says "5–6 of 10 · Short sentences". The coach packet gives that to Intermediate (70–80%); the 60–70% band U9's easy rows row at is "3–4 of 10 · talk in sentences". Nothing on screen uses steady segments yet, so no rower has seen it. **Recommended:** fix it as part of the effort levels above: U9's easy rows are tagged Easy, and the guides follow the coach table (Easy 3–4, Intermediate 5–6, Hard 7, pushes 7–8).
2. **Drum rates per effort** aren't in the requirements. Draft: Easy 20 spm (aim 18–22, as easy rowing today), Intermediate 22 (20–24), Hard 24 (22–26), staying under the 24–28 ceiling the coach packet floats for beginner pushes (question 5). Marked draft for the coach.

**Status (2026-12-20): approved with both recommendations; built on branch `u10-casual-rows`, not committed.**

**Review (2026-12-21, Opus, Fable, Sonnet, Haiku; all fixes approved).**
- **Act on, fixed:**
  1. A spec's level could disagree with its key, which could silently drop R61's stop line. The spec no longer has a level; the block takes the effort picked, and `CasualEffort` is now `EffortLevel` (one list, `EFFORT_LEVELS`).
  2. Any segment could carry a level. `TimedSegment` now lets only a `steady` block carry one, and a type test proves a push or warm-up can't.
  3. Get seated read a Hard row as "An easy row at your own pace". A casual row is now described by its effort, for example "A hard 20′ row · 5′ warm-up first".
- **Consider, done:**
  - Casual Easy uses the easy rows' zone and drum (`EASY_ROWS.zone`, `EASY_RATE`), so one coach edit moves both.
  - The casts in the effort and length checks are now `isCasualEffort` and `isCasualLength`.
  - The spec's scene is limited to calm, swell or rough.
  - `HARD` is renamed `PUSH` in `effortGuide.ts`.
  - New tests: a real technique row through the gauge, a 20′ Hard row, heart-rate mode with no reading, and Get seated's summary and stop line for each effort.
- **Left for U17–U18:** during a Hard block the gauge still reads "Steady" with the easy-coloured bar.

**Second review (2026-12-21, Opus, Fable, Sonnet, Haiku; all fixes approved).**
- **Act on, fixed:**
  1. Get seated now shows the length picked on the card: "A hard 30′ row · 5′ warm-up first", not the 20′ middle block.
  2. The type test proved less than claimed, because `timedSegment` returned the whole segment family. It now returns the exact kind asked for (`TimedSegmentOf<T>`), the casual block is built with it, and the test checks a push, a warm-up and a steady block that must compile.
  3. The saved effort list had come from the gauge's coaching levels, so a new level would have changed what the database accepts. `CASUAL_EFFORTS` is its own list again; setting `effortLevel: effort` in the planner fails to compile if an effort isn't also a level.
- **Consider, done:**
  - Effort is now checked when read from the database (`oneOf` takes strings too), in rows and the profile, with tests that write a bad value past the CHECK.
  - The Easy comment now names the shared zone and the shared drum separately.
  - The summary's repeated check is gone.
  - Tests use the effort, length and mode types, the screen test uses on-screen assertions, and a misnamed test is renamed.
- **Checks:** tsc and lint clean, Jest 476, the 28 screenshots match. Breaking on purpose was caught each time: a level allowed on a push fails the type check, the summary using the block's length fails four tests, and reading effort unchecked fails two.
- **Checks:** tsc and lint clean, Jest 474, the 28 screenshots match. Breaking on purpose was caught each time: a level on a push fails the type check, the stop line ignoring Hard fails a test, and the old summary fails four.
- Built as planned. The fix for decision 1 is one line: a `steady` segment's guide is now the Easy one ("3–4 of 10 · Full sentences"), which is the band U9's easy rows row at; casual blocks carry their own level. The Hard casual guide is new draft copy: "7 of 10 · A few words", "Talk test: a few words at a time."
- Checked before the reviews: tsc and lint clean; Jest 466. The steady guide back at 5–6, a Hard casual row not counted as hard, the gauge ignoring the effort level, and any length accepted each fail a test. All 28 screenshots match.

### M2b · U9 the Beginner voyage program (proposed 2026-12-19)

**Goal:** generate the 23-session Beginner voyage as data, and build the session the rower rows from any of its entries. Domain and content only: no screens, no database change.

**Assumptions:**
- The numbers are the draft R10 table, R12–R14 and R45, as `docs/review/coach-review.md` sends them to the coach. A coach change is a data edit (KTD16).
- The voyage is an ordered list (KTD17); dates and rowing days don't change it. Which day a session falls on, missed sessions and hard-day spacing (R9, R21) are U11. So the rowing days aren't an input here.
- Easy-row length isn't fixed in the voyage: the card can change it for any session (R15). The voyage says what kind of row each entry is; the session is built at row time from the remembered length.

**Files:**
- `src/domain/program/voyage.ts`: the entry types: a hard session of a week (with week 7's optional fifth push), an easy row with its format and whether it's long, the benchmark row.
- `src/domain/program/generateVoyage.ts`: the table in, the 23 entries out, in order.
- `src/domain/program/planSession.ts`: one entry plus the remembered easy length, coaching mode and the card's choices (short on time, fifth push, a swapped format) gives a `SessionPlan`.
- `src/domain/program/easyRowFormats.ts`: steady, rate ladder and technique row as segment lists, all in the steady zone.
- `src/content/voyages/beginner.ts`, `src/content/benchmark.ts`, `src/content/easyRows.ts`: the draft numbers.
- `src/content/slicePlan.ts`: built from the voyage's week 3 hard session, so the slice and the program can't drift. A test checks it's unchanged.
- Tests in `src/domain/program/__tests__/`, written first (the plan's execution note).

**How it works:**
- **Order within a week:** easy, hard, easy, so two hard sessions are never next to each other in the list. The long row is the week's last easy row. Week 1 opens with the benchmark (the baseline before training); week 8 is the final hard session, then the benchmark.
- **Hard sessions:** the existing `hardSession` builder (10 min warm-up with pickups, pushes and rests, 5 min cool-down) with the week's numbers. Short on time gives 10 min warm-up, one 4′ push at the week's zone, 5 min cool-down: 19 min.
- **Easy rows:** 60–70% of max HR. Formats rotate by easy-row number across the voyage (steady, ladder, technique, steady, ...), benchmark not counted. A swap changes only that session, so later rows keep their format.
- **Long row:** 1.5 × the remembered length, rounded to the nearest 5 min (30 → 45, 45 → 70, 20 → 30).
- **Benchmark:** 12 min at a fixed 20 spm.

**Tests (from the rebuild plan's U9 list, plus):**
- Week 1: one hard session of 4×1′ at 80–85%, 25 min; one easy row at the remembered length; the benchmark; no long row.
- Week 3: 3×3′ / 3′ at 85–90%, 30 min, and one long row. Week 8: the final 4×4′ and the benchmark.
- Exactly 23 entries, and no two hard sessions next to each other.
- Every hard session's planned length matches the table, including week 7 at 47 min with the fifth push.
- Long row lengths 30 → 45 and 45 → 70.
- Three easy rows in a row have three formats; swapping one leaves the next one's format alone.
- Short on time on week 5 gives 19 min and still counts as that week's hard session.
- Every generated session passes `validateSessionPlan`.
- A fixture of all 23 entries, hand-checked against the R10 table.

**Checks:** typecheck, lint and Jest. No simulator run is needed: the slice's plan is checked unchanged, and the 28 screenshots stay as they are; I'd still run them, since the slice's plan moves.

**Two decisions for you:**
1. **The order within a week** above (easy, hard, easy; benchmark first in week 1 and last in week 8). The coach packet asks where the benchmark sits (5c), so this is a draft too.
2. **The technique row.** The drills aren't decided (coach item 2c), and a drill would need a segment the gauge can name, which the rowing screen doesn't have yet.
   - **A (recommended):** U9 builds the technique row as steady-zone blocks with a draft drill list in `easyRows.ts` (pause at the finish, legs only, legs and body, full stroke, a few minutes each). Showing a drill's name on the gauge comes with the rowing screens (U17–U18).
   - **B:** build it as a plain steady row for now, and design the drills once the coach answers.

**Status (2026-12-19): approved with technique row A; built on branch `u9-beginner-voyage`, not committed.**
- Built as planned. One change outside the new files: `timedSegment` now gives any segment the zone it's handed, not only work, so easy rows carry the steady zone. Nothing else passed a zone for a non-work segment, so no existing session changes.
- Short on time "counts as done" needs no extra flag: the row is saved under that hard session's index, which is what moves the voyage on.
- Checked: tsc and lint clean; Jest 442. Rounding the long row down, a fifth push in any week, the rotation restarting each week, and easy rows without a zone each fail a test. The slice's plan is equal to the hand-built one, and all 28 screenshots match.
- **Review (Opus, Fable, Sonnet, Haiku), all fixed:**
  - **Each kind of session has its own planner and choices:** `planHardSession` (as planned or short on time), `planHardSessionWithFifthPush` (takes only a hard session narrowed by `hasOptionalFifthPush`, so week 6 can't ask for one; a `@ts-expect-error` test holds it), `planEasyRow` and `planBenchmark`. Nothing is passed that a kind ignores.
  - **The coach's numbers are data:** the short-on-time push, the long row's 1.5× and 5-minute rounding, and the ladder's steps with their shares and ranges are in `Program`. `plannedMinutes` is gone; the hand-checked list holds the lengths.
  - **The data is checked when the voyage is generated** (`validateProgram`): weeks numbered from 1, one hard session a week, none next to each other, a long row only from week 2 and one a week, the benchmark only in the first and last weeks, at least a minute of full strokes in the shortest easy row, and rowable ladder steps. A test per broken rule.
  - **The technique row names its drills (A′, the recommended option; you didn't choose):** a segment can carry a `drill`, and the gauge shows it in place of "Steady". The warm-up stays "Steady" and the rest is "Full stroke".
  - **The program has an id and version** (`beginner` v1), for U11 to store with the voyage.
  - **The slice takes its entry from the generated voyage** and saves its rows as session 7, week 3's hard session, not 0 (the benchmark).
  - **Tests:** the logic runs on a small test program (uneven ladder shares, a 1.4× long row where nearest and up differ); the Beginner data has its own tests: all 23 sessions, the R10 table for all 8 weeks (pushes, lengths, rests, zones, fifth push), 47 and 19 minutes, and every choice at every easy-row length can be rowed. The swap test that couldn't fail is gone.
  - Checked: tsc and lint clean; Jest 456. The gauge ignoring the drill, adjacent hard sessions allowed, the long row rounding up, week 6's zone swapped, and the ladder ignoring shares each fail a test. The resume flow passes and saves the slice as session 7; all 28 screenshots match.
  - Left for later: an easy row above its zone shows no chip until the 95% ease-off (U17–U18); the rower's own Get seated hold isn't passed to plans yet (U14).

### R1 · The resume card says what Pick up does, and offers to end the row (proposed 2026-12-19)

Your decision on the late pick-up (2026-12-19): **option A**, say it on the card, and keep full credit for the time away.

**Already true, checked in the code; each gets a test that pins it:**
- **One card at most, for the latest unfinished row.** The checkpoint table holds one row (a fixed id), and a new row's first checkpoint replaces the old one.
- **No card after you end a row.** Ending it (End session, or rowing to the end) saves the row and clears its checkpoint in one transaction. A card only appears when the app was left without ending the row: closed, killed, or crashed.
- **One exception, kept on purpose:** if saving the ended row fails and you leave with "Leave without saving", the checkpoint stays, so the card is the only way to still save that row.

**Changes:**
1. **The card says what Pick up does.** As first proposed below; the review changed the wording (see the status).
   - Rowing when the app closed: "0:20 rowed when the app closed, 1 h 5 min ago. Picking it up counts the time since as rowed."
   - Paused when the app closed: "Paused at 0:20. Picking it up starts where it stopped."
2. **"End the row" replaces "Save as Partly rowed".** It saves the row as Partly rowed with the time it had at its last save, without starting it again, and the card goes away. The misfit card gets the same button.

**Files:** `src/features/resume/LeftoverRowOffer.tsx` (wording, button, a time-since helper), its test, `src/__tests__/launchScreen.test.tsx` only if a label it checks changes, `e2e/resume.yaml` (the button label), this file.

**Verification:** tsc, lint, Jest. New tests: the rowing and paused wording, the time since, and End the row saving and clearing the card. Tests pinning one card and no card after an ended row. On the simulator: the `resume` flow with the new label, and a screenshot of the card.

**Status (2026-12-19): approved and built, uncommitted.** A four-model review (Opus, Fable, Sonnet, Haiku) found the first wording wrong in its own example: a row left longer than the rest of its plan is ended at once as completed by Pick up, and the card only said the time since counts. Fixed after it:
- **The card says what you get.** Rowing: "0:20 rowed as of its last save, 3 min ago. Picking it up counts the time since as rowed. Ending it saves 0:20." Past the plan's end: "… Picking it up counts the time since as rowed, so it ends as rowed to the end (30:00). Ending it saves 0:20." Paused: "Paused at 0:43. Picking it up brings it back paused there. Ending it saves 0:43." The misfit card ends the same way. "As of its last save" replaces "when the app closed": a crash can leave the last save up to 10 s before the close.
- **One rule for both.** `restoredSessionMs` in the session machine says where a pick-up resumes; the restore and the card both use it, and tests restore the same checkpoint the card describes (still going, the plan end a second either side, paused).
- **"Ago" stays current.** Worked out at render, refreshed each minute and when the app comes back to the front (each refresh fails its test without it), so it never lags Pick up by more than a minute. The separate read-time state is gone.
- Checked: tsc and lint clean; Jest 421; the `resume` flow passes on the simulator with the new text.
- **Second review (same four models), fixed:**
  - **The plan-end sentence could be up to a minute wrong.** The minute timer ran from when the card appeared, so the plan end could pass between ticks with the card still saying the row goes on. The card now wakes exactly when its words next change: the next whole minute of "ago", or the moment picking up starts to end the row (`nextLeftoverRowChangeWallMs`). A test mounts the card 30 s before the end and sees the sentence change at the end; it fails with a minute timer.
  - **One rule, not half of one.** `pickUpOutcome(plan, checkpoint, wallNowMs)` gives where a pick-up resumes and whether it ends the row at once; the restore and the card both use it, and a test checks the card, the rule and a restored machine agree a second before, at, and a second after the plan end.
  - **No clock with nothing to update.** The clock lives in the running row's card only, and runs only while the launch screen shows: none with no card, a paused row, a misfit or an error, or under the row it picked up. A test fails if a paused card starts one.
  - Not done (you chose the three fixes): a test that the timer and listener are removed on unmount, a Row freely test, the misfit card's comma, and the older plan lines that still say "Save as Partly rowed".
  - Checked again: tsc and lint clean; Jest 425; the `resume` flow passes on the simulator.
- Seen, not fixed: with the card up, the launch screen's centred column runs taller than the screen, so the card's eyebrow sits under the status bar. The card is dev-only (Q1.5) and the home screen (U14) replaces this screen.

### Q1–Q2 · Fixes from the code-quality sweep (proposed 2026-12-18)

Five Opus reviewers swept the codebase on 2026-12-18. The short-term comments all name tracked steps; these are the bugs and drift they found. Out of scope: heart-rate samples lost on a kill (already decided above, revisit at M3) and `/dev/db`'s write in `useMemo` (accepted in M2a).

**Q1 · Bugs (`fix:`), each with a test that fails without the fix:**
1. **The database-ready hook can stick on "not ready"** (`src/services/db/client.ts`). Drop the early exit, and return one of `preparing`, `ready` or `failed` with its error, instead of `{success, error?}`. Its four callers narrow on it.
2. **The audio engine's failure paths** (`src/services/audio/audioEngine.ts`, `useRowingSession.ts`). `load` closes its context when a decode fails; `stop` gives the audio session back in a `finally`; the hook stops an engine whose `start` fails, and reports a failed stop as a stop, not a load. A typed `SOUND_NAMES` list replaces the three casts.
3. **A row picked up while paused shows the wrong reason.** The machine owns the pause reason and the checkpoint stores it; the session's copy and the screen's `?? 'longPress'` go. A dev checkpoint saved before this has no reason and reads as unreadable, so it's offered for Discard.
4. **Three dev screens ship in release builds** (`app/dev/spike.tsx`, `gallery.tsx`, `audio.tsx`). They `require` their screen inside `__DEV__`, like `db` and `rowing`, and `e2e/check-release.sh` gets a marker for each.
5. **The release launch screen offers a pick-up it can't do.** Until U14, the leftover offer shows in dev builds only.
6. **A misfit row is saved with the slice's planned length.** It's saved with no planned length; its message says "before the row started" or "past the plan's end", never "null ms".

**Q2 · Cleanup (`refactor:` and `test:`), no behaviour change except the launch screen's type (see the review below):**
- **Tests:** `useRowingSession` tests use fake timers, not real 350 ms waits, and the Get seated test checks a tick ran; the launch test resets its test-mode flag and spy; Jest's `clearMocks` and `restoreMocks` are on (checked against Jest 30's semantics first), and the hand-written clears go; the drift test removes its temp folder; test databases are closed; shared fixtures (`SECOND`, `MINUTE`, slice moments) move to one testing module that the gallery and tests both import; the misnamed slice-route test is renamed.
- **One source each:** dev files import `describeError`; warning numbers come from `workPositionAt`; `SessionOutcome` is `RowOutcome`; `heart()` uses `FAKE_MAX_HEART_RATE`; `MAX_HEART_RATE_SOURCES` is checked against `MaxHeartRate`; the banner lookup is keyed by `WorkSegmentType`.
- **Small:** `rowingDays` gets one doc comment; `HOLD_EFFORT_AFTER_MS` gets its doc and the count-in beat gets a name; `app/` uses the colour tokens and design `Text`; the rowing screens' literal font sizes become typography variants and a `scrim` token (same values, so the screenshots don't move); `SAIL` and `RestoredStart` stop being exported; `Card`'s children are optional; the audio check clears a stale timer; the other-audio module gets its docs and an `import type`; the e2e scripts keep a `JAVA_HOME` you've set.

**Files:** about 45, most of them a line or two. Q1 touches `client.ts` and its 4 callers, `audioEngine.ts`, `useRowingSession.ts`, `sessionMachine.ts`, `checkpoint.ts`, `rowingSession.ts`, `RowingScreen.tsx`, 3 dev routes, `check-release.sh`, `app/index.tsx`, `leftoverRow.ts`, `LeftoverRowOffer.tsx`, and their tests.

**Verification:** `npx tsc --noEmit && npm run lint && npx jest` after each item; `npm run check:release`; `npm run e2e:resume` and `e2e:db` on the simulator; all 28 screenshots match (Q2's typography change must not move a pixel). Commits: one per Q1 item, then Q2 in two (tests, then code).

**Status (2026-12-18): approved and built, uncommitted.** Checked: tsc and lint clean; Jest 399; each Q1 test fails without its fix; `check:release` passes, and fails for each dev screen with its old route; the `db` and `resume` flows pass on the simulator; all 28 screenshots match with 0 pixels changed.
- **Arena, Q1.2 (audio engine):** three candidates (Opus, Fable, Sonnet) converged on one shape: a typed `SOUND_NAMES`, `.then(onLoaded, onLoadFailed)` so only a failed load says "load", a failed start stopping its engine, and stop failures reported as stops. Base: Opus's, which keeps the buffers a record built without casts. Grafted from Fable's: `cleanUpAndRethrow`, so when closing the context (or giving the session back) fails too, the error names both instead of one replacing the other. Rejected: Fable's `Map` of buffers (a runtime throw at every lookup) and Sonnet's nine-way destructure (the names written out four times). No judge: the three agreed.
- **Arena, Q1.3 (pause reason):** all three moved the reason into the session machine and the checkpoint. Base: Opus's, the judge's pick (Sonnet judging): its `SessionStatus` union has no `null` on other phases and no reachable throw, `PauseReason` gets its own module (no import cycle), and a full `RowingScreen` render proves the copy after a kill. Grafted from Fable's: the session test now goes through the real save path (pause, `checkpoint()`, JSON, `parseCheckpoint`, restore); writing `'longPress'` instead of the reason fails it. Rejected: Fable's `pauseReason: null` on every other phase, and Sonnet's parallel fields guarded by throws.
- **Changes from the plan:** `SECOND` and `MINUTE` now live once in `src/domain/time.ts` (they were in 12 files); the slice moments stay in `src/dev`, since they are the gallery's states and the tests use them on purpose. Release-check markers must be ASCII-only strings: Hermes keeps any other string as UTF-16, where the search can't see it. `restoreMocks` in Jest 30 puts back only spies, checked in `jest-mock`. The audio check's stale-timer fix has no test: the dev screen has none, and one would need the audio engine mocked for a screen no rower sees.
- **Review (2026-12-18, four models: Opus, Fable, Sonnet, Haiku):** all six Q1 fixes held. Fixed after it, each with a test that fails without it unless noted:
  - **Misfit wording:** `checkpointMisfit` returns a typed reason (`beforeStart`, or `pastEnd` with both times), and the feature words it in minutes and seconds ("It runs past the end of its row: 31:30 of 30:00."). `readLeftover` gives each leftover the planned length it is saved with, so the save no longer re-checks the plan; `RowRecord.plannedMs` documents null as Row freely or a misfit.
  - **Start and stop both failing:** the hook stops a failed engine first, then reports once, naming both errors.
  - **Audio `load`:** every decode settles before a failure closes the context (`settledSoundRecord`), so nothing decodes on a closed context; the `Map` and its unreachable throw are gone, and `SOUND_FILES` is the one list of names. The class's doc comment is back on the class.
  - **Lists checked both ways:** `PAUSE_REASONS` defines the reasons once (the check and the parse error are built from it), and a compile-time check refuses a max-HR source the list leaves out (checked by deleting one). `PauseReason` has one import path.
  - **Test databases close after unmount:** component tests unmount before the connections close, so a write during unmount finds its database open.
  - **One way between domain folders:** `RowOutcome` moved to `domain/session/outcome.ts`, so `session` no longer imports `rows`.
  - **A note, no test:** `waitFor` and `findBy*` don't work under the hook tests' partial fake timers.
  - **Launch screen, a deliberate visual change** (not "no behaviour change", as first written): the title is the serif headline, the test-mode note the caption, and now the links the body type. Checked on the simulator; the 28 baselines don't include it.
  - **Not done:** `{ cause }` on combined errors, `DatabaseCheckScreen`'s memo depending on the whole state object (harmless with the real hook), and wording the Q1.3 commit as ahead of interruption pauses (nothing outside tests pauses for an interruption yet).
  - Checked again: tsc and lint clean; Jest 405; `check:release`; the `db` and `resume` flows; all 28 screenshots match.

### M2a′ · U8 part 2: checkpoints during a row, saved rows, and the resume offer (proposed 2026-12-16, approved 2026-12-17 with option A)

U8's other half: "the session checkpoint is written every 10 s and cleared on completion. On launch, a leftover checkpoint offers to resume or saves the row as Partly rowed." M2a built the storage; nothing writes to it yet.

**Decisions for you:**
1. **Which row gets saved, with no voyage yet.** The only row today is the dev slice, and voyages begin at onboarding (U13). Every saved row needs a voyage.
   - **A (recommended):** the slice saves into a dev voyage, started on its first save, as session 0 on the 4x4 path. It's throwaway data in dev builds only; U13 starts the rower's real voyage, which becomes the current one. The wiring is built for any row now, so U9 and U14 only hand it a different voyage and session.
   - **B:** wait. Build U9 first and wire saving when U13 and U14 exist. Nothing would be checked on a real row until then.
2. **Heart-rate samples after a kill.** Samples stay in memory and are saved with the row at its end, so a kill loses them; the checkpoint doesn't carry them. Nothing reads a strap until M3 (U21), so I'd revisit then, not grow the checkpoint every 10 s now.

**What changes:**
- **Saving during a row** (`src/features/rowing/useRowRecording.ts`, new, used by `useRowingSession`):
  - Once Get seated ends, the row's wall-clock start is fixed; that time names the row (M2a's `rows_voyage_start`).
  - A checkpoint is saved every 10 s while rowing or paused, through the machine's existing `toCheckpoint`, and at once when the app goes to the background, since that's when iOS kills it.
  - When the row ends, completed or ended early from the pause sheet, the row is saved with its outcome, times and samples; `saveRow` clears its checkpoint in the same transaction. Enjoyment and distance stay empty until the session end screen (U20).
  - A save that fails shows on the screen, as the sound error does now, and the row carries on.
  - Only a real-time row records. The sped-up test pace (G7a) keeps time on a fake clock, which the wall-clock checkpoint can't follow.
- **Heart samples** (`rowingSession.ts`): the readings it already takes once a second are also kept, by session time, for the saved row.
- **Picking a row back up** (`rowingSession.ts`, `useRowingSession.ts`): the session can start from a checkpoint through the existing `restoreSessionMachine`. Time away counts as rowing unless the row was paused, as M1 decided. A row that would have ended while the app was closed ends at once on resume and shows the end card.
- **Launch** (`app/_layout.tsx`, `app/index.tsx`, `src/features/resume/`):
  - The root layout starts the migrations as the app opens but doesn't hold back the navigator, so deep links (the screenshot run) still work. Screens that read the database wait for them; a failed migration shows an error screen, not an empty app.
  - The launch screen reads the checkpoint. If there is one, it offers: **Pick up the row** (opens the slice from the checkpoint) or **Save as Partly rowed** (saves the time rowed so far, then clears it).
  - A checkpoint that can't be read is reported with a button to discard it, never dropped silently.
  - **Open for U13 from M2a:** what launch does if the reference check fails after a migration. Here it shows the error screen.
- **`app/session/slice.tsx`:** takes `?resume=1` to start from the saved checkpoint.

**Tests:**
- Recording, against the in-memory test database and a fake clock: no checkpoint during Get seated; one every 10 s while rowing and paused; one on going to the background; the finished row saved with its samples and its checkpoint gone; an early end saved as Partly rowed, which doesn't move the ship; the sped-up pace saves nothing; a failed save is reported.
- Resume: a session restored from a checkpoint continues at the saved time plus the time away, emits no cue twice, and ends at once when the time away runs past the plan.
- Launch: no offer without a checkpoint; the offer when there is one; Save as Partly rowed stores the time rowed and clears the checkpoint; Pick up opens the slice to resume; an unreadable checkpoint is shown with Discard; a failed migration shows the error screen.
- **On the simulator** (`e2e/resume.yaml`, `npm run e2e:resume`): start the slice, Start now, row 15 s, kill the app, relaunch, see the offer, pick the row up, and check the clock is past 0:15. A second run takes Save as Partly rowed and checks the offer is gone.
- **On your phone:** the same by hand, after `npm run ios:device`.

**Files:**
- New: `src/features/rowing/useRowRecording.ts`, `src/features/resume/` (the offer and its test), `e2e/resume.yaml`, and tests beside each.
- Changed: `rowingSession.ts`, `useRowingSession.ts`, `RowingScreen.tsx`, `app/_layout.tsx`, `app/index.tsx`, `app/session/slice.tsx`, `package.json` (the e2e script), and their tests.

**Verification:** `npx tsc --noEmit && npm run lint && npx jest`; `npm run e2e:resume`, `npm run e2e:db` and `npm run check:release` on the simulator; all 28 screenshots still match, since the rowing screens don't change; then the phone check.

- **Status (2026-12-18): approved with option A; built, reviewed and committed (`e66badf`). Phone check passed 2026-12-18 (you): a reload mid-row brought back the Unfinished row offer.** Changes from the plan:
  - The recorder is a class, `src/features/rowing/rowRecorder.ts`, driven from `useRowingSession`'s tick rather than its own hook: saving from an effect would set state there on a failed save, which the React lint rule refuses.
  - `app/_layout.tsx` is unchanged. Each screen that reads the database (the launch screen's offer, the slice route) starts the migrations through the one shared handle, so nothing holds back the navigator.
  - Rows are saved in whole milliseconds: the phone's monotonic clock counts fractions, which the first simulator run stored (`rowed_ms` 43348.56). The start time, time rowed and sample times are rounded where the recorder builds the row.
  - New Jest tests beyond the plan: the slice route (real-time rows record, the sped-up pace doesn't, `?resume=1` picks up or says why it can't), and Pick up on the launch screen opening `/session/slice?resume=1`. The launch screen's own test stubs the offer, which needs the router.
  - **Open for U14:** a new row started while a leftover checkpoint is waiting replaces that checkpoint, so the leftover row is lost unsaved. The launch screen shows the offer first, but a deep link to the slice skips it. Home (U14) should settle the offer before it starts a row.
  - **Checked:** tsc and lint clean; Jest 369. Removing any of these fails a test: the sped-up pace's opt-out, the checkpoint on leaving the app, the checkpoint at a pause, the 10 s timer's reset, the unreadable-checkpoint report, the strap samples, the restore, the offer's re-read after an action, the rounding. `e2e/resume.yaml` passes on the simulator: a row killed at 0:20 is offered, picked up 23 s later at 0:43 (time away counted), then killed while paused and saved as Partly rowed; the database holds that row and no checkpoint. `npm run e2e:db` and `npm run check:release` pass; all 28 screenshots match. The flows ran with `maestro --device` on "Nor4x4 screens", since a second simulator is booted.
- **Review (2026-12-17, four models): fixes applied.**
  - **A failed save of the finished row is retried** (all four found it): the recorder counts the row as saved only once the write lands, and tries again a second later while the end card is up. Before, it tried once, and the leftover offer could then save a completed row as Partly rowed.
  - **A failed checkpoint is retried after 1 s, not 10 s,** and a pause or resume counts as saved only once its write lands, so a kill while paused can't resume as rowing. Only a failed save holds the next one back.
  - **"Saving the row failed" clears** once a later save lands.
  - **A checkpoint the plan can't be picked up from is reported, not crashed on:** `readLeftover(db, plan)` checks it with `checkpointMisfit`, the same check `restoreSessionMachine` makes, and the slice's resume now reads through `readLeftover` too, so the two can't disagree.
  - **A database error is kept apart from an unreadable checkpoint:** `readCheckpoint` throws `UnreadableCheckpointError` only for a stored value it can't read. Any other error shows "The app's data couldn't be read" with Try again, never Discard.
  - **A double tap on Pick up opens the row once:** the button is turned off after the first press until the launch screen shows again.
  - Errors on the offer read "Saving it failed: …" through one shared `describeError`. The offer takes the plan, not its length, and `SLICE_PLANNED_MS` is gone.
  - **Checked after the fixes:** tsc and lint clean; Jest 376. Removing any of these fails a test: the retried final save, the retried pause save, the notice clearing, the plan check, the database-error split, the double-tap guard. On the simulator, `e2e/resume.yaml` passes again (offered at 0:20, picked up at 0:43, saved as Partly rowed with 43598 ms and no checkpoint left), and so do `e2e/db.yaml`, `npm run check:release` and all 28 screenshots. Two earlier runs crashed in the simulator's audio service (`AURemoteIO` RPC timeout, in `AudioContext.resume`), not in the app's code; the third run was clean.
- **Second review (2026-12-17, four models): fixes applied.**
  - **The save notice no longer clears on a tick that saved nothing** (all four found it; it blinked off 100 ms after each failure). The recorder's methods return `'saved'` or `'nothing'`, and the notice clears only on `'saved'`. The hook test now runs real ticks after a failure.
  - **A row that started and ended while the app was away is saved** (Opus, Fable): the recorder dates the start from the session's own clock (`msSinceStart`), not from the first rowing tick it sees.
  - **The end card says when the row isn't saved yet,** and its button reads "Leave without saving" until the save lands.
  - **A checkpoint its plan can't pick up gets its own card,** "An unfinished row can't be picked up", with Save as Partly rowed and Discard, instead of being called unreadable.
  - **A failed action's error stays on the "data couldn't be read" card.** The offer reads "rowed, as of its last save".
  - **The recorder times its saves and retries on the monotonic clock,** so a wall clock set back can't stall them; the wall clock only dates what it saves.
  - **Still a gap:** leaving the app during Get seated saves no checkpoint (the row has no state to save until it starts), so a kill while away there loses the row. Coming back without a kill now saves it.
  - **Checked:** tsc and lint clean; Jest 381; removing the fix fails a test for the notice, the away-start, the clock set back, and the action error. `e2e/resume.yaml` passes (offered at 0:20 "as of its last save", saved as Partly rowed, no checkpoint left), `npm run check:release` passes, all 28 screenshots match.
  - **Open, your call:** a row picked up long after a kill counts all the time away as rowed (the M1 rule), so it can save as completed and move the ship. The choices: say so on the card, cap the time away, or not offer Pick up past the planned length.

### M2a · U8 part 1: the database and its repositories (proposed 2026-12-15)

What's stored on the phone (KTD4, KTD20, R64), behind repositories that take and return domain types only; nothing above `src/services/db/` sees SQL. Wiring the checkpoint into a live row and the resume offer on launch is M2a′, a separate step, since it touches the rowing screen.

- **Packages:**
  - `npx expo install expo-sqlite` (SDK 58: 58.0.19). Native, so the phone needs a rebuild (`npm run ios:device`). The plugin goes in `app.config.ts` with its defaults.
  - `drizzle-orm` 0.45.4 (latest stable) and `drizzle-kit` 0.31.11, not the 1.0 release candidate the Drizzle docs now show: an RC moves under us, and 0.45 has the Expo driver and migrator.
  - Dev only: `better-sqlite3` and `@types/better-sqlite3`, so repository tests run under Node through Drizzle's driver swap (KTD4).
  - `babel-plugin-inline-import`, with a new `babel.config.js` (the `inline-import` plugin for `.sql`) and `metro.config.js` (`sql` in `sourceExts`), so the generated migrations bundle into the app; Drizzle's Expo setup needs both.
- **Tables** (`src/services/db/schema.ts`, migrations generated by `drizzle-kit generate` with `driver: 'expo'` into `src/services/db/migrations/`):
  - `profile`, one row: path, name, level, age or known max HR, the max-HR source, the medication flag, the date the safety warning was last acknowledged, rowing days, the remembered easy-row length, the last casual effort and length, sound settings, the stroke-demo flag, the hold time.
  - `onboarding_draft`: moved to U13 after the review (see below).
  - `sessions`: date, path, which session (voyage position or casual), planned and rowed length, completed or Partly rowed, enjoyment (1–5 or none), entered distance, average and peak HR. Everything R63's CSV needs.
  - `hr_samples`: session, time into the session, bpm.
  - `checkpoint`, one row: the existing `SessionCheckpoint` (`src/domain/session/checkpoint.ts`) plus which session it belongs to; read back through `parseCheckpoint`.
- **Repositories** (`src/services/db/repositories/`): profile, voyage (route position is the count of completed rows, KTD17; Partly rowed and Row freely don't count), sessions (with their samples), checkpoint (save, read, clear).
- **Opening the database:** `src/services/db/client.ts` opens it with `openDatabaseSync` and runs the migrations at launch; a failed migration shows an error screen saying so, not an empty app.
- **Tests** (`src/services/db/__tests__/repositories.test.ts`, on an in-memory `better-sqlite3` database with the real migrations), the U8 scenarios:
  - a profile saved then read is identical, including the medication flag and the last casual effort and length;
  - a session with 300 HR samples reloads all of them in order;
  - a Partly rowed session is stored but doesn't move the route position;
  - a checkpoint saved, read and cleared; a stored checkpoint that `parseCheckpoint` rejects is reported, not ignored;
  - running the migrations twice changes nothing.
- **On-device check:** a dev route, `/dev/db`, runs the migrations and a round trip on the real `expo-sqlite`, and shows "Database OK" or the error. A Maestro flow (`e2e/db.yaml`, `npm run e2e:db`) opens it on the simulator and asserts the line, then the same by eye on the phone after the rebuild. Like `/dev/rowing`, it's left out of release builds (`e2e/check-release.sh`).
- **Risk to check first:** the repositories have to type-check against both drivers (Expo's and `better-sqlite3`'s Drizzle databases are both synchronous but differ in their result types). If one repository type can't serve both without casts, I stop and report before going further.
- **Files:** `package.json`, `app.config.ts`, `babel.config.js`, `metro.config.js`, `drizzle.config.ts`, `src/services/db/` (schema, client, migrations, repositories, tests), `app/dev/db.tsx` and its test, `e2e/db.yaml`, `e2e/check-release.sh`, `.gitignore` if drizzle-kit writes anything local.
- **Verification:** `npx tsc --noEmit && npx jest && npm run lint`, `npm run e2e:db` on the simulator, `npm run check:release`, then `/dev/db` on the phone after `npm run ios:device`. The existing Jest tests and the 28 screenshot baselines still pass, since nothing on screen changes.
- **Status (2026-12-18): committed (`53efc99`). Phone check passed 2026-12-18 (you): Database check, a link added to the launch screen since Safari won't open `nor4x4://`, shows "Database OK".** The risk check passed first: both drivers' Drizzle databases fit one `Database` type with no casts. Changes from the plan:
  - The migrations run when `/dev/db` opens, not at launch. Holding the root layout back until they finish would stop Expo Router mounting the navigator that handles deep links (the screenshot run opens `/dev/rowing?state=…` that way), and no screen reads the database yet. Launch-time migration, and its error screen, come with the first screen that does (U13).
  - Avg and peak HR aren't stored; they come from the samples. Route position is per voyage, and a restart starts a new voyage.
  - The plan's `sessions` repository is `rowRepository`, matching the domain's `RowRecord`.
  - The running Metro had to restart to pick up `metro.config.js` and `babel.config.js`.
  - **Checked:** tsc and lint clean; Jest 326 (17 new). Dropping either route-position filter, or the check's rollback, fails a test. `npm run e2e:db` shows "Database OK" on the rebuilt simulator; `npm run check:release` passes; all 28 screenshots match their baselines.
- **Review (2026-12-15), four models; fixed before commit:**
  - **Double-counted stop.** `saveRow` clears the checkpoint in the same transaction, so a kill between save and clear can't leave both. (Its first guard, one completed row per voyage session, was replaced in the second review: R60 repeats sessions.)
  - **Untested all-or-nothing save.** A new test fails a sample in the second batch, after the row is in, and expects no row, no samples and the checkpoint kept.
  - **Foreign keys during migrations.** Drizzle runs migrations in one transaction, where `PRAGMA foreign_keys` is ignored, so a later rebuild of `rows` would cascade-delete the samples. `migrateWithForeignKeysOff` (`database.ts`, used by the app and the tests) runs them with keys off, then on, then `foreign_key_check`. A test rebuilds `rows` and keeps its samples.
  - **One row identity.** The checkpoint stores which row it is as the same checked columns as `rows`, through one mapping (`rowIdentity.ts`); only the `SessionCheckpoint` stays JSON.
  - **Value sets defined once** in the domain (`as const`), with the schema's enums and CHECKs built from them. Booleans, sound levels (0–1) and samples are checked; rowing days are a 7-bit mask.
  - **Your call, taken:** the onboarding draft is out until U13, typed against real steps. `getDatabase()` throws until the migrations succeed. `/dev/db` now round-trips the profile, the checkpoint, a voyage, a row with 600 samples, the route position and the checkpoint's clearing.
  - Migration `0000` was regenerated, not followed by a `0001`: nothing outside this branch holds data. The simulator's database was deleted, and Metro restarted with `--clear`: it had cached the old inlined SQL, since `migrations.js` didn't change. A new migration changes that file, so this only bites a regenerated one.
  - Left for later: `readRows` loads every sample, one query per row; the first list screen (U14) gets a read without samples. `/dev/db`'s rolled-back write in `useMemo` isn't the template for U13's launch screen.
  - **Checked:** tsc and lint clean; Jest 329. Removing the transaction, the checkpoint clear, or the keys-off step each fails a test. `npm run e2e:db` shows "Database OK" on the simulator; `npm run check:release` passes; all 28 screenshots match.
- **Second review (2026-12-16), four models; fixed before commit:**
  - **Repeats are real rows.** R60's Ease back in, the 28-day step back and KTD17's switch to 4x4 all complete a plan session again in the same voyage, which the one-completed-row-per-session index refused, losing the row. A row is now known by its voyage and start time (`rows_voyage_start`, every kind, casual included). The checkpoint stores its voyage and the row's start time, and `saveRow` clears only that row's checkpoint. A double tap or a resume saves the same start and is refused; a repeat starts later and moves the ship.
  - **NULLs passed the identity CHECKs**, since SQLite passes a CHECK that comes out NULL: a voyage row with no index, a casual row with no effort or length, half a last casual row. Each comparison now says `is not null`, and `readProfile` throws on half a last casual row.
  - **A failed open couldn't be retried** in the same launch (`??=` stored the rejection after the catch's reset). `databaseHandle.ts` now holds that state, retries after any failure, and has tests; a failed attempt closes its connection.
  - **Foreign keys:** turned back on in a `finally`; `foreign_key_check` runs only when a migration was applied, not on every launch. Tests: a row for an unknown voyage is refused, a migration leaving a dangling reference throws, keys are on after a failed migration. `/dev/db` checks `PRAGMA foreign_keys` reads 1 on the phone.
  - **Schema drift:** a test generates into a copy of the migrations and fails if `schema.ts` would need a new one.
  - **Smaller:** `MAX_HEART_RATE_SOURCES` in the domain; max HR and age positive, distance not negative; rowing days documented as a set; the route count no longer falls back to 0; `e2e/db.yaml`'s comment brought up to date.
  - Open for U13: what the launch screen does if `foreign_key_check` fails after a migration (it reports once; the next launch has nothing to apply and skips the check).
  - **Checked:** tsc and lint clean; Jest 343. Removing the keys-on `finally`, the reference check, the row-matched clear, or the handle's deferred start each fails a test; adding a domain value without generating fails the drift test. `npm run e2e:db` shows "Database OK" on the simulator (Metro restarted with `--clear` and the simulator's database deleted, for the regenerated `0000`); `npm run check:release` passes; all 28 screenshots match.


# PLAN — M1 · Rowable slice (U1–U7)

**Status (2026-11-19):** Phases A–F done, and G1–G5 done. The G6 build steps are also pushed:
- G6a: the stroke-rate range.
- G6b: warnings before pushes and pickups.
- G6b′: silent while away, with warnings sent as notifications. Phone-checked.
- G6b″: a "Row still going" notice. Commit 41b6079. Phone-checked 2026-11-19.
- G6c: pickups get the push's screen cues. Commit 21a67c9. Phone-checked 2026-11-19.

Every G6 build step is phone-checked.

Then row the slice and log each row in `docs/spikes/rowable-slice.md` for the M1 go/change verdict. G7 waits for that verdict.

**Status (2026-11-05, kept for history):** Phase A done (packet ready; you still need to find and send it to a coach). Phase B done, with the review fixes applied. Phase C done: all five device checks pass, and ducking uses the switch-options release (`docs/spikes/native-modules.md`). Phase D done: the session engine and fake sensors, with tests. Phase E done: tokens, fonts and the slice's components, reviewed and checked on the phone. Cues without voices done. Phase F done (2026-11-05): `docs/design/sound-spec.md` and the slice sounds in `assets/audio/`, built by `docs/design/tools/build_sounds.py`. Phase G under way: G1 to G4 done (slice plan and ease-off, audio engine, overlays, painted scene); G5 done (the drum's lead-in; the session screen at `app/session/slice.tsx`). Now G6: row the slice and log each row in `docs/spikes/rowable-slice.md`, then the M1 go/change verdict.

Goal: reach the M1 gate in `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`. One hardcoded session (week 3 Beginner, 3×3′, 30 min) with the scene, drum, horn and crew is rowed on a real erg by you 3–5 times and by two other rowers once each. The go/change verdict goes in `docs/spikes/rowable-slice.md`.

## Done · cues without voices (Phases A–B, completed 2026-11-04)

**Decision (from you, 2026-11-04):** no human voice at all. The crew calls "Heave!" and "Hold!" become sounds, and every cue gets a clear on-screen notice. This replaces S6 ("Crew calls in English") from 2026-10-31.

| Moment | Sound | On screen (banner, plus the existing visual) |
|---|---|---|
| Get seated, last 5 s | Five drum beats | Big 5-4-3-2-1 |
| Push or pickup in 10 s | None (G6b) | "Ready oars" (push) or "Pickup coming" (pickup) + edge pulse, until it starts |
| Push or pickup in 6 s | War horn (was 10 s before pushes only; G6b) | The 10 s warning, still up |
| Push starts | **Double drum strike**, then the drum lifts to push tempo (was "Heave!") | "Pull" |
| 90 s into a push, effort mode | **A short distinct signal**, chosen in the Phase F listening test (candidates: wooden clapper, single gong stroke) (was "Hold!") | "Hold this effort" |
| Push ends | One low horn note + drum slows | "Rest" |
| Above 95% max for 15 s | Three bell strikes | "Ease off ▲" + charcoal border glow |
| Session ends | Landfall sound | Session complete |

On-screen notices: each banner shows for about 3 s, large enough to read at 1 m from the erg, and appears at the moment its sound plays (built in U7 as SignalBanner). Nothing here depends on sound being on, so Silent mode keeps every cue.

### Phase A — Docs
- `docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`: R30, R40 table, AE7, the "no spoken voice" line and R41's list of signals; S6 marked superseded.
- `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`: KTD9's signal list, the push cue timeline, U3, U7 and U19 cue lists.
- `docs/review/coach-review.md`: the "Hold!" wording.
- `PLAN.md`: Phase F drops "record the crew calls" and adds the two new sounds to the shortlist.

### Phase B — Code
- `src/domain/session/sessionMachine.ts` and its test: rename the cue kinds `heave` → `pushStart` and `hold` → `holdEffort`, so the names describe the moment, not a voice. No behaviour change.

### Crew murmur (decided 2026-11-04)
- R38's "crew murmur during work" stays as **wordless ambience**: low effort grunts and exhales on the stroke over a quiet murmur, with no intelligible words. It drops about 6 dB with the rest of the ambience when the rower's music plays (R41) and carries no cue. Phase F's listening test offers 2–3 versions mixed under the drum and sea; each pick's licence is checked before it ships.
- Phase A also updates R38 to say "wordless".

### Verification
```
grep -rn -i -E 'heave|hold!' docs/brainstorms docs/plans docs/review src   # only the superseded S6 note remains
npx tsc --noEmit && npm run lint && npx jest
```

## What I can do here, and what needs you

| Unit | I can do | Needs you |
|---|---|---|
| U1 coach review | Write the review packet | Find the coach, send it, bring back the answers |
| U3 sound | Write the sound spec, shortlist CC0 or royalty-free files with licences | Pick the files by listening test |
| U4a scaffold and spike | Expo project, strict TS, Jest, lint, test mode, the spike screen and the Swift module | Xcode selected, Apple signing, run the 5 checks on your iPhone with Spotify |
| U2 design spec | Nothing in M1: it doesn't block the slice (U5 needs only the slice's tokens) | Held until M2 |
| U4b strap and Health | Spike code | An H10 strap and the phone. **Not needed for the M1 gate**; I'd hold it until before M3 |
| U5 tokens | Tokens, fonts and the slice's components, with tests | Compare the gallery screen with the boards |
| U6 session engine | All of it: pure TypeScript, test-first | Nothing |
| U7 slice | Scene, audio engine, rowing UI | The device build, and the rows on the erg |

## Toolchain found on this Mac (2026-11-02)

- Node 25.9, npm 11.12. Expo SDK 58 (58.0.23 after `expo install --fix` on 2026-11-03), matching KTD1.
- Xcode 27.2 (Swift 6.4.2), selected with `xcode-select`. Xcode 26.2 could not compile `expo-modules-jsi` 58.0.22.
- CocoaPods 1.17.0 and Maestro 2.12.1 from Homebrew. Maestro needs `JAVA_HOME=/opt/homebrew/opt/openjdk@21`. The EAS CLI waits for M3 (run as `npx eas-cli@latest`).
- Signing: free Personal Team; the profile expires after 7 days.

## Proposed defaults (change any before I start)

1. **Project location:** the Expo app lives at the root of `nor4x4-app`, beside `docs/` (as the build plan's Output Structure says).
2. **Package manager:** npm.
3. **Bundle ID:** `com.dsh971.nor4x4`. Display name "Nor4x4".
4. **Builds:** local `npx expo run:ios --device` dev builds for M1; EAS only for TestFlight in M3.
5. **Lint:** ESLint with `eslint-config-expo`, plus Prettier. No `any` (`@typescript-eslint/no-explicit-any` as an error).
6. **Order:** U6 before U5, because the engine is pure TypeScript and fully testable here, and U7 needs both.
7. **U4b waits** until before M3, as its own dependency line allows.

## Phase A — U1 review packet

- Create `docs/review/coach-review.md`: the Beginner table (R10), easy-row formats (R13, R14), zones (R57), the benchmark (R45), the warning wording and medication question (R5), the long-break tiers (R60), and the three questions. Results section left for the answers.
- Verify: every number in the packet matches the requirements (a script compares the zone, week and benchmark values).

## Phase B — U4a scaffold and test plumbing

- `create-expo-app` (SDK 58, TypeScript), Expo Router, strict `tsconfig.json`, Jest (`jest-expo` for components, Node for domain), ESLint and Prettier, `app.config.ts`, `eas.json`.
- `src/dev/testMode.ts` (KTD18) with its test: off in release, on when `EXPO_PUBLIC_TEST_MODE` is set in dev (`npm run start:test`).
- `app/index.tsx` is a launch screen so the router can boot; U14 deletes it when `app/(main)/index.tsx` takes the `/` route.
- Verify:
  ```
  npx tsc --noEmit
  npx jest
  npm run lint        # eslint .
  npx expo-doctor
  ```

## Phase C — U4a native spike (needs your iPhone)

- C1: install Maestro; Skia and react-native-audio-api config plugins, background audio, the `modules/other-audio` Swift module, and a dev-only spike screen that runs the five checks (two loops plus a one-shot over Spotify; 20 ducked cues with the screen locked; the other-audio hint; Silent mode suspend and recover; a full-screen shader at 60 fps).
- C2: you run them; I write the results and the ducking decision (KTD9) into `docs/spikes/native-modules.md`.
- Verify: `npx expo run:ios --device` builds; the spike doc records all five results.

## Phase D — U6 session engine (test-first)

- `src/domain/session/` (plan, machine, clock, summary, checkpoint) and `src/domain/sensors/` with fakes, exactly as U6 lists.
- Every test scenario in U6 written first, including AE9, AE10, AE11 and the 40-minute simulated session.
- Verify: `npx jest src/domain` passes, `npx tsc --noEmit` clean.

## Phase E — U5 slice tokens and components

- `src/design/tokens.ts` and `typography.ts` from Shuimo, Noto Serif SC and Inter in `assets/fonts/`, and the components the slice needs: Text, Button, IntervalShape, ZoneChip, ProgressStrip, ShipIcon. The rest of U5 waits for M2.
- Tests: the IntervalShape ratio and empty list, ZoneChip word-plus-shape at 22 pt, contrast of every text-on-surface pair.
- A dev-only gallery screen to compare with the boards.

## Phase F — U3 sound spec and slice assets

- `docs/design/sound-spec.md`: every ambience and signal with its visual twin, loudness targets, loop lengths, format, source and licence.
- A shortlist of CC0 or royalty-free candidates for the slice set (horns, bells, drum hit and loop, push-start strike, hold signal, calm sea, wordless crew murmur), for you to pick by listening test. No voices to record.
- Brief from the 2026-11-04 listening test: the horn is horn-5 "war horn" (deep, with a growl and a valley echo), and the drum is drum-1 "taiko", one hit per stroke at the catch. The stand-ins are synthesized in `src/dev/spike/tones.ts`. Bells are still to choose.
- Picks so far (listening tests, 2026-11-04):
  - Horn: horn-5 "war horn" (synthesized, `war_horn` in `build_sounds.py`; the stand-in in `src/dev/spike/tones.ts` was deleted in G2).
  - Drum: drum-1 "taiko", one hit per stroke at the catch (synthesized).
  - Hold signal: wood-3 "oar shafts clack", two hollow wood knocks, solo with no drum (synthesized, `hold_signal` in `docs/design/tools/build_sounds.py`).
  - Ease-off bells: H1, "chromatic handbells 12 tones g1" by radwoc (https://freesound.org/people/radwoc/sounds/370007/, CC0, 48 kHz/24-bit studio WAV), its single-tone strike played three times 0.6 s apart. Synthesized bells were rejected; the original WAV needs a free Freesound account to download. The original is downloaded and cut (2026-11-05).
  - Push-start strike: strike-1 "double taiko", two quick taiko hits, solo (synthesized, `push_start_strike` in `build_sounds.py`).
  - Drum during signals: the drum pauses while a signal plays and picks up on the next stroke (audition B).
  - Push-end horn: end-2 "falling war horn", the war horn whose pitch sags five semitones over its last 1.5 s, so it can't be mistaken for the push warning (synthesized, `push_end_horn` in `build_sounds.py`, 2026-11-05). Replaced by the end gong on 2026-11-20 (G6d).
  - Rejected: a crowd send-off before the row (Jorvik parade, 2026-11-05). It would blunt the war horn, mask the count-in and wear thin with repetition.
  - Calm sea: S2, "lake waves lapping at boats" by kyles (https://freesound.org/people/kyles/sounds/637945/, CC0).
  - Wordless crew: C2, "men murmuring" by craigsmith (https://freesound.org/people/craigsmith/sounds/480808/, CC0), 8 dB under the sea as heard, with both loudness-matched first (audition `S2+C2-crew-minus-8dB`, 2026-11-05).
- Verify: every cue the U6 engine emits has a named asset and licence in the spec.

## Phase G — U7 rowable slice

- `app/session/slice.tsx`, the first-pass InkScene and AudioEngine on their final interfaces, CornerGauge, ProgressStrip, SignalBanner, EaseOffGlow, GetSeated with the stop line, and long-press pause.
- Gauge digits sit in fixed-width cells: Noto Serif SC has no tabular figures, so a bare countdown would shift sideways each second (Phase E review, 2026-11-04).
- Tests: U7's three gauge scenarios.
- You row it; `docs/spikes/rowable-slice.md` records each row and the go/change verdict. **M1 gate.**

### Detailed plan (approved 2026-11-05)

Decided 2026-11-05: the phone sits **landscape** on your holder, so the slice polishes landscape (board 3.2) first. The scene is **drawn in code** with Skia from the boards; real art can replace it after M1.

Decided in the G3 review (2026-11-05):
- **The stop line uses R61's wording**, not the boards' shorter question: "Stop and rest if you feel chest pain or pressure, dizziness, unusual breathlessness, or palpitations." The boards are out of date on this line.
- **Ease-off only where bpm leads.** In an effort-mode session bpm can't be trusted (KTD21), so a strap reading above 95% shows no glow or chip, and G5 must keep the bells silent too. The slice's fake heart-rate trace rows as a heart-rate plan.
- **No crew grunts in the slice (2026-11-05).** Grunts on every stroke (ShangusBurger 764048, CC0) were auditioned and left out: they repeat about 80 times a push, a faint mix likely vanishes under the erg's flywheel, and the murmur already says "crew". The slice keeps clip A: drum, sea and murmur. The G6 row log asks whether the crew felt present and whether push-only grunts would help.
- **The drum leads into each catch in work (2026-11-05, clip 3 of the drum audition).** The drum becomes the hits of "rowrow" by theredshore (https://freesound.org/people/theredshore/sounds/83977/, CC0): its deep, long-ringing low hit on every catch, and in pushes and pickups two lighter taps of its higher hit at 70% and 85% of each stroke ("tap · tap · BOOM"), placed as shares of the stroke so they follow the rate. Easy rowing keeps one soft low hit. The catch stays on the stroke grid, so the oars don't change, and the taiko push-start strike stays distinct. Picked by ear; the page calls the clip a "row row" call, so the G5 phone check confirms no word is audible. Built in G5 from the original file.
- **The safe area holds the overlays.** The rowing overlay and Get seated sit inside the safe area with a 24 pt margin, clear of the camera cut-out (on the side in landscape) and the home indicator; the edge glows still reach the screen's edge.
- **The zone chip shows nothing rather than an untrue "In zone".** Above the target band, short of the 95% ease-off, and below it while "Build ▼" isn't allowed yet (R50), the bpm and target line speak for themselves.

Goal: one real session you can row on the phone. It is week 3 of the Beginner voyage: a 10′ warm-up with two 20 s pickups, then 3×3′ pushes with 3′ rests, then a 5′ cool-down, 30 min in all. It has a painted scene, the Phase F sounds, the gauge, signals with their banners, and long-press pause. There is no onboarding, database or scheduler. Each sub-step ends in a check, and each gets its own "OK to commit".

**Data shapes first.**
- **The session machine stays the single clock.** A slice controller calls `advance()` about 10 times a second, and its events drive audio, banners and scene. Nothing else keeps time (KTD5).
- **Two signal tables over one `SignalKind`** (every cue kind, plus `easeOff`), split by owner so dependencies still point down. `SIGNAL_SOUNDS` in `src/services/audio/` holds each signal's sound and strike pattern, and `drumGapMs` turns that and the decoded file length into the drum gap. `SIGNAL_BANNERS` in `src/features/rowing/` holds the banner text. Both are `Record`s, so a missing cue is a compile error. The count-in numbers and the ease-off glow and chip follow state, not a banner.
- **Ease-off is a small pure state machine** (`src/domain/heart/easeOff.ts`). Heart rate above 95% of max for 15 s of readings no more than 5 s apart turns it on. The bells ring once per push, and outside a push only as the glow comes on, so HR still high after a push doesn't ring again. The glow clears when HR drops back or the strap drops (R36).
- **The drum is a pure scheduler** (`src/services/audio/drumSchedule.ts`). From the segment stroke rates and the signal drum gaps, it returns each hit's time, sound and level on the session clock. The audio engine plays what it returns, scheduled ahead on the audio clock.

**G1 · Domain and the slice plan.** The pure parts, test-first.
- Files:
  - `src/content/slicePlan.ts`: the week-3 plan above, in effort mode (program content is data, KTD16).
  - `src/domain/session/sessionBuilders.ts`: the R10 warm-up and hard-session builders, shared with the test fixtures.
  - `src/domain/heart/easeOff.ts`.
  - `src/services/audio/signalSounds.ts` and `soundNames.ts`: each signal's sound, and `drumGapMs`.
  - `src/features/rowing/banners.ts`: each signal's banner.
  - `src/features/rowing/effortGuide.ts`: the text per segment type, e.g. "7–8 of 10 · Single words only" in a push. The easy text is draft copy for the coach review (R17).
- Tests:
  - ease-off: on at 15 s above 95% and not at 14 s or at exactly 95%; bells once per push, not again when a push ends with HR high, again in the next push; a gap in readings or a dropout starts the wait again; a bad max HR is refused;
  - the drum gap runs to the end of the third bell (3.0 s);
  - the plan is 30 min, with a 10′ warm-up holding two pickups and three 3′ pushes.
  - The tables have no tests of their own: `Record` already forces every signal and segment type to have an entry.

**G2 · Audio engine (first pass of U19).**
- Files:
  - `src/services/audio/`: `audioEngine.ts`, `drumSchedule.ts`, `assets.ts`.
  - The engine:
    - loads the slice's sound files;
    - loops the sea in the background, and the crew during work segments;
    - schedules drum hits ahead, skipping strokes inside a signal's drum gap;
    - plays signals, ducking the music with the KTD9 switch-options release;
    - pauses and resumes with the session.
  - The spike moves to the real files, and the stand-in synthesis in `src/dev/spike/tones.ts` is deleted with its test.
- Tests (drum scheduler):
  - 27 spm gives a hit every 2.222 s;
  - a rate change takes effect on the next stroke;
  - strokes inside a horn's 5.2 s gap are skipped, and the drum comes back on the first stroke after it;
  - pausing shifts nothing.
- On the phone:
  - the loops repeat without a hitch (the Phase F seam check);
  - signals land on the beat;
  - per-signal gains are tuned by ear, starting with the bell and wood about 10 dB up.

**G3 · Rowing overlays.**
- Files: `src/features/rowing/`:
  - `CornerGauge` (fixed-width digit cells, U7);
  - `SignalBanner` (about 3 s, readable at 1 m);
  - `EaseOffGlow` (charcoal border, breathing);
  - `GetSeated` (big 5-4-3-2-1, the R61 stop line, Start now);
  - `PauseOverlay` (long press anywhere pauses, Resume, and End session with a hold to confirm).
  - It reuses Phase E's `ProgressStrip`, `ZoneChip` and `Text`.
- Tests: `src/features/rowing/__tests__/gauge.test.tsx`, with U7's three scenarios:
  - effort guide and time sizes during a push;
  - fake HR above 95% for 15 s shows "Ease off ▲" and the glow, and plays the bells once;
  - the strip shows both pickups with the marker inside the current segment.

  Plus a banner test and a long-press test.

**G4 · Ink scene (first pass of U18).**
- Files: `src/services/scene/InkScene.tsx`, a Skia canvas drawn in code from boards 3.2–3.4:
  - paper sky, mountain washes and water;
  - the striped sail, the prow, the deck, the rowers;
  - oars that follow the drum's beat phase on the UI thread.
- Four states:
  - **work:** oars dig;
  - **rest:** oars trail;
  - **horn:** oars raised, horn rings at the prow;
  - **easy:** calm water, low sun.
- Reduced motion freezes it.
- Tests: the segment-to-state mapping, and the oar phase at 27 spm.
- On the phone: 60 fps through a full push, against the spike's 120 fps baseline.

**G5 · The slice route**, in two parts: G5a builds the drum's lead-in (the decision above) from the original recording, and G5b is the session screen below.
- `app/session/slice.tsx` (dev only, linked from the start screen) wires the machine, audio, scene and overlays together.
- The screen stays awake (`expo-keep-awake`, added with `npx expo install`).
- A dev switch replays a fake heart-rate trace, so the ease-off can be tried without a strap.
- On the phone: row the full 30 min once yourself.

**G6 · Rowing it (M1 gate).**
- `docs/spikes/rowable-slice.md`: a row log covering:
  - whether the crew felt present, and whether push-only grunts on the drive would help;
  - enjoyment 1–5;
  - readability at 1 m;
  - whether the charcoal glow reads clearly;
  - what felt off;
  - the go or change verdict.
- You row it 3–5 times and two other rowers once each.

**Verification for every sub-step:** `npx tsc --noEmit && npx jest && npm run lint && python3 -m unittest discover -s docs/design/tools`, plus the phone checks named above.

**Before writing Expo or library code:** fetch the versioned docs for SDK 58, react-native-audio-api 1.0 (decoding bundled assets, scheduling) and Skia (AGENTS.md).

**Out of scope here (later units):**
- heart-rate mode with a real strap (U21);
- the full pause sheet with sound modes (U17);
- music detection (U19);
- landfall (U20);
- portrait polish (it must still work, but board 3.2p is matched in U17);
- the stroke demo animation in Get seated, which is a still catch pose here (U17).

### G6a · Show the target stroke rate as a range (approved 2026-11-06)

Asked for after G5: the gauge showed only the drum's single rate ("27 drum spm · row with it"), which reads as the drum's setting rather than the rower's target, and vanished in rests.

- **Decided with you:** the gauge always shows a range, "Rate 26–28 spm", in every segment including warm-up, rests and cool-down. "Row with the drum" goes (the drum is heard, and Silent mode has no drum). "spm" stays so it can't be read as heart rate next to bpm.
- **Data:** every segment carries a target range beside the drum's exact rate: pushes and pickups 26–28 (the boards), warm-up, rests, easy and cool-down 18–22. 18–22 is draft copy for the coach review (R17). Each pair lives in one constant per kind of rowing (`PUSH_RATE`, `EASY_RATE`), and the plan check refuses a hand-built range that doesn't hold the drum's rate.
- **Files:**
  - `src/domain/session/sessionPlan.ts` (the range on each segment; validation), `sessionBuilders.ts` (the ranges);
  - `src/features/rowing/gaugeModel.ts` (the footer always carries the range; a rest adds the next push), `CornerGauge.tsx` (draws "Rate 26–28 spm"; in rests a small "Rate 18–22 spm" line with "Next push 2 · 3:00" beneath it in board 3.3's serif, because the landscape panel has no height for two large rows; text scaling capped at 1.3× so the row stays in the panel);
  - the test fixtures and dev fixtures that build segments by hand.
- **Tests:** the range is refused when it doesn't hold the drum's rate; the gauge shows the push range in a push, the easy range in the warm-up and cool-down, and both the range and the next push in a rest. Then `npx tsc --noEmit`, `npm run lint`, and on the phone in landscape: the push rate on one line, and a heart-rate rest whose panel ends above the progress strip.

### Fix · The sail cut off in portrait (reported 2026-11-06)

- **Cause, found from the phone's screenshot:** the sail was drawn only as its foot, the band landscape shows under the top edge. Portrait fits the painting to the width and shows sky above the frame, so the sail ended in mid-air.
- **Fix:** the sail is drawn whole (`src/features/rowing/sceneGeometry.ts`): a square sail on a yard over the mast, about 10% wider than the old band at its foot and 25% at the yard, sides bowed out, foot sagging and stripes curving with the cloth, as a full sail looks from the deck (decided with you 2026-11-06). Portrait shows it all; landscape shows only its foot under the top edge. The foot stays clear of the dragon's head and the near hill's crest stays in view, as on board 3.2. Separately, the scene and the Get seated figure now measure their own view with `onLayout` (`src/design/fitTransform.ts`) and draw nothing until they have a real size. Before that, Metro logged Reanimated "undefined LayoutMetrics" warnings from Skia's `onSize` measuring.
- **Tests:** `sceneGeometry.test.ts` (in portrait the mast tip and yard ends sit below each phone's status bar, SE to Pro Max; the foot clears the dragon's head; the hill's crest stays right of the sail; landscape shows only the foot); `catchFigure.test.tsx` (nothing before layout, the fitted transform after, nothing for an empty box). Phone check: the sail in portrait, and the Get seated figure whole.

### G6b · Warn before pushes and pickups, and announce the pickups (proposed 2026-11-10; build before the remaining rows)

Asked for after a phone row. The warm-up read as "warm-up, then a slower warm-up again": its two 20 s pickups have no cue, because the session machine cues only real pushes. And the war horn, though it sounds 10 s before a push, felt tied to the push's start rather than to a warning.

- **Decided with you:** the warning splits in two, for pushes and pickups alike.
  - **10 s before:** the banner and edge pulse, silent. "Ready oars" before a push, "Pickup coming" before a pickup. It stays up until the push or pickup starts, so the horn has its visual twin (R51) and Silent mode keeps the whole warning.
  - **6 s before:** the war horn, with no banner of its own. Asked for at 5 s; 6 s because the horn file runs 5.2 s and the drum stays quiet while it plays (listening test B), so at 5 s the horn's tail and the drum's silence would run past the push-start strike. At 6 s the horn ends 0.8 s before it.
  - **Pickup starts:** the push-start double strike and a "Pickup" banner. The gauge clock already counts the 0:20 down.
  - **Pickup ends:** the low push-end horn and a "Back to easy" banner, so it isn't mistaken for a rest.
  - All reuse existing sounds; no new audio files. The scene's raised oars and the gauge's persimmon clock still run from 10 s before a push, and stay for real pushes only.
  - The rower's music stays ducked 1 s past each signal, so it doesn't come up for 0.8 s between the horn and the start strike.
  - This revises R39 (the horn now also precedes pickups), R40 (the 10 s warning becomes a silent banner held through the horn at 6 s) and R51 (the horn's twin is that banner).
- **Docs:** R39, R40 and R51 in `docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`; the cue list, cue diagram and test scenarios in `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`; the signal table and the ducking note in `docs/design/sound-spec.md`; the 3.3 rows in `docs/design/README.md`; the horn's docstring in `docs/design/tools/build_sounds.py`.
- **Files:**
  - `src/domain/session/sessionMachine.ts`: the `horn` cue 6 s before pushes and pickups, `pickupStart` and `pickupEnd`; `calledWorkAt` gives the push or pickup in its 10 s warning, which the screen reads off session time rather than a cue; `isHornCalling` renamed `isPushCalled`, sharing that window;
  - `src/services/audio/signalSounds.ts`: their sounds, null for the two warnings, and the 1 s duck hold; `src/services/audio/audioEngine.ts` skips a signal with no sound and holds the duck;
  - `src/features/rowing/banners.ts`: a fixed banner per kind, none for the horn; `src/features/rowing/rowingSession.ts` shows a warning's banner from session time, from 10 s before its push or pickup until it starts;
  - `src/dev/rowingStates/RowingStatesScreen.tsx`: three pickup states, for the phone check;
  - stale "the war horn calls a push" comments in the scene, gauge and edge glow.
- **Tests:** in `sessionMachine.test.ts`, the slice emits for each pickup the horn at 4:54 and 6:54, the start at 5:00 and 7:00 and the end at 5:20 and 7:20; for Push 1, the horn at 9:54. In `rowingSession.test.ts`, the warning is still up 5 s before a push or pickup, after the horn, then "Pull" or "Pickup", then "Back to easy" after a pickup; it survives a stall and hides while paused. In `rowingSessionSound.test.ts`, the music stays up through the warning, ducks at the horn and comes up once after the start strike, a pause just before the horn gives it back, and a resume ducks it again. `hornTiming.test.ts` checks the real horn file against the 6 s lead. Then `npx tsc --noEmit && npx jest && npm run lint`, and on the phone: row from Get seated to 10:10 with music playing; hear each horn before its push or pickup begins, and the music dip once, not twice.
- **Reviewed (2026-11-10, four models):** fixed the horn's missing visual twin, the music dipping twice, the missing test for the horn's banner, and the docs. Left for later: overlapping signals when work starts within about 10.4 s of the row start or of other work. Every plan today comes from `hardSession`, which can't produce that; it needs a spacing check once a second plan builder exists.
- **Reviewed again (2026-11-10, four models):** the warning banner now follows session time, as the persimmon clock does, so a stall that drops a cue as stale can't take the warning with it (and a restored row will show it, once restore reaches the rowing screen). "Pickup in 10 s" became "Pickup coming", since it stays up for 10 s. A duck scheduled just before a pause or stop is now cancelled, so the music can't stay low; an older bug. The ducking is tested through the engine with a mocked `react-native-audio-api`. Left for later: the 1 s hold applies to every signal, which also keeps the music down across the count-in's five beats.
- **Reviewed a third time (2026-11-10, four models):**
  - The warnings are no longer cues: they played nothing and set the banner the session clock already gave. `calledWorkAt` is now the one source for the banner, and it shares its window with `isPushCalled` for the scene and the clock.
  - Resuming re-ducks the music for any signal still sounding or scheduled, so a pause just before a horn doesn't leave it over full music. That also closes the older gap of resuming mid-horn.
  - The warning and its edge pulse hide under the pause sheet.
  - The engine test moved to `src/features/rowing/__tests__/rowingSessionSound.test.ts`. It starts before the warning, stamps each music change with the time it fired, takes the files' lengths from the real .wav headers, and covers pause and resume.
  - `hornTiming.test.ts` checks the real horn file against `HORN_LEAD_MS` and `DUCK_HOLD_MS`, so a regenerated horn can't run into the push unnoticed.

### G6b′ · Go silent when the rower leaves the app, and warn by notification (proposed 2026-11-13, revised 2026-11-15 after review; build after G6b's phone check, before G6c)

Asked for during the G6b phone check: with the app in the background, the sea kept playing over the rower's music. You then decided the app should make no sound at all while it isn't open, with notifications warning of pushes and pickups (the middle ground, chosen over fully silent and over signals that keep playing).

- **Decided with you:**
  - When the app goes to the background (switching apps or locking the phone), all its sound stops: ambience and signals. The session keeps time; iOS suspends the app about 15 s later, and session time recovers on return (spike check 4).
  - On leaving, the app schedules one iOS notification per push and pickup still to come, 10 s before each starts, with the war horn as its sound: "Ready oars" / "Push 2 starts in 10 s", "Pickup coming" / "Pickup starts in 10 s". Pickups aren't numbered until G6c. One due less than 1 s away is skipped.
  - On return, the pending notifications are cancelled and delivered ones cleared, and the sound starts at the current moment. Nothing missed while away plays late.
  - Only `background` counts as leaving. `inactive` (Control Centre or a notification pulled down) changes nothing.
  - Leaving while paused schedules nothing; the sound comes back when the rower resumes.
  - Notification permission is asked the first time a row opens Get seated. If it's refused, the background is silent and the app doesn't ask again.
  - The ease-off bells can't be scheduled (they follow live heart rate), so they don't sound while away. If the strap wakes the app in the background, nothing plays either.
  - This revises R43 and AE20, and limits S3 to while the app is open. R41's music lowering stays with U19: music detection exists (`modules/other-audio`), but its re-read on returning to the app is unconfirmed and the level is set by ear.
- **Shape:**
  - Leaving stops the engine with its existing `stop()`, and returning loads and starts a fresh one with the existing `load()` and `start(sessionMs, timings)`. `start` already sets the drum schedule and the crew level from the current moment, so no drum hits or signals from the absence are replayed. Re-decoding takes a moment, so the sound comes back a fraction of a second after the screen.
  - The session's sound becomes clearable: `setSound(null)` while away.
  - A pure function lists the warnings to schedule from the plan's timings and the session time, and a thin adapter hands them to `expo-notifications`. Notifications are local only: the plugin's `enableRemoteNotifications: false` leaves out the push entitlement, which a free Apple ID can't sign.
- **Docs (done with this proposal):** R41, R43 and AE20 in `docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`; the sound section, U19's test scenarios and its verification in `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`; the Ambience line in `docs/design/sound-spec.md`; S3 in this file; the 3.5 row in `docs/design/README.md`.
- **Files:**
  - `package.json`: `expo-notifications` via `npx expo install`. It's a native module, so the phone needs a new build (`npm run ios:device`).
  - `app.config.ts`: the `expo-notifications` plugin with `sounds: ['./assets/audio/war-horn.wav']` and `enableRemoteNotifications: false`; the background-audio comment updated, since sound no longer runs with the screen locked.
  - `src/features/rowing/workWarnings.ts` (new): `workWarningsFrom(timings, sessionMs)` returns each upcoming push and pickup warning with its seconds from now, title and body.
  - `src/services/notifications/warningNotifications.ts` (new): schedule the warnings, cancel and clear them, ask permission once; a handler that never presents them while the app is open.
  - `src/features/rowing/rowingSession.ts`: `setSound` accepts `null`.
  - `src/features/rowing/useRowingSession.ts`: the `AppState` listener, removed on unmount. On `background`, stop the engine, clear the session's sound and schedule the warnings (unless paused or finished). On `active`, cancel them and start a fresh engine (or wait for resume if paused). The mount path's load-and-start becomes the same function.
  - `app/_layout.tsx`: cancel any scheduled warnings at launch, so a row the system or the rower closed doesn't keep sounding horns.
- **Tests:**
  - `workWarnings.test.ts`: at 4:40 in the slice, the first warning is pickup 1 in 10 s and every later push and pickup follows, in order, with Push 2's body naming it; at 4:49.5 the 5:00 pickup is skipped; in the cool-down the list is empty.
  - In `rowingSessionSound.test.ts`, through the real engine with the mocked audio API: a fresh engine started at 10:00, after one stopped at 4:40, schedules no drum hits or signals before 10:00 and plays the 10:00 strike only if it's under 2 s stale.
  - A hook test with `AppState`, `expo-notifications` and the engine mocked: `background` stops the sound and schedules the warnings; `inactive` does neither; `active` cancels them and starts the sound; leaving while paused schedules nothing.
  - `rowingSession.test.ts`: after `setSound(null)`, ticks play nothing.
  - Each would fail without the change. Then `npx tsc --noEmit && npx jest && npm run lint`.
- **Phone check:**
  - Start a row with music playing and switch to the music app at about 4:40. The app goes silent at once; at 4:50 the "Pickup coming" notification arrives with the horn; come back at about 5:05: the sound picks up there, the clock is right, and no notification is left.
  - Stay away through a whole rest (from 13:00): the "Ready oars" notification arrives at 15:50, and the clock is right on return.
  - Lock the phone mid-row: silent, with the notifications on the lock screen.
  - Pull down Control Centre: the sound keeps playing.
- **Risks:**
  - Notifications follow the ringer switch and Focus, so a rower with either on gets a silent banner. Time-sensitive delivery needs an entitlement a free Apple ID may not have, so it's left for M3.
  - A row killed by iOS in the background keeps its scheduled notifications until the next launch.
  - App Review: background audio stays declared but is now never used in the background. Whether to drop the background mode is decided at TestFlight in M3, with Silent mode (R43, KTD19).

- **Status (2026-11-16; committed in bfaef56, e9575b8 and 52eced6, plus the follow-up below):**
  - Built: `expo-notifications` installed; `app.config.ts` plugin (horn sound, no remote notifications); `src/features/rowing/workWarnings.ts`; `src/services/notifications/warningNotifications.ts`; `setSound(null)` in `rowingSession.ts`; leave and return in `useRowingSession.ts`; launch clean-up in `app/_layout.tsx`. `ios/` regenerated with `npx expo prebuild --platform ios`.
  - Tests: `workWarnings.test.ts` (3), `useRowingSession.test.tsx` (4; 3 fail against the old hook, the Control Centre one is a guard), and a `setSound(null)` case in `rowingSession.test.ts`. The first `rowingSessionSound.test.ts` case already covers a fresh engine started mid-row, so no separate engine guard was added. Now `npx jest` 209/209; `npx tsc --noEmit` and `npm run lint` clean.
  - Simulator: builds with no push entitlement and `war-horn.wav` bundled; leaving and returning mid-row keeps time and shows no error.
  - Simulator, 2026-11-16: with the app in the background from 0:05, "Pickup coming · Pickup starts in 10 s" arrived at 4:52, about 2 s late; back in the app at 6:18 the clock was right and nothing errored. Permission had already been granted on the simulator, so the prompt itself is unseen.
  - **Code review (2026-11-16, four models), fixed:** leaving during Get seated now schedules warnings, since the row starts by itself; notification calls run through one queue in the adapter, and warnings carry fixed ids (`push-2`, `pickup-1`), so a quick leave and return can't leave stray horns; warnings use exact-time triggers fixed at the moment of leaving; the sound follows one `reconcileSound()` from (away, phase), which also stops the sea starting under the pause sheet when a row is paused while its engine loads; tests now load the engine on cue and mock `expo-notifications` itself, and fail without each fix (the generation guard included). Also done, on your go-ahead: without permission (refused, or not answered yet) no warnings are scheduled and that is no error; the in-app handler is installed when `app/_layout.tsx` loads.
  - **Second code review (2026-11-16, four models), fixed:** the notifications adapter owns its failures, logging them and never rejecting, so no caller can show one as `soundError`; the in-app handler logs a warning it failed to hide (iOS shows it anyway after 3 s); the tests check the handler's flags and fail on their own assertions. Left as is, by your earlier choice: warning failures are logged, not shown to the rower.
  - The visible part of the phone check runs as `npm run e2e:away` on the simulator (`e2e/away-from-app.yaml`, `e2e/run.sh`), timed by the app's own clock. Phone check (2026-11-18, you): everything worked as expected: the permission prompt, silence when you leave, the horn, the lock screen, Control Centre and the Get seated layout.

### G6b″ · Say the row is still going when the rower leaves (proposed 2026-11-18; build before G6c)

Raised after G6b′: once the rower leaves mid-row, nothing says the row goes on until the next warning, which can be minutes away. Of a notice on leaving, a Live Activity and background sound, you chose the notice on leaving (2026-11-18). A Live Activity stays an idea for later; background sound would undo R43.

- **Proposed defaults (change any before I start):**
  - About 1 s after leaving (the existing minimum lead), one notification: "Row still going" / "Session · 25:10 left · Open for sound". The time is the session time left, as the rowing screen shows it. A row with no end (Row freely) says just "Open for sound".
  - It is sent whenever warnings are: the row is going on (Get seated or rowing), not paused or finished. During Get seated it reads the full session time, since the row hasn't started.
  - It makes no sound, so it can't be mistaken for a pickup's horn. Its title and body show on two lines. It shows as a banner over the other app, or on the lock screen.
  - It doesn't count down: iOS notifications are snapshots. It goes when the rower returns, with the warnings, and on the next launch.
  - It is needed only when the app has permission, as with the warnings.
- **Shape:**
  - `WarningNotification` gains `isSilent`; the adapter leaves out the war horn for a silent one. Its fixed id is `still-rowing`, so a quick leave and return replaces it rather than duplicating it.
  - A pure `stillRowingNotice(sessionLeftMs)` beside `workWarningsFrom` builds it, using the screen's `formatClock`. The hook puts it first in the list it already schedules on leaving. Clearing on return already cancels and dismisses everything, so return needs no change.
- **Docs:** R43 in `docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md` adds the notice; AE20 adds it at 4:41.
- **Files:**
  - `src/services/notifications/warningNotifications.ts`: `isSilent` on `WarningNotification`.
  - `src/features/rowing/workWarnings.ts`: `stillRowingNotice`.
  - `src/features/rowing/useRowingSession.ts`: schedule it first on leaving.
- **Tests:**
  - `workWarnings.test.ts`: at 25:10 left the body reads "Session · 25:10 left · Open for sound"; with no end it reads "Open for sound"; it is silent and 1 s out.
  - `warningNotifications.test.ts`: a silent warning is scheduled with no sound; the horn stays on the others.
  - `useRowingSession.test.tsx`: leaving mid-row schedules `still-rowing` first, 1 s after leaving; leaving while paused schedules nothing (existing test).
  - Each fails without the change. Then `npx tsc --noEmit && npx jest && npm run lint`, and `npm run e2e:away`: the flow gains a check that the "Row still going" banner shows within a few seconds of leaving.
- **Status (2026-11-18, uncommitted):** built as planned. `e2e/away-from-app.yaml` checks the banner after the first leave and passed (the banner read "Session · 30:00 left · Open for sound", left in Get seated).
  - **Code review (2026-11-18, four models), fixed:** expo-notifications drops a date trigger's milliseconds on iOS, so a 1 s notice could land in the past and be refused, and every warning could come up to 1 s early; trigger times are now rounded up to the whole second. The notice takes the session machine's time left (`sessionRemainingMs` on `RowingView`) and shares `sessionLeftLabel` with the screen, instead of working it out again. Each notification states its sound (`'warHorn' | 'none'`), so none gets the horn by default. The Get seated test checks the notice too. R43 and AE20 give the title and body apart, and say the time is from the moment of leaving.
  - Left as is, your call: a notice still says "Row still going" if the row ends while you're away; it goes when you return.
  - `npx jest` 214/214; `npx tsc --noEmit` and `npm run lint` clean. Removing the silent sound, the notice or the rounding each fails its test.
- **Phone check (after G6b′'s, which passed):** leave at about 4:30: the "Row still going" banner arrives at once, silently, over the other app and on the lock screen; the pickup warning at 4:50 still has the horn; on return both are gone.

### G6c · Give pickups the push's screen cues (proposed 2026-11-12, revised after review; build after G6b's phone check)

After G6b, a pickup sounds like a push in miniature, but on screen it is still thinner than a push, and the warm-up's countdown doesn't say what it counts to. That is likely why the warm-up read as "warm-up, then a slower warm-up again".

- **Decided with you (2026-11-12):**
  - **The gauge body in a pickup:** in effort mode it already shows the hard guide ("7–8 · Single words only"). In heart-rate mode it showed bare bpm, because only pushes carried a heart-rate zone. Pickups now carry the push zone, so a heart-rate pickup shows its target and "In zone" like a push. "Build ▼" still never shows in a pickup (R50: pushes over 3 minutes only).
  - **The eyebrow names the pickup:** "Pickup 1 of 2", as a push shows "Push 2 of 3". The pause sheet follows: "Paused · Pickup 1 of 2", then "left in this pickup", not "stretch". The progress strip's VoiceOver label says "pickup 1 of 2" too.
  - **Clock and oars before a pickup:** the persimmon clock and the raised oars with the lur at the prow run from a pickup's 10 s warning until it starts, as before a push. This revises R27, where pickups had only the work state, and G6b's "real pushes only".
  - **Next-work footer:** wherever the segment after this one is a push or pickup and this one isn't work, the footer names it. In the slice's warm-up that is "Next pickup 1 · 0:20" until 5:00, "Next pickup 2 · 0:20" from 5:20, and "Next push 1 · 3:00" from 7:20; rests keep "Next push 2 · 3:00". The stroke rate then shrinks to its caption line for most of the warm-up, as it does in rests today. That is the cost of the footer; the phone check judges it.
  - **Get seated summary:** "Three 3′ pushes · 10′ warm-up first, with two pickups". It counts pickups before the first push, says "one pickup" for one, and leaves the clause out when there are none.
- **Shape (from the review):**
  - One source for "work being called". The gauge's clock uses `calledWorkAt`, the banner's source since G6b, and its own push-only start list goes. The scene keeps a plain list of start times, because its oars run on the UI thread, built by one helper beside `calledWorkAt` that counts pushes and pickups. `isPushCalled` becomes `isWorkCalled`.
  - One position helper, `workPositionAt`, gives a push's or pickup's number among its own kind, for the eyebrow, the footer and the progress strip. `pushPositionAt` stays push-only, because the ease-off bells' once-per-push rule relies on it.
  - The footer carries what comes next: its kind (push or pickup), number and length. The gauge no longer writes "push" itself. The clock's colour value is renamed from `push` to `work`.
- **Docs:**
  - In `docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`:
    - R27: the horn cue state precedes pickups too.
    - R29: the footer names the next push or pickup.
    - R51: correct the stale "4 s before it" to the 10 s warning.
    - F2 step 3: the pickup's clock and oars.
  - In `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`: the scene-state scenario adds "or a pickup", and pickups carry the push zone.
  - In `docs/design/README.md`: the 3.3 and 3.3p captions say "Push or pickup warning".
  - The Get seated line in board 3.1a's canvas sources is noted as drifted; boards are redrawn in the next design pass.
  - Doc comments that say "push" for the warning window: the clock colour, the footer, `sceneStateAt` and the lur in `InkScene.tsx`.
- **Files:**
  - `src/domain/session/sessionBuilders.ts`: pickups carry the push zone.
  - `src/domain/session/sessionPlan.ts`: `workPositionAt`.
  - `src/domain/session/sessionMachine.ts`: `isWorkCalled` and the work-starts helper.
  - `src/features/rowing/gaugeModel.ts`: eyebrow, clock colour, footer and summary.
  - `src/features/rowing/CornerGauge.tsx`: the footer reads its kind. The "Next" row gets one VoiceOver label ("Next: pickup 1, 20 seconds") and the same text-size cap as the rate line.
  - `src/features/rowing/PauseSheet.tsx`: "left in this pickup".
  - `src/design/components/ProgressStrip.tsx`: numbers pickups in its VoiceOver label.
  - `src/services/scene/sceneModel.ts`: the horn state before pickups.
  - `src/dev/rowingStates/RowingStatesScreen.tsx`: a plain warm-up state (2:00), the warm-up's last stretch (9:51), a heart-rate pickup, and a live loop from 4:30 to 5:30 so the oars into pickup 1 can be watched without rowing five minutes.
- **Tests:**
  - `gaugeModel.test.ts`:
    - "Pickup 1 of 2" and "Pickup 2 of 2".
    - The clock persimmon at 4:50 and 4:59.999, ink at 4:49.999 and at 5:00, and still persimmon before push 1 (9:50).
    - The footer: pickup 1 at 2:00, pickup 2 at 6:00, push 1 at 8:00, and none during a pickup or push.
    - A heart-rate pickup shows its target and "In zone", and never "Build".
    - The summary with two pickups, one, and none, using small built plans for the last two.
  - `sceneModel.test.ts`: in its own plan, the pickup starts at 2:01.3, so the horn state runs from 1:51.3. The test asserts easy, horn, work and easy at the four edges of that pickup.
  - `horn.test.ts`: `isWorkCalled` across a pickup's window.
  - `sessionPlan.test.ts`: `workPositionAt` for pushes and pickups, and `pushPositionAt` still null for a pickup.
  - A cross-check across the slice that the persimmon clock, the horn scene and the warning banner switch on and off together.
  - `gauge.test.tsx`: the footer renders "Next pickup 1", has one VoiceOver label, and caps its text size.
  - `pause.test.tsx`: a pause in a pickup says "left in this pickup".
  - `ProgressStrip.test.tsx`: "pickup 1 of 2".
  - Then `npx tsc --noEmit && npx jest && npm run lint`.
- **Status (2026-11-18, uncommitted):** built as planned.
  - Code: pickups carry the push zone; `workPositionAt`; `isWorkCalled` and `workStartsOf` replace `isPushCalled` and the scene's and gauge's push-only start lists; the gauge's eyebrow, clock colour (`work`), `nextWork` footer and summary; the footer's one VoiceOver label and text-size cap; "left in this pickup"; "pickup 1 of 2" on the strip; four new dev states (live loop from 4:30, warm-up at 2:00 and 9:51, heart-rate pickup).
  - Docs: R27, R29, R51 and F2 step 3; the plan doc's segment zones and scene-state scenario; the design README's 3.3 and 3.3p captions and the 3.1a drift note.
  - Tests: `npx jest` 227/227; `npx tsc --noEmit` and `npm run lint` clean. Run against the last commit, all 19 new or changed tests fail. The cross-check steps through the slice every 0.5 s and finds the clock, the oars and the banner always agree.
  - **Code review (2026-11-19, four models), fixed:** one definition of work (`WorkSegmentType`, with `isWorkSegment` narrowing to it); `pushPositionAt` is a filter on `workPositionAt`, not a second search; the gauge clock reads `calledWorkAt`, the banner's own function, and only the oars keep `isWorkCalled`; on-screen words come from a copy map (`WORK_NOUNS`, the strip's `WHERE`), not type names; `spokenLength` sits beside `formatClock` with its own test, and the push footer's VoiceOver label is checked; a 4-minute pickup pins "never Build" (it fails without the push-only check); the 9:51 dev state moved to 9:00, out of push 1's warning; the dev states are keyed, so the two live loops don't share a clock. `npx jest` 229/229; tsc and lint clean.
- **Phone check:**
  - The live loop into pickup 1. Judge whether raised oars before a 20 s pickup make it feel bigger than it is. The oars freeze for 10 s while you're rowing easy, then jump to the catch at 5:00. Compare with 9:50 before push 1.
  - The warm-up gauge in landscape at the largest text size: the footer fits, and the smaller stroke rate still reads at 1 m.

### G7 · Automated checks beside the rows (proposed 2026-11-09, revised after review; started 2026-11-21 before the M1 verdict, at your call)

Asked for after the G6 phone checks: automate what can be automated, so physical QA is spent on what only a rower can judge. Built after the verdict, because a "change" verdict would redo the screenshots. Revised the same day after a four-model review of the first draft found that its walkthrough and screenshots would fail or flake from the first run.

**Can't be automated (stays with the rows and phone checks):** fun, reading at 1 m mid-stroke, the glow's clarity, any word in the drum, sound levels over the flywheel, the Silent switch, real Reduce Motion, real frame rate, signing.

**Built in three commits, each checked before the next.**

- **G7a · A fast clock for the slice, chosen by the route.**
  - **Speed:** `/session/slice?speed=10` rows at 10×, so the 30-minute slice takes 3 minutes. Each 100 ms screen tick then moves the session 1 s, leaving 1 s before the session machine treats a cue as stale (`STALE_CUE_MS`, 2 s). At 20× a tick moves the full 2 s, so any late tick would drop "Ready oars", "Pull" or "Rest" without a word. Speeds above 10 are refused with an error naming the limit.
  - **Only in test mode:** the speed is honoured only under `if (__DEV__ && isTestMode)` in `app/session/slice.tsx`. In any other build a `speed` shows an error rather than rowing at the wrong speed. Plain test mode keeps real time, so the fakes still serve hands-on checks.
  - **Where it's chosen:** the route builds the clock and turns sound off, as it already builds the fake heart feed. `RowingScreen` and `useRowingSession` take `clock` and `isSoundOn` as props and know nothing of test mode. With sound off the audio engine isn't loaded at all, because it keeps time by the audio clock, which can't run faster. Every cue still shows on screen.
  - **The clock:** `src/domain/session/clock.ts` gains a clock that runs a set number of times faster than another clock.
  - **Known and accepted:** at 10× the scene's oars step between ticks, because its frame clock re-anchors on each tick. Maestro can't see the scene, and the rows judge it at real speed.
  - **Tests:** the slice rowed through `RowingSession` on the fast clock, with ticks arriving 100–150 ms apart, fires every banner cue (this fails at 20×). The route refuses a speed above 10. The fast clock never goes backwards. That release builds leave the fast clock out is checked by exporting a release bundle and searching it for the clock's name, since Jest always runs as a dev build.
  - **Status (2026-11-21): built.** Two changes from the plan above, both found by exporting a release bundle first:
    - the fast clock lives in `src/dev/spedUpClock.ts`, not `clock.ts`. `clock.ts` ships in every build (the release bundle already holds `ManualClock`), and so does every dev route's top-level import (the gallery's text is in it too). So `src/dev/slicePace.ts` reads `?speed=` and loads the clock with a `require` inside `if (__DEV__ && isTestMode)`;
    - the route's choice is a tested function, `chooseSlicePace(speed, isTestMode)`: no speed, or 1, means the real clock with sound; in test mode digits only from 2 to 10, silent; anything else (`1e1`, ` 5`, `0x5` included), or any speed outside test mode, shows an error naming the rule. The clock and the sound travel as one `RowingPace`, read once per row, and the route keys the screen on its params, so a new speed starts a new row rather than pairing a fast clock with sound.
    - **Get seated keeps its real length** (`planAtSpeed` stretches its hold by the speed), found by a four-model review: at 10× the 20 s hold would last 2 s, and G7b's tap on Start now would miss it.
  - **Checked:** the slice rowed on the fast clock with ticks 100–150 ms apart shows every banner of the real-time row in order at 10×, and loses "Pull" and "Rest" notices at 20×. The real margin: a cue is dropped once a tick lands more than 2 s of session time after it, so at 10× a gap over 200 ms can drop one (a test pins the edge: from 1 s before the push start, a 290 ms stall still shows "Pull" and a 310 ms one doesn't). G7b waits on labels that last, not on notices. A test ties the cap to the tick and the stale limit (10 × 100 ms × 2 ≤ 2 s). At 10×, Get seated can still be tapped after 2.5 s. With sound off the hook never loads the engine and keeps time by the clock it's given. A release export holds neither the clock's error text nor the speed parsing; a dev export holds both.
  - **Known and accepted, besides the oars:** leaving the app on a fast clock schedules the away notifications in session seconds, so they'd arrive 10× late. The walkthrough never leaves the app.
- **G7b · A Maestro walkthrough of the slice on the simulator** (`e2e/slice.yaml`).
  - Opens `nor4x4://session/slice?speed=10`. First it checks the "Test mode" note on the start screen and fails at once if it's missing.
  - Taps Start now, then waits only on screens that last: "Push 1 of 3", "Push 2 of 3", "Push 3 of 3", and the end card. Get seated, the count-in and the notices (150–300 ms at this speed) are left to the screenshots and the Jest tests. "Rest" isn't waited on, because it is both the gauge label and a notice.
  - A second flow checks that a long press opens the pause sheet and a tap doesn't. That a hold ends the row stays in Jest, because Maestro can't set how long a press lasts.
  - Taps match exact text or testIDs, so "Row the slice" can't hit "Row the slice · fake heart rate".
  - **Status (2026-12-03): built.** `npm run e2e:slice` (about 4 min) and `npm run e2e:pause` (about 1 min) both pass against Metro started by `npm run start:test`. Changes from the plan above:
    - the flows can't check the home screen's "Test mode" note, because the link skips it. They wait for Start now or the route's test-mode error, whichever shows first, and fail on the error by name. Run against plain Metro, the slice flow fails at that step;
    - the pause flow rows at 10× too, because it's silent. On the simulator a row with sound on aborted the app: CoreAudio deadlocked when the sound engine started ("RPC timeout. Apparently deadlocked");
    - Maestro 2.12.1 counts each `extendedWaitUntil` timeout from when the flow's first wait started, not from its own start. A probe showed this: a 20 s wait after a 2 s one failed 18 s in. So every timeout in both flows is a deadline from that first wait. This was the cause of the first three failed runs ("Push 2 of 3" failed 0.4 s after "Push 1 of 3"), not the fast clock: logging every tick showed the row at a steady 10× throughout;
    - the release check is its own script, `e2e/check-release.sh` (`npm run check:release`, about 18 s), not part of `e2e/run.sh`, which is unchanged. It exports a release and a dev bundle and fails if the release one holds the fast clock's or the speed parser's text, or the dev one lacks it.
  - **Checked:** the slice flow fails when the push label reads "Push 1/3"; the pause flow fails when a plain tap pauses; the release check fails when `slicePace.ts` imports the fast clock at the top level. Each mutation was restored after its run.
- **G7c · Screenshots of fixed moments, compared with saved ones** (`e2e/screens.txt`, `e2e/baselines/`).
  - **Capture mode:** `/dev/rowing?state=<name>` opens one named moment with no caption and no frame-rate readout, and the Live state is left out. Each state gets a stable name, so adding a state doesn't shift the others. An unknown name shows an error listing the valid names.
  - **Still pictures:** capture mode holds the scene and glow still through the app's own Reduce Motion path (`src/design/useReducedMotion.ts` gains an override that capture mode sets), because the simulator has no supported command for Reduce Motion. Real Reduce Motion stays a phone check.
  - **Moments:** Get seated, the count-in, a push, the rest with "Ready oars", the heart-rate ease-off, the cool-down, and the pause sheet.
  - **Set:** each moment in portrait and landscape at the default text size. Get seated, a push, the ease-off, the rest with "Ready oars" and the pause sheet also at the largest accessibility text size, since their text scales. 24 pictures: 7 × 2 at the default size, 5 × 2 at the largest.
  - **One pinned simulator:** iPhone 16e (the smallest installed) on iOS 27.2, created by the run script if missing. The run refuses to compare on a different device or iOS version, with a message saying why, rather than failing every picture.
  - **Comparison:** a small tolerance, not an exact match, and still tight enough to fail the proof below. A changed picture fails the run and shows the difference; an intended change saves a new baseline.
  - **Before building:** fetch Maestro 2.12's docs for screenshot comparison. If it has none, a small compare script with a pixel-diff dev dependency, added only with your approval.
  - **Status (2026-12-03, revised 2026-12-05 after a four-model review): paused, at your call, for G7c′ below.** Built and uncommitted: capture mode with stable ids (`?state=<id>`), the Reduce Motion override, the picture list `e2e/screens.txt`, a per-picture subflow `e2e/capture-state.yaml`, the run in `e2e/screens.sh` (`npm run e2e:screens`, `--update` saves baselines), and the "Nor4x4 screens" simulator. No baselines are saved yet. Changes from the plan:
    - Maestro 2.12.1 has `assertScreenshot`, but it looks for the reference only inside the current run's own output folder, so it can't compare with saved baselines. The compare is `e2e/compare-screens.swift` instead (your choice): macOS ImageIO, no dependency, a picture fails when more than 200 pixels differ by more than 16 in a channel, and each failure writes a diff;
    - the dev client's floating Tools button is turned off at its source: each capture link carries `__expo_disable_fab=1`, the SDK 58 dev client's launch param that hides it for that launch only and leaves the saved dev menu settings alone (checked on the simulator: hidden with the param, back on the next launch without it). Maestro can't see the button, so no flow step can check for it; if a dev client update ignores the param, every picture shows it and fails against button-free baselines, and the by-eye check before an `--update` keeps it out of the baselines. The compare masks only the home indicator, which iOS shows or hides on its own. The first build masked 340 × 270 px in both top corners for the button, which hid the landscape gauge's "left" label, Get seated's heading and the "One stroke" eyebrow;
    - `e2e/screens.txt` is the one list of pictures: `screens.sh` writes each pass's Maestro flow and the expected names from it. Before an update or a compare, every listed picture must be taken and readable, and nothing else. The compare also fails on a missing or unreadable folder, a missing or extra baseline, or zero pictures compared. `--update` copies the new set beside the baselines, checks it whole, and only then swaps it in;
    - the capture view silences dev warning toasts only while it shows and turns them back on when it goes. The route loads the states only in a dev build, through a `require` inside `if (__DEV__)`: a top-level import shipped them in the release bundle behind the redirect. `e2e/check-release.sh` now also fails if the release bundle holds "No rowing state", and a route test fails if a release build loads the states at all;
    - an `--update` stopped mid-swap leaves the old baselines in `e2e/baselines.old`, and the next run refuses to start until they're put back, so they can't be deleted;
    - each picture gets a fresh launch, so one state can't leak into the next (about 12 s a picture), and waits for text at the top of its screen;
    - the run lives in its own script, not `e2e/run.sh`, and doesn't start Metro.
  - **Found:** the largest accessibility text size breaks three rowing screens (G7c′). The 14 default-size pictures were taken and look right, with the Tools button still showing; they are retaken with it off.
  - **Checked (2026-12-05, without the simulator):** `npx tsc --noEmit`, `npx jest` and `npm run lint` pass. A capture test renders the push and fails if capture mode drops the Reduce Motion override or shows the gallery caption (both mutations run). On synthetic 2532 × 1170 pictures the compare fails a 12 px (4 pt) move of a label where the gauge's "left" sits, ignores a change under the home indicator, and fails on empty, missing or unreadable folders, an extra or unreadable picture and an empty list. `--update` with a picture missing leaves the baselines untouched. `npm run check:release` passes, and fails when the route imports the states at the top level. A route test renders a capture link in a release build and fails if the states module loads.
  - **Checked on the simulator (2026-12-05):** the capture link with `__expo_disable_fab=1` shows no Tools button, and the same link without it shows the button over the gauge's "left" label. Two runs of the generated flows each took exactly the 14 default-size pictures, and the two sets match with 0 pixels changed, with only the home indicator masked. With no baselines yet, each run failed on "no picture was compared", as it should.
- **The run script** (`e2e/run.sh`, behind `npm run e2e` and `npm run e2e:screens`):
  - sets `JAVA_HOME=/opt/homebrew/opt/openjdk@21` (Maestro 2.12.1 runs with it on this Mac) and fails clearly if it's missing;
  - starts Metro with `EXPO_PUBLIC_TEST_MODE=1`, because the switch is read when Metro builds the JavaScript;
  - boots the pinned simulator, pins its status bar (9:41, full battery), sets the text size for the large-text pictures with `xcrun simctl ui`, and resets both afterwards;
  - opens the app by link, so it skips the dev-client launcher;
  - turns off the dev warning pop-ups while a capture shows, so they can't land in a picture.
- **Status (2026-12-15): done, baselines uncommitted.** G7c′ landed (`31cac13`), and you checked the large text sizes on the phone. `npm run e2e:screens -- --update` saved the 28 baselines (7 × 2 at each size; the list grew from 24 with G7c′), and a normal run matches all 28. Proof it bites: `marginRight: 4` on the gauge's "left" label failed 18 pictures, every one that shows the gauge: the default-size landscape push, ease-off, rest and cool-down as required, plus their portrait and largest-size pictures and "Pickup coming" (1,177 to 1,815 pixels each). With the margin back, all 28 match again.
- **Files:**
  - G7a: `src/domain/session/clock.ts` and its test, `app/session/slice.tsx`, `src/features/rowing/RowingScreen.tsx`, `src/features/rowing/useRowingSession.ts`, and a test of the slice on the fast clock.
  - G7b: `e2e/slice.yaml`, `e2e/pause.yaml`, `e2e/check-release.sh`, `package.json`.
  - G7c: `src/dev/rowingStates/RowingStatesScreen.tsx` and its test, `app/dev/rowing.tsx` and its test, `src/design/useReducedMotion.ts` and its test, `e2e/screens.txt`, `e2e/capture-state.yaml`, `e2e/screens.sh`, `e2e/compare-screens.swift`, `e2e/check-release.sh`, `e2e/baselines/`, `package.json`, `.gitignore` (the run's output pictures and `--update`'s staging folders).
- **Verification:** `npx tsc --noEmit && npx jest && npm run lint`, then `npm run e2e` and `npm run e2e:screens` against a simulator build (`npx expo run:ios`). Proof that each check bites, run once and the result written here:
  - the walkthrough fails when the "Push 2 of 3" label is changed;
  - the screenshot run fails when one overlay margin moves 4 pt, a change no Jest test catches. The move to make: `marginRight: 4` on the gauge's clock label ("left", top right of the panel), then `npm run e2e:screens` against saved baselines. It must fail the default-size landscape push, ease-off, rest and cool-down pictures. The first build's corner mask covered that label, so this move passed there.

### G7c′ · The rowing screens at the largest text size (proposed 2026-12-03, revised 2026-12-05 after a four-model review, approved 2026-12-09; amended 2026-12-09 and revised the same day after review, the amendment approved 2026-12-14)

Found by G7c's largest-text pictures (iPhone 16e, iOS 27.2, the largest accessibility size, 3.571× body text in React Native's iOS table). G7c resumes once this lands, with all 28 pictures, so no broken layout becomes a baseline. The ease-off, the rest with "Ready oars", the cool-down and "Pickup coming" join the largest-text set, since they hold the same gauge, labels and banners.

- **What breaks:**
  - **Get seated, portrait:** the "One stroke" section doesn't scroll, grows past the screen and squeezes the countdown's scroll view to nothing. The countdown, Start now and the stop line (R61) can't be seen. Its four phase columns keep a quarter of the width each, so words break mid-word ("Ca / tc / h").
  - **Get seated, landscape:** the same section clips the stop line at the bottom of its column.
  - **The gauge and the overlay labels, landscape:** their text scales without a cap inside the fixed corner panel. The clock label, the effort number and the zone chip spill out of the panel, and "Session · 12:48 left" wraps onto the progress strip.
  - **Found while building (2026-12-09): the portrait band and the banner.** At 3.571× the portrait band fills the whole screen: "of 10 effort" is cut off, "left" runs into "Push 2 of 3", and the labels and the progress strip are pushed off the screen. The "Ready oars" banner is cut to "Read" in landscape and squeezed to a sliver in portrait.
  - **The pause sheet, landscape:** "1:48 left in this push" sits on one row that can't wrap, so it's cut off at the sheet's edge.
- **Where the text size comes from:** nothing in `src/` reads it yet. A new `useFontScale()` in `src/design/useFontScale.ts`, beside `useIsPortrait`, returns `useWindowDimensions().fontScale`, so it follows a text-size change while the screen is open (`PixelRatio.getFontScale()` wouldn't re-render). Tests set it by mocking that module, as screen tests already fix the orientation. Its values come from React Native's own iOS table (`RCTUtils.mm`): xLarge 1.118×, xxLarge 1.235×, xxxLarge 1.353×, then 1.786× to 3.571× across the accessibility sizes.
- **The fix:**
  - **Get seated scrolls as a whole.** In portrait one scroll view holds the start part, then the stroke part, so reading order stays the same. In landscape the stroke column scrolls like the start column. Each scroll view's `contentContainerStyle` gets `flexGrow: 1`, so at the default size the content still fills the screen and `CatchFigure` (`flex: 1`, `minHeight: 96`) keeps its size. The 14 default-size pictures must not change.
  - **The four phases stack in one column once "Recovery" outgrows a quarter of their row.** "Recovery", the longest phase name, is 67.4 pt wide in Inter SemiBold at 15 pt (measured with CoreText from `assets/fonts/`; the widest cue word, "vertical,", is 55 pt). The row's width is measured (`onLayout`), so the rule holds wherever the row sits. A 390 pt portrait row is 358 pt, with (358 − 3 × 16) / 4 = 77.5 pt columns, so the word fits up to 1.15×. iOS's text sizes run 1.118× (xLarge), 1.235× (xxLarge), then up. So a 390 pt phone keeps four across through xLarge and stacks from xxLarge. (First built as a fixed `fontScale >= 1.2`; replaced by the window's shorter side for narrow phones, then by the measured row after the 2026-12-14 review.)
  - **Landscape stacks earlier:** the row shares the screen with the countdown. On the 16e it is about 333 pt, read off the default landscape picture, so its columns are 71.25 pt and the phases stack from xLarge. The default landscape picture shows all four whole, "Recovery" on one line. The row remounts on a rotation, so it is hidden until measured in its new column and never shows the other orientation's layout.
  - **The gauge panel caps its text in landscape only, applied once.** The panel provides the cap through a context that the design `Text` reads as its default `maxFontSizeMultiplier`, so every text in the panel takes it, `ZoneChip`'s included, with no prop per text. `RATE_MAX_FONT_SCALE` becomes `GAUGE_MAX_FONT_SCALE`. The clock and heart-rate digits keep `allowFontScaling={false}`. The effort number is a plain 48 pt `Text` and does scale today.
  - **Every cap is set at iOS's real text sizes (amended).** iOS reports only the steps in React Native's table: 1.118 (xLarge), 1.235 (xxLarge), 1.353 (xxxLarge), then 1.786, 2.143, 2.643, 3.143 and 3.571 across the accessibility sizes. A cap draws text at its own value at every step above it: a 1.05× cap draws the panel at 1.05× from xLarge up. Each cap is the largest step at which its worst case fits. Where no step above the default fits, it is the largest measured value that does. A cap between steps (1.05×, 2×) moves to its next step only if that step fits. Each cap is set from the pictures, and the steps tried and their results are recorded under its bullet.
  - **The portrait band caps in this step, not later (amended).** Before G7c′ the band's rate and "Next" lines took `RATE_MAX_FONT_SCALE = 1.3` in portrait too. The built code moved the cap into the landscape panel's context and gave the band none, so committing without a band cap would ship portrait worse than before. So the band cap is built with the rest of G7c′, before the commit. `BAND_MAX_FONT_SCALE` comes through the same context. It is the largest step at which the tallest portrait band leaves the labels and the progress strip on the screen at 3.571×. The tallest band is the tallest of three. Two carry a "Next" footer, the rest and the warm-up. The third is the cool-down band, whose note adds a row, in effort and in heart-rate coaching. Capture mode gains a heart-rate cool-down state for this measurement. The cap replaces the test "lets every text in the portrait band showing %s grow, since the band spans the screen" in `gauge.test.tsx`, the comment "The landscape panel is a fixed corner; the portrait band spans the screen and grows freely." in `CornerGauge.tsx`, and the provider's `isBand ? null` value. **Measured (simulator, 2026-12-14, largest size, portrait, banner at its 1× cap):** at 1.118 and 1.235 the rest with "Ready oars" and the warm-up with "Pickup coming" keep the banner on two whole lines above the band, the labels and the strip (about 10 pt to spare at 1.235); at 1.353 the band squeezes "Pickup coming" to one cut-off line. The cool-down bands, effort and heart rate, are shorter than these. So `BAND_MAX_FONT_SCALE` is 1.235 (xxLarge).
  - **The landscape height budget leaves almost no room.** Measured on the default landscape push picture, the panel stretches to its column: about 308 pt, from y 50 to 975 px at 3×, ending 8 pt above the progress strip. The push panel's content takes about 277 pt of it at 1×, so its scaling rows can grow by about 30 pt in all. Those rows (header, effort, speech, talk test, rate) are about 133 pt at 1× in the push, and the warm-up adds the "Next" footer (43 pt). At 1.3× they grow by about 40 pt in the push and 53 pt in the warm-up, so the panel overflows its column. The heart-rate ease-off, with the chip and the target line, is taller still. **Decided 2026-12-09: the lower cap.** Measured on the largest-text landscape pictures: at 1.15× the rest's "Next" footer runs onto the strip; at 1.05× the rest and the ease-off both end above it. So `GAUGE_MAX_FONT_SCALE` is 1.05 for now, and the effort number keeps scaling with the rest. 1.05 is not an iOS step, so 1.118 (xLarge), the only step between the two recorded values, was measured too. **Measured at 1.118 (simulator, 2026-12-09, largest size, landscape):** the rest's and the warm-up's "Next" footers run onto the progress strip; the ease-off fits. At 1.05× all three end above it. No step above the default fits, so `GAUGE_MAX_FONT_SCALE` stays 1.05, the largest measured value that fits.
  - **What the low landscape cap costs (amended).** At 1.05× the panel's secondary text barely grows for a rower who set a large size. That text is the eyebrow, "left", "of 10 effort", the speech and talk-test lines, the rate line, the "Next" footer and the zone chip. In landscape the large-text guarantee is the R29 digits instead. The time left is 84 pt and the heart rate 64 pt, neither scaling, and both already larger than any text the cap holds back. The effort number is 48 pt and grows only to the cap. Portrait's band takes its own cap, so turning the phone gives larger secondary text.
  - **Open option for you, not decided: free panel height instead.** Above a threshold, xxLarge for example, the panel could move low-priority rows out or drop them. Candidates are the talk test, the rate line, and the "Next" footer moved into the side column. The freed height would let the remaining rows take a higher cap. It changes what the rower sees at large sizes, so it needs your call and its own pictures. Until then the measured cap stands.
  - **The landscape labels cap at 2× (the fallback).** Laying them out alone wasn't enough: as a wrapping row whose labels shrink to wrap inside the column, "Session · 12:48 left" still ran onto the strip at 3.571×. Capping at 2× (`LABEL_MAX_FONT_SCALE`) fits both labels with the banner above them. 2× is not a step, so 2.143× is measured too, and the cap moves there only if both labels still fit. **Measured at 2.143 (simulator, 2026-12-14, largest size):** landscape fits, the cool-down note included, but the cap applies to the portrait labels too, and there they squeeze "Pickup coming" to one cut-off line. So `LABEL_MAX_FONT_SCALE` stays 2. A forced column was tried and dropped, since it moved the labels in four default-size pictures; `minHeight: 0` on the banner area was tried and dropped, since it let the banner shrink to nothing.
  - **The cool-down's note caps with the labels in landscape (amended).** "Keep paddling, don't stand straight up." sits uncapped in the landscape side column beside the labels, so at 3.571× it competes with them and the banner for the column's height. It goes under `LABEL_MAX_FONT_SCALE`, inside the labels' provider. In portrait it is a row of the band, which the band cap covers.
  - **The banner caps in landscape first (amended).** `BANNER_MAX_FONT_SCALE` comes through the same context, in `SignalBanner.tsx`. It is measured on the worst banners in `banners.ts`, not "Ready oars" alone. "Pickup coming" has the widest words, and "Hold this effort" breaks onto the most lines. The cap is the largest step at which each fits its card in the landscape side column at 3.571×, with both labels still above the strip. The banner stays the biggest text on the overlay. Portrait takes the cap only if its picture still fails once the band cap is in, since the portrait squeeze came from the band. Measured on the `pickup-coming` and `hold-effort` captures; `hold-effort` is checked by eye in that run and doesn't join the baselines. **Measured (simulator, 2026-12-14, largest size):** at 1× both banners take two whole lines in both orientations, with the labels and the strip on the screen. Uncapped in portrait, with the band at 1.235, they break mid-word ("Pic", "Ho"), so portrait takes the cap too. At 1.118×, the next step, "Pickup coming" is cut to "Pickup co" in portrait and "Hold this effort" to "Hold this effo" in landscape (measured after the 2026-12-14 review). `BANNER_MAX_FONT_SCALE` is 1 in both orientations.
  - **The largest-text set grows (amended).** The cool-down and `pickup-coming` join it. It holds Get seated, a push, the ease-off, the rest with "Ready oars", the cool-down, "Pickup coming" and the pause sheet. 28 pictures in all: 7 × 2 at the default size, 7 × 2 at the largest. `e2e/screens.txt` changes to match.
  - **The pause sheet's time row wraps.** The row gets `flexWrap: 'wrap'` and the "left in this push" label gets `flexShrink: 1`. Wrapping alone moves the label to its own line, but a row child doesn't shrink below its one-line width, and at 3× that line is about as wide as the sheet's 432 pt content; `flexShrink` lets it wrap within the sheet. The sheet already scrolls.
- **Not covered:** the end card and the screens outside a row. G7c's pictures cover only the rowing moments.
- **Open question for you: the phase stacking on narrow phones.** The 1.2 threshold assumes a 390 pt-wide screen. On a 375 pt phone (SE, mini) a portrait column is (375 − 2 × 16 − 3 × 16) / 4 = 73.75 pt. "Recovery" (67.4 pt at 1×) fits there only up to 1.09×, so it breaks mid-word at xLarge (1.118×), one step before the phases stack.
  - Option A: derive the threshold from the window's width, as the column's width over 67.4 pt, so each phone stacks at the first step where the word stops fitting. The stacking test gains a 375 pt case at 1.118× (stacks).
  - Option B: state 390 pt as the supported minimum width.
  - **Decided 2026-12-14: A.** It is one pure function of the text size and the phase row's width, with no new picture. B leaves a known break on any 375 pt phone that runs the app. **Changed after the 2026-12-14 review:** the threshold comes from the phase row's measured width (`onLayout`), not the window. In landscape the row shares the screen with the countdown: on the 16e it is about 333 pt, read off the default picture, so its columns are about 71 pt, against 77.5 in portrait. The shorter-side threshold kept four across there until about 1.15×, so "Recovery" would break mid-word at xLarge. The row is hidden for the one frame before its first measure. Tested at 375 and 390 pt in portrait and on the 16e's landscape row.
- **Tests:**
  - `getSeated.test.tsx`: at 3.571× text in portrait, the countdown, Start now and the stop line sit in one scroll view with the stroke part. On a 390 pt portrait row the phases stay four across at 1× and 1.118× and stack at 1.235× and 3.571×; on a 375 pt one and on the 16e's landscape row they stack from 1.118×. The row is hidden until its first measure and again after a rotation.
  - `gauge.test.tsx`: for the effort, heart-rate (with each zone chip) and "Next" states, every native text in the landscape panel either doesn't scale or has a real cap, at least 1 and at most `GAUGE_MAX_FONT_SCALE`. iOS reads 0 as no limit, so 0 fails. The test walks the rendered tree, so a new text added without the cap, a raw React Native `Text` included, fails it.
  - The band-cap test replaces the band-grows test. It is the same walk in portrait, at most `BAND_MAX_FONT_SCALE`, with the cool-down in effort and heart-rate coaching added to the states.
  - The pause and session-left labels cap at `LABEL_MAX_FONT_SCALE` in both orientations, and the cool-down note with them in landscape. The banner caps at `BANNER_MAX_FONT_SCALE` in both orientations, checked on "Pickup coming" and "Hold this effort".
  - No style test for the pause sheet's wrap or the side column's fit: Jest has no layout, so it could only restate the style. The largest-text pictures check them.
- **Files:** `src/design/useFontScale.ts`, `src/design/components/Text.tsx` (the cap's context), `src/design/components/ZoneChip.tsx` (checked, likely unchanged since it uses the design `Text`), `src/features/rowing/GetSeated.tsx`, `src/features/rowing/CornerGauge.tsx`, `src/features/rowing/RowingOverlay.tsx`, `src/features/rowing/SignalBanner.tsx`, `src/features/rowing/PauseSheet.tsx`, `src/dev/rowingStates/RowingStatesScreen.tsx` (the heart-rate cool-down state), `e2e/screens.txt`, `getSeated.test.tsx`, `gauge.test.tsx`.
- **Verification:**
  - `npx tsc --noEmit && npx jest && npm run lint`.
  - Before the change, the 14 default-size pictures are taken and copied outside the repo as a reference; `e2e/baselines/` stays empty. After it, `e2e/compare-screens.swift compare` against that reference with a default-only list must report no change.
  - Each cap's measurement is recorded under its bullet, with the steps tried and what each picture showed.
  - The fourteen largest-text pictures are checked by eye before G7c saves any baseline: no text cut off, nothing crossing the strip, the gauge panel above the strip.
  - A phone check at xxLarge and at the largest text size: Get seated, a push, the ease-off and the pause sheet in both orientations.
- **Status (2026-12-09): built except the amendment, uncommitted.** Get seated, the 1.05× landscape gauge cap, the 2× landscape label cap and the pause sheet's wrap are in. The 14 default-size pictures match the reference exactly. Three mutations (no stacking, the cap context removed, an uncapped raw `Text` in the panel) each fail a test. After review, the landscape label cap has a test (`LABEL_MAX_FONT_SCALE` exported, both labels checked), every cap check requires a real cap of at least 1, the stacking test adds the 1.235× xxLarge step, and the gauge cap's comment names the rest with "Next" as the binding panel. Jest passes 295 tests, lint and tsc are clean. Four more mutations each fail a test (the label provider removed, a cap of 0 on the panel, a cap of 0 on the labels, a stacking threshold of 1.3). The 1.118 gauge measurement is done: the cap stays 1.05. Still to build after your approval: the band cap, the banner cap, the cool-down note's label cap, the heart-rate cool-down capture state, the 375 pt decision, the 2.143 label measurement, and the two new largest-text pictures.
- **Status (2026-12-14): built, uncommitted.** The amendment is in: the band cap (1.235), the banner cap (1, both orientations), the cool-down note under the label cap, the heart-rate cool-down capture state, and option A for narrow phones (the threshold from the phase row's measured width, tested at 375 and 390 pt in portrait and in landscape). Each cap's measurement is recorded under its bullet; the label cap stays 2. `e2e/screens.txt` lists 28 pictures, 7 × 2 at each size. All 28 were taken and checked by eye: no text cut off outside a scroll view, nothing crossing the strip, the gauge panel above it. Get seated and the pause sheet run past the screen at the largest size and scroll, as planned. The 14 default-size pictures match those taken before today's change exactly; the 2026-12-09 reference copy was lost with its scratchpad, so the comparison is against this morning's run. A new test checks the banner cap in both orientations and fails with the cap removed. Jest passes 305 tests, lint and tsc are clean. After a four-model review the same day: the landscape stacking fix above, the banner measured at 1.118× (fails, cap stays 1), and `compare-screens.swift` draws through a pointer scoped to the draw. A second review of those fixes: the phase row moved into its own component that remounts on a rotation, so it never lays out with the other orientation's width. Phone check passed 2026-12-15; G7c saved the 28 baselines.

### Idea · A Live Activity while the rower is away (raised 2026-11-19; not planned yet, decide after the M1 verdict)

Raised after G6b″: the "Row still going" banner leaves the screen after a few seconds. iOS lets only the rower make banners stay (Settings → Notifications → Nor4x4 → Banner Style → Persistent). An app can't. A Live Activity stays on the lock screen and in the Dynamic Island for the whole time away. It could count down live, for example "Push 2 in 0:42 · Session 18:10 left".

- **Evidence to gather in the M1 rows:** how often you leave the app mid-row, and whether the notice and warnings were enough. Note it in the row log.
- **Open questions before planning:**
  - What SDK 58 supports for Live Activities. Fetch the versioned docs; it needs a widget extension added through a config plugin, never by editing `ios/`.
  - Whether a free Apple ID's signing allows the widget extension. If not, it waits for the paid account in M3.
  - How it starts, updates and ends. It would replace or sit beside the G6b″ notice, the R43 warnings, and a row that ends while away.
- **Size:** a phone rebuild and more than 3 files, so it gets its own plan section and your approval before any code.

### G6d · A new sound for "Rest" and "Back to easy" (approved and built 2026-11-20; phone check passed)

Raised in the G6 phone checks: you don't like the falling horn at the end of a pickup or a push. Today both ends play the push-end horn (the war horn sagging five semitones, 4.4 s), then the drum slows. You suggested a gong, or Freesound 213096, "Gong with flute" by SoundsExciting: CC0, 5.0 s, stereo 44.1 kHz WAV, needing a free Freesound login to download.

**Step 1 · Audition, nothing in the app changes.**
- `docs/design/tools/build_sounds.py` gains 2–3 synthesized gong candidates (struck, inharmonic partials with a long decay), using the same `struck()` builder as the hold signal. Ours, so no licence to check.
- The Freesound gong joins at full length and cut to about 2.5 s. Its SHA-256 is pinned like the other originals, and it is converted to mono 48 kHz and loudness-matched.
- Each candidate is mixed into two 20 s clips over the drum and sea: the end of pickup 1 into easy rowing, and the end of a push into the rest. You listen on the phone's speaker and pick. The clips go in the scratchpad, not the repo.

**Step 2 · Wire the pick in** (after you choose).
- `assets/audio/end-gong.wav`, built by the script.
- `src/services/audio/assets.ts` and `audioEngine.ts`: the new sound and its gain.
- `src/services/audio/signalSounds.ts`: `pushEnd` and `pickupEnd` both play it. The push-end horn file and its build step are deleted, as nothing plays them.
- `docs/design/sound-spec.md`: the signal table, the file table with source and licence, and the design note that pickups use the push's sounds.
- **Tests:** `pushEnd` and `pickupEnd` play the new sound and never the war horn (fails on today's code). A new scenario in `rowingSessionSound.test.ts` rows across push 2's end and checks the music comes back when the gong's file ends plus the duck hold, so the drum's return is tied to the file's length (fails with a longer end sound).
- No phone rebuild: Metro serves the new file to the dev build.

**Decided (2026-11-20):** one new sound for both ends, so the horn only ever means work coming and the banners ("Rest", "Back to easy") tell the ends apart. The Freesound gong (downloaded, SHA-256 `ec72e086…f820f4`) is auditioned at full length (5.0 s) and cut to about 2.5 s with a fade, since the drum stays quiet for as long as a signal plays.

**Verification:** `python3 -m unittest discover -s docs/design/tools`, `npx jest`, `npx tsc --noEmit`, `npm run lint`, then the live loop into pickup 1 on the phone (it runs to the pickup's end in about 50 s).

**Status (2026-11-20):** you picked clip 2, the flute gong cut to 2.5 s. Built: `assets/audio/end-gong.wav` from the build script (the candidates stayed in a scratchpad script, so only the winner is in the repo); `push-end-horn.wav` and its synthesis deleted; both end cues play the gong at gain 0.6, about as loud as the horn was. The recording swells rather than strikes, so the cut runs from its very start with a 4 ms fade-in and a 0.8 s fade-out (the sound tests caught a click when it was cut from a detected onset). Both new Jest tests fail with the horn wired back in. A four-model review (2026-11-20) found the drum-gap test missing, the onset workaround and a few stale doc lines; all fixed. Left as is: the gong starts about 20 ms after its cue, as the bell already does, which a swelling sound off the drum grid doesn't show. Open: the phone check.

- **Phone check:** passed in your earlier phone tests (confirmed 2026-12-15): the gong ends pickups and pushes as intended.

### G6e · A gap between the warning and the start (approved and built 2026-11-20; phone check passed)

Raised in the G6d phone check: "Pickup coming" runs straight into "Pickup", so the two banners almost overlap. "Ready oars" and "Pull" do the same. You chose (2026-11-20) to move the warning 3 s earlier and end it 3 s before the start, for pushes and pickups alike:

| Before the start | Today | After G6e |
|---|---|---|
| 13 s | — | Warning banner + edge pulse; clock turns persimmon; oars rise |
| 10 s | Warning banner + edge pulse; clock persimmon; oars rise | (banner still up) |
| 6 s | War horn (banner still up) | War horn (banner still up) |
| 3 s | (banner still up) | Banner and edge pulse off; clock stays persimmon, oars stay up |
| 0 s | "Pull" / "Pickup" + start strike | "Pull" / "Pickup" + start strike |

**What moves:**
- **The warning starts at 13 s** (`WARNING_LEAD_MS` 10 000 → 13 000 in `src/domain/session/sessionMachine.ts`). Everything that reads "being called" moves with it: the persimmon clock (`gaugeModel.ts`), the oars and horn at the prow (`sceneModel.ts`, `InkScene.tsx`), and the warning notifications while away (`workWarnings.ts`: sent 13 s before, "Pickup starts in 13 s").
- **The banner ends 3 s before the start.** A new `WARNING_GAP_MS = 3_000` beside it. `warningBannerAt` in `src/features/rowing/rowingSession.ts` shows the warning only while the work is called and more than 3 s off. The clock and oars carry the last 3 s with no text, so the start banner arrives on a clear screen.
- **The horn stays at 6 s**, inside the banner, so it keeps its visual twin (R51).
- **Spacing:** work closer than about 13.4 s to the row's start or to other work would now overlap its signals (was 10.4 s; noted in the G6b review). No plan today comes close.

**Files:** `src/domain/session/sessionMachine.ts` (the lead, the gap, `isWarningBannerUp`, `warningBannerWorkAt`), `src/features/rowing/rowingSession.ts`; comments in `banners.ts`, `gaugeModel.ts`, `InkScene.tsx`, `sceneModel.ts`, `sliceMoments.ts`; `e2e/away-from-app.yaml`; tests in `horn.test.ts`, `rowingSession.test.ts`, `gaugeModel.test.ts`, `gauge.test.tsx`, `sceneModel.test.ts`, `workWarnings.test.ts`, `useRowingSession.test.tsx`, `warningNotifications.test.ts`; docs: requirements (R27, R39, R40, R43, R51, the walkthrough, AE20), `docs/design/sound-spec.md`, the design README's 3.3 caption, `build_sounds.py` (a docstring), the rebuild plan, the storm plan, the row checklist (`docs/spikes/rowable-slice.md`). `workWarnings.ts` needed no change: it reads the lead.

**Tests (each fails on today's code):**
- The banner: off at 13.1 s before, up at 13 s and at 3.1 s, gone at 3 s and at 0.1 s, and "Pickup" alone at the start; the same for a push. In the session machine: up from 587 000 to 596 999 for work at 600 000.
- Close work: when one work is in its 3 s gap, the next one's warning still shows.
- Stalls: a stall jumping past the warning's start shows it; a stall jumping into the gap clears it.
- The clock: ink just before 13 s, persimmon from exactly 13 s (the edges G6c tests, moved 3 s earlier), and still persimmon through the gap.
- The scene: horn state from 13 s through the start.
- Notifications: the first warning in the slice is pickup 1 at 4:47, "Pickup starts in 13 s".
- The existing G6c cross-check pairs the clock and oars every 0.5 s; the banner gets its own whole-slice check through the real `RowingSession`, every 100 ms at all five pushes and pickups, against fixed 13 s and 3 s offsets: the warning in its window, a fully clear screen in the gap, and no warning anywhere else.
- The order of the three times: gap (3 s) before horn (6 s) before warning (13 s), so the horn always sounds under its banner.

**Verification:** `npx jest`, `npx tsc --noEmit`, `npm run lint`, `npm run e2e:away` (about 8 minutes), then a real row of the slice on the phone, watching 4:47 to 5:00 (the dev live loop draws no banners, so it can't show the gap).

**Status (2026-11-20):** built. `WARNING_LEAD_MS` is 13 s and `WARNING_GAP_MS` 3 s. Twelve tests that assumed 10 s moved to 13 s; the new gap test (a push and a pickup) fails with no gap, and fourteen tests fail with the lead back at 10 s. Which work's banner is up is `warningBannerWorkAt` in the session machine, beside `calledWorkAt`; each work is checked on its own window, so a close pair can't hide the second warning. The half-second cross-check pairs the clock and oars; a whole-slice sweep checks the banner against fixed offsets at every push and pickup. Mutations (banner ignoring the gap, a 7 s gap, the old first-match lookup) each fail tests. Deferred: a spacing check in `validateSessionPlan`, for when storm or voyage plans could put work close together. `e2e/away-from-app.yaml` waits for "Pickup starts in 13 s" and checks the return at 25:13–25:00 and 23:13–23:00; it passed on 2026-11-20. Reviewed twice by four models; the banner clears 0.2 s before the horn's note ends, kept on purpose. Open: the phone check.

- **Phone check:** passed in your earlier phone tests (confirmed 2026-12-15): the warning banner clears before "Pull" and "Pickup".

### H · Your coaching decisions, and the rehearsal's questions, in the coach packet (approved and done 2026-11-20; docs only)

Raised while preparing the U1 coach review. A rehearsal of the packet's five questions (a model playing a coach, not a review) led to two decisions from you, plus new questions for the real coach. Both decisions are product calls, so they change the requirements now. Every number stays a draft until the coach answers (R17).

**Your decisions (2026-11-20):**
- **Beginners are coached by effort.** On the Beginner voyage, perceived effort leads every row, whatever the strap or max HR; heart rate shows only as information. From week 5, heart rate may lead, but only with a strap and a known (not age-estimated) max. Today effort leads only without a strap, with heart-rate medication, or with an estimated max (requirements' line 42, R30, KTD21).
- **One hard session a week stays the default.** In weeks 5–8 the rower may be offered an optional second hard session, never the default. Whether to offer it, and when, is a question for the coach.

**New questions for the coach (proposals, not requirement changes):**
- Ease off relative to the session's target band (its top plus a margin, held 20–30 s) instead of a flat 95% for 15 s, since in weeks 6–8 the target reaches 95%.
- Let the ease-off fire again when HR drops back and climbs over again, at most once a minute, instead of once per push.
- Advance the program by completion and felt effort, not the calendar: offer to repeat the week after a push session that felt 9–10 out of 10 or was stopped early.
- A stroke-rate ceiling in beginner pushes (about 24–28 spm), a damper note (3–5), and a technique row before the first hard session.
- Benchmark wording: "steady but strong", not "as far as you can".

**Files:**
- `docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`: the coaching-mode line (line 42), R30, and R10's note on the hard-session count.
- `docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`: KTD21 adds the Beginner voyage and its week to what sets `coachingMode`.
- `docs/review/coach-review.md`: section 9's questions 1 and 2 state your position for the coach to confirm or challenge; the new questions join sections 3–5 and 9.

**No code changes.** The slice is week 3 of the Beginner voyage and already coached by effort. The "fake heart rate" slice stays as a dev check of the glow, not a beginner row.

**Verification:**
```
grep -n -i 'beginner' docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md | grep -i effort   # the new rule is stated
grep -n 'KTD21' docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md                          # names the voyage and week
```
Plus a read-through that the packet's numbers still match the requirements (the Phase A check).

## Verification (whole milestone)

```
npx tsc --noEmit && npx jest && npx eslint .
python3 -I docs/design/tools/check_boards.py docs/design/canvas-source
```
Plus the device results in `docs/spikes/native-modules.md` and `docs/spikes/rowable-slice.md`.

## Done · health check becomes a warning plus one question (Phases A–C, completed 2026-11-02)

Goal: replace the seven-question health quiz with one warning screen before the first row, keeping only the medication question. Docs and design only; no app code.

### Decision (from you, 2026-10-31)

Middle ground: before the rower's first row on either path, one screen shows:
- a warning;
- one question: "Do you take medicine that affects your heart rate?";
- an "I understand" button.

No quiz, no locks, no blocks.

### Proposed defaults (change any before I start)

1. **Warning wording** (coach to review in U1): "Pushes go close to your max heart rate. If you have a heart condition, chest pain, dizziness or fainting, are pregnant, or are over 45 and new to hard exercise, talk to a doctor first. Stop and rest if you feel chest pain, dizziness or unusual breathlessness."
2. **The medication question is asked in one place, on the warning screen.**
   - The "affected by medication" option comes off the max-HR step (1.3 and 1.3c). Casual rowers can skip that step with Row by feel, so the warning screen is the only place every rower sees it.
   - It stays editable in Settings.
   - "Yes" means effort-only coaching on every row, as before (R30, KTD21).
3. **The stop line stays** on Get seated and the pause sheet (R61).
4. **After a 28-day break,** the plan still goes back two weeks and the warning screen shows again. There is no quiz.
5. **Dropped:**
   - the seven questions;
   - "blocks every row" and "A doctor has cleared me";
   - hard-session locks and the hidden Hard effort;
   - locked hard sessions replaced by easy rows.

   The PAR-Q+ quiz is noted under "Deferred for later" for a possible App Store release (M4).
6. **Board 2.6 (pushes locked)** moves to `docs/design/deferred/`. Board 2.5 becomes the warning screen.

### Phase A — Requirements

`docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`:
- **Rewrites:**
  - R5 becomes the warning, the one question and "I understand".
  - R4 loses the medication option.
  - R47 swaps health answers and clearance for "Heart-rate medication" and the warning.
  - R57's "medication" wording follows.
  - R60's 28-day tier shows the warning again.
  - The Key Decision "Safety before targets" is updated.
- **Examples:** AE8 becomes the warning acknowledgement, AE13 the medication yes (effort mode), and AE16 becomes "no row is blocked; the warning shows once".
- **F2 and F5:** "health check" becomes "warning".
- **Deferred:** the PAR-Q+ quiz, for M4.

### Phase B — Boards and flow chart

- **2.5:** rebuilt as the warning screen, with the warning, the medication yes/no (nothing pre-selected, 44 pt) and "I understand".
- **2.6:** moved to `docs/design/deferred/` with a README line.
- **1.3 and 1.3c:** the medication checkbox comes off.
- **2.2 Settings:** "Health check" becomes "Heart-rate medication · No".
- **Flow chart:** the quiz branch (any yes, paused, locked, hidden) collapses to "First row? → 2.5 warning → strap".
- **README:** board table and the "Not yet designed" list (the clearance and locked states are gone).
- **Regenerate:** `screens/`.

### Phase C — Build plan

`docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`:
- U15 shrinks to "First-row warning and medication question".
- U11 drops the locked-hard-session swap.
- U8 drops the health answers and clearance date, and keeps the medication flag and the date the warning was acknowledged.
- U13 loses the medication option.
- U1 reviews the warning wording, not the PAR-Q+.
- The risk row "health check not legally reviewed" now refers to the warning.
- Deferred gains the PAR-Q+ quiz for M4.

### Verification

```
python3 -I docs/design/tools/check_boards.py docs/design/canvas-source      # All boards pass
python3 -m unittest discover -s docs/design/tools                           # OK
grep -rn "PAR-Q\|cleared me\|Pushes locked" docs/brainstorms docs/plans docs/design/canvas-source   # only deferred mentions
```
Plus: a script checks every R and AE ID is still referenced; 2.5, 2.2, 1.3, 1.3c and the flow chart rendered and viewed.

## Done · skeptic review fixes, with no spoken caller (Phases A–C, completed 2026-10-31)

Goal: resolve the 5-reviewer skeptic review (2026-10-31, all verdicts ISSUES, 20 P1s) and apply the pending "no spoken caller" change in one pass. It covers the requirements, strategy, boards, flow chart and build plan. Docs and design only; no app code.

Each decision below has a **proposed default**. Approve all, or name the ones to change.

### Decisions

#### Sound and cues (replaces the pending no-caller plan)

- **S1. No spoken caller.** The horn and the drum carry every cue, the crew chants on the stroke, and the screen carries the details. A spoken caller goes to "Deferred for later".
- **S2. Signal vocabulary.** Each sound has an on-screen twin (R51):

  | Moment | Sound | On screen |
  |---|---|---|
  | Get seated, last 5 s | Five drum beats | Big 5-4-3-2-1 |
  | Push in 10 s | War horn | Edge pulse + "Ready oars" |
  | Push starts | Crew "Heave!" + drum lifts | "Pull" |
  | 90 s into a push, no strap | Crew "Hold!" | "Hold this effort" |
  | Push ends | One low horn note + drum slows | "Rest" |
  | Above 95% max HR held for 15 s | Three bell strikes | Charcoal border glow + "Ease off ▲" chip |
  | Session ends | Landfall sound | Session complete |

- **S3. Signals never mute while the app is open.** (Since 2026-11-15, nothing plays while it isn't; R43.)
  - The horn, drum count, tempo accents, "Heave!", "Hold!" and bells are all cues.
  - In Cues only, only the sea bed, the drum loop and the crew ambience mute. When the rower's music plays, they drop about 6 dB instead (R41, revised 2026-11-13).
  - Every cue ducks the music.
  - This fixes a push starting in silence when music is on (raised by 4 of 5 reviewers).
- **S4. Silent mode really is silent, and the app may suspend.** Timestamps recover the timing when it comes back, and `bluetooth-central` keeps the heart-rate stream. This avoids App Review rejection under guideline 2.5.4.
- **S5. The charcoal glow is provisional.** Board 3.2b shows it, but the M1 slice tests it against the painting. If it reads as dimming, switch to teal.
- **S6. Crew calls in English ("Heave!", "Hold!").** *(Superseded 2026-11-04: the calls became sounds; see "cues without voices".)* The mixer's "Caller" slider becomes "Signals".

#### Safety (training reviewer, P1s)

- **H1. "Stop if" warning.** Chest pain or pressure, dizziness, unusual breathlessness or palpitations mean stop and rest. It appears on Get seated before every hard session or Hard casual row, and on the pause sheet.
- **H2. With an estimated max, effort leads.**
  - HR is shown, but "Build ▼" never appears when max HR comes from age.
  - In any push, "Build ▼" never appears in the first 90 s.
  - Pushes under 3 minutes are coached by effort and are not scored on time in zone.
  - If the zone is missed in 3 hard sessions in a row, the app offers to lower max HR. R37 now goes both ways.
- **H3. Heart-rate medication switches to effort-only coaching.** A "yes" to the medication question gives effort-only coaching on every row, plus a note to ask a doctor about HR targets.
- **H4. Health check aligned with the PAR-Q+.**
  - It keeps the official qualifiers and adds the over-45 and temporary-illness or pregnancy notes.
  - Nothing is pre-selected, and Continue is disabled until all seven are answered.
  - "Yes" to heart condition, chest pain or fainting blocks **every** row until "A doctor has cleared me". Other "yes" answers lock hard sessions only.
  - It also runs before the first casual row of any effort.
  - The wording goes to the coach review (U1).
- **H5. A locked hard session is replaced by an easy row that moves the ship**, so the voyage continues. Board 2.6 shows this. On the casual path, Hard is hidden.
- **H6. Long-break tiers (R60):**
  - 7–13 days: the choice, defaulting to "Pick up where I left off".
  - 14–27 days: the default becomes "Ease back in".
  - 28+ days: the plan goes back two weeks and the health check is asked again.
- **H7. One easy band, coach to confirm.**
  - Steady (4x4) and Easy (casual) become the same band, proposed at 60–70% (110–129 bpm at max 184).
  - Casual Intermediate becomes 70–80% and Hard 80–85%.
  - The casual path is described as "steady efforts", not polarized.
  - The push target follows R10 week by week.

#### Definitions (requirements and boards reviewers)

- **D1. A day is the device's local calendar day.** A session belongs to the day it started.
- **D2. The waiting session can be rowed on any day, rest days included.** The rest-day board gets "Row it now" as well as Row freely. Two consequences:
  - A rower who onboards on a non-rowing day can start the voyage at once.
  - At most one plan session per day (no stacking). R9 spacing still applies.
- **D3. Missed** means a rowing day ended with no completed plan session.
- **D4. A stop is one completed row. A landmark is a named place every few stops.**
  - The Beginner voyage is 23 stops.
  - The casual voyage uses the same 23 stops and reaches landfall in Reykjavík, then offers a new voyage.
  - Copy that says "one stop closer" is reworded wherever it is wrong (1.0, 2.3, 2.11).
- **D5. Two kinds of week.**
  - Plan weeks drive the program.
  - The weekly tally (R48) counts calendar weeks starting Monday.
  - Row freely counts toward the tally, but not toward the R60 gap or R9 spacing.
  - Partly rowed counts toward the tally only.
- **D6. Switching to the 4x4 path starts the plan at week 1** with the ship where it is. The route stretches so landfall comes at the end of the plan. Switching to Just row keeps the position.
- **D7. Short on time** counts as completing that hard session, but isn't allowed on the retest. The 1×4 session is 19 min (10 + 4 + 5).
- **D8. R9 fallback:** when the waiting session is hard and no easy row remains, today suggests rest or Row freely.

#### Scope and strategy (strategy and plan reviewers)

- **V1. v1 is for the builder plus about 5 TestFlight testers.** App Store release is a later milestone (M4), which adds legal review of the health check and the store listing. STRATEGY.md says so.
- **V2. Beginner only in v1.** Intermediate and Expert have no program (R11) and move to "Deferred". When the Beginner voyage ends, it offers a repeat or Just row.
- **V3. Retest by entered distance.**
  - A 12-minute steady benchmark row at a fixed drum rate in weeks 1 and 8.
  - The rower types the metres from their monitor. With a strap, HR is compared too.
  - With no monitor reading, the comparison is completion, enjoyment and effort.
  - The protocol goes to the coach review.
- **V4. Metrics export.** Settings gains "Export my rows (CSV)", so testers can send back their data. The strategy metrics are named "measured on testers' exports".
- **V5. Extra gates.**
  - Two rowers other than the builder try the M1 slice.
  - An M2 gate at weeks 4–6: is the builder still rowing about three times a week?
- **V6. Costs line in STRATEGY.md.** It lists the Apple Developer fee, the coach review, audio, art and legal review, with a fallback for each.
- **V8. Storage stays on the iPhone.**
  - It survives iPhone backups (iCloud Backup or Finder).
  - Deleting the app wipes the voyage; only the Apple Health workouts survive.
  - iCloud sync (CloudKit or an iCloud Drive file) is the first item after v1.
  - New requirement R64.
- **V7. Kept as you decided:** music detection, easy-row format rotation, and both orientations. The cuts the plan reviewer suggested are noted but not applied.

#### Build plan (plan reviewer)

- **B1. Ducking spike with the screen locked.** 20 cues, measuring how long the music takes to return to full volume. The fallback is written down now: no ducking, cues mixed over the music.
- **B2. Move the HR and rower interfaces and their fakes to U6.** M2 needs them.
- **B3. Narrow U5 to the slice's tokens.** Split U4 into U4a (scaffold, audio and Skia spikes, for M1) and U4b (BLE and HealthKit spikes, before M3). Test the maintained ble-plx fork first.
- **B4. Timing gaps:**
  - A monotonic clock within a session.
  - Re-mapping the audio clock after every interruption.
  - Cancelling scheduled cues on pause.
  - Checkpointing the session in progress, so a killed app doesn't lose the row.
- **B5. Missing work:**
  - App icon and splash.
  - Info.plist usage strings and the HealthKit entitlement.
  - Privacy policy and privacy label.
  - Crash logs.
  - One on-device migration smoke test.
  - Spiking HealthKit metadata and HR samples.
  - Naming who makes the art for M1 and for M3.
- **B6. Missing dependencies:** U17 needs U18, U8 and U11; U16 needs U13 and U15.
- **B7. Effort estimate in the plan:** M1 5–7 weeks, M2 9–12, M3 5–7 plus art.

#### Boards (design reviewer)

- **G1. Settings and health check:**
  - A Path row in Settings (2.2), with a confirm sheet saying "the ship stays where it is".
  - The health check (2.5) rebuilt per H4: nothing pre-selected, 44 pt toggles, `aria-pressed`.
- **G2. New boards:**
  - 2.1e, the easy-row card, with length edit, format swap and Short on time.
  - 2.11f and 3.11, the casual Row by feel picker and gauge.
  - 3.2b, ease-off per S2.
- **G3. Gauge:**
  - The zone chip is at least 22 pt, and adds session time remaining.
  - Push strip segments are taller than steady ones, and the warm-up pickups are shown.
  - "Recovering" loses its ↓ arrow.
- **G4. Scenes and color:**
  - Intermediate (3.10) gets visibly bigger swell and a different sky from Easy (3.4).
  - Today's dot is ink, not persimmon.
  - The two path cards on 1.0 carry equal weight.
- **G5. Fun outside rowing mode:**
  - A map strip with the ship on home (2.1, 2.11).
  - A landfall moment on 2.3: the landmark vignette and the ship arriving.
- **G6. The name field stays on 1.2.** It is used in greetings. The design reviewer suggested dropping it.
- **G7. Copy updates:**
  - Every caller mention: 1.3c, 2.7, 2.8, 3.1, 3.1p, 3.5, 3.5p and 2.2.
  - The 1.4 clash text is replaced by the R9 rule.
  - The flow chart node "caller counts last 5".

#### Small fixes (no decision needed)

- AE1 gets consistent numbers: HR in zone by 0:50.
- R14 rounds long rows to 5 minutes.
- R37 ignores spikes that last under 5 s.
- Citations corrected: Seiler, Jøranson, Olesen & Hetlelid 2013; Rønnestad 2015 (well-trained cyclists); a note that no cited study tested one hard session a week.
- Cool-down copy: "keep paddling, don't stand straight up".
- The plan title becomes "Rebuild Nor4x4 as an Expo rowing voyage".

### Phase A — Requirements and strategy

- **`docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`:**
  - S1–S6, H1–H7, D1–D8, V2, V3, and the small fixes.
  - Updated: R2, R4, R5, R9, R11, R12, R14, R21, R23, R30, R35–R38, R40, R41, R44–R51, R55–R60, F2, F4, F5, AE1, AE4, AE9.
  - New requirements: R61 (stop warning), R62 (definitions of day and stop), R63 (metrics export), R64 (storage).
  - New examples: AE16–AE19 for the health-check blocks, a first row on a rest day, the long-break tiers and lowering max HR.
- **`STRATEGY.md`:** V1, V4, V5, V6; a retest metric that matches V3; "The voyage" track loses "caller".

### Phase B — Boards and flow chart

- **Boards:** G1–G7, S2/S5 (3.2b), H1 (stop warning on 3.1 and 3.5), H5 (2.6), D2 ("Row it now" on 2.4), and the D4 copy.
- **Retest:** 2.10 shows the distance-based result from V3.
- **Flow chart:** a first row on any day, the long-break tiers, the health-check blocks, and no caller.
- **Regenerate:** `screens/`, then update the README board table.

### Phase C — Build plan

**`docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`:**
- B1–B7 and V2 (Beginner-only content in U9).
- V5 gates in the milestones table, and M4 (App Store) as a follow-up.
- Unit test scenarios for H2, H3, H6, D1–D8 and S3.
- Title fix.

### Verification

```
python3 -I docs/design/tools/check_boards.py docs/design/canvas-source      # All boards pass
python3 -m unittest discover -s docs/design/tools                           # OK
grep -rni "caller" docs STRATEGY.md                                         # only the deferred mention
grep -n "R6[1-3]\|AE1[6-9]" docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md
```
Plus: a script checks every R and AE ID appears in the plan; every changed or new board rendered and viewed; flow chart rendered.

## Done · scope decisions: PM5 after v1, missed sessions wait (Phases A–C, completed 2026-10-31)

Goal: apply the scope decisions from 2026-10-31 to the requirements, boards, flow chart and build plan. Docs and design only; no app code.

### Decisions (from you, 2026-10-31)

- **PM5 support moves after v1.** A3, first-stroke start, stroke-based auto-pause, pace retests and measured stroke rate all go to "Deferred for later". The sensor interface stays, so PM5 can be added without changing the design.
- **Missed sessions push the plan back.** Nothing moves to another day; the rower starts where they left off. The next unfinished session is the one shown on the next rowing day, and the voyage simply takes longer.
- **The ship moves only when the rower actually rows.**
  - A skipped day never moves the ship, whichever long-break choice is made.
  - "Ease back in" inserts last week's sessions into the route again. Each one moves the ship when it is rowed, so the voyage gains that many stops.
- **Easy-row format rotation stays** (R13, R16).
- **Music detection stays** (R41).

### Consequences to confirm (change any before I start)

1. **Hard-day spacing (R9) needs one rule** now that sessions follow the rower, not the calendar: if the rower's last row was a hard session yesterday, today's hard session swaps with the next easy row. Without it, rowing Mon then Tue can put two hard sessions back to back.
2. **Runna-style choice after a long break.**
   - **Trigger:** 7 or more days without a row on the 4x4 path. At three rows a week that's about three missed sessions, the same point where Runna prompts.
   - **"Pick up where I left off"** is the default, and follows the guiding principle.
   - **"Ease back in"** repeats the previous week first, because returning straight to the same intensity is what Runna flags as an injury risk.
   - **Left out: "skip ahead".** The ship moves only on rows actually completed, so skipping would sail it past sessions never rowed.
   - **Shorter gaps** don't prompt. **The casual path** never prompts.
   - **Where it shows:** a sheet on home; the 2.4 rest-day board gets a variant (2.4b) showing it.
   - **In the requirements:** a new R60 and AE15.
3. **Stroke rate without a PM5 is the drum's target, not a measurement.** With PM5 deferred, nothing measures strokes. So:
   - The gauge shows the target ("Drum 26–28 spm"), not a measured "27 spm".
   - Session complete drops "average stroke rate".
   - Retests compare heart rate at the same drum rate, which assumes the rower follows the drum.
4. **Board 3.1e (Get seated, PM5)** moves to `docs/design/deferred/` with a README line, so it isn't lost and isn't built in v1.

### Phase A — Requirements

`docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`:
- **Rewrites:**
  - R21 becomes "a missed session waits; the plan pushes back".
  - R9 adds the swap rule.
  - R23 drops "first stroke with a PM5"; it uses the hold timer or "Start now".
  - R29 and R44 change the stroke rate to the drum's target.
  - R32 drops PM5 auto-pause; a long press pauses.
  - R45 drops pace, and heart rate is compared at the same drum rate.
  - R6 and R47 change the pairing to a heart-rate strap only.
- **Actors:** A3 moves to Deferred.
- **Flows:** F2 updated; F4 rewritten.
- **Examples:** AE5, AE6, AE9 and AE10 rewritten; AE10 becomes the long-press pause.
- **New:** R60, the choice after a long break, with AE15.
- **Key Decisions:** "Progress follows completed sessions" gains "missed sessions wait".

### Phase B — Boards and flow chart

- **Stroke rate shown as the drum's target:** 3.2, 3.3, 3.4, 3.6, 3.7, 3.8, 3.9, 3.10 and the portrait boards.
- **2.3 Session complete and 2.9 Partly rowed:** "average stroke rate" is replaced by another stat, either pushes completed or time in steady.
- **2.10 Voyage complete:** the retest compares heart rate at the same drum rate.
- **2.4 Rest day:** "Moved from Wed" becomes "Waiting from Wed · the voyage picks up here".
- **New 2.4b Welcome back:** home after 8 days away, with the long-break sheet ("Pick up where I left off" / "Ease back in").
- **PM5 removed from:** 2.7 (the PM5 row), 2.2 Settings (Rowing monitor), and 3.5 / 3.5p Pause if they mention it.
- **3.1e:** moved to `docs/design/deferred/` and removed from `boards.json`.
- **Flow chart:** `docs/design/flow-start.html` drops the PM5 decision, and the missed-session box reads "the next session waits".
- **Regenerate:** `screens/` and the README board table.

### Phase C — Build plan

`docs/plans/2026-10-29-001-feat-nor4x4-expo-rebuild-plan.md`:
- **U11 scheduler shrinks** to the waiting session, the spacing swap, the long-break choice and the route position.
- **U21** covers the heart-rate strap only. PM5 moves to Deferred, and the spike checks only the H10.
- **KTD12** (PM5 parser) moves to Deferred.
- **U6** drops stroke-based start and pause, and its test scenarios change to match.
- **Scope trims:** the "not decided" list is replaced by the decisions above.

### Verification

```
python3 -I docs/design/tools/check_boards.py docs/design/canvas-source      # All boards pass
python3 -m unittest discover -s docs/design/tools                           # OK
grep -rn "PM5" docs/design/canvas-source docs/brainstorms docs/plans        # only deferred mentions
grep -rn "Moved from" docs/design/canvas-source                             # no output
```
Plus: every changed board rendered and viewed; flow chart rendered.

## Done · casual voyage path (Phases A–C, completed 2026-10-31)

Goal: let a rower skip the 4x4 program and just row, while still sailing the voyage, and open onboarding with the voyage instead of a training explainer. Requirements and design only; no app code.

### Decisions (from your answers, 2026-10-30)

- **Two paths, one choice on the first screen:** "Train with the 4x4" or "Just row".
- **Casual path has its own voyage:** same Bergen → Iceland route; every completed casual row moves the ship one stop, whatever the effort.
- **Effort is picked before each casual row:** Easy, Intermediate, Hard, plus length (20 / 30 / 45 / 60 min). The last choice is remembered.
- **No schedule on the casual path:** no rowing days, no weekly target, no missed sessions. Home counts rows this week without a target.
- **Max HR is optional on the casual path** ("Row by feel" skips it; the gauge then gives effort guidance, as on board 3.6).
- **Dynamic visuals:** the scene follows the chosen effort: calm water (Easy), open swell (Intermediate), rough water and spray (Hard).

### Proposed defaults (change any before I start)

1. **Effort zones** (% of max HR; bpm for max 184): Easy 55–65% (101–120), Intermediate 65–75% (120–138), Hard 75–85% (138–156). Each is one steady row, not intervals.
2. **Health check before the first Hard casual row**, the same as before the first 4x4 hard session (Hard reaches 85%). A "yes" hides Hard; Easy and Intermediate stay open.
3. **Switching paths** happens in Settings and keeps the ship where it is. How the 4x4 program maps onto a ship already partway along goes to Outstanding Questions for planning.
4. **4x4 onboarding becomes 5 screens:** voyage choice, method, level, max HR, week. Casual onboarding is 2: voyage choice, then optional max HR.

### Phase A — Requirements

`docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`:
- R1 rewritten for the two paths; R2 gains "your voyage builds up to this"; R5 adds the Hard casual row; R48 notes the casual tally has no target.
- New R55–R59: casual path choice, casual voyage movement, per-row effort and length, effort-following scene, path switching in Settings.
- New flow F5 (casual first launch to first row) and acceptance examples AE12–AE14.
- Key Decisions: "Two paths, one voyage."

### Phase B — Boards

- New 1.0 `ShuimoVoyage`: "Row from Bergen to Iceland", the route sketch, two path cards.
- 1.1 `ShuimoMethod` reworked: voyage framing, "Beginners start with 1-minute pushes and build up over eight weeks."
- 1.3 `ShuimoHeart`: casual variant 1.3c with "Row by feel" skip.
- New 2.11 `ShuimoHomeCasual`: rows this week (no target), effort picker (Easy / Intermediate / Hard with bpm), length chips, Set out, route.
- New 3.9 `ShuimoRowHard` and 3.10 `ShuimoRowSwell`: casual Hard (rough water) and Intermediate (swell) rowing boards. Easy reuses 3.4's calm scene.
- Step labels: drop "Step N of 4" counts, since the two paths have different lengths; the progress bar stays per path.
- `boards.json` entries; checker and snapshot unchanged.

### Phase C — Index and flow

- Regenerate `docs/design/screens/`, update `docs/design/README.md` (board table, sample data for the casual rower).
- Update the start flow chart with the path split, and save it to `docs/design/flow-start.html` so it lives with the boards.

### Verification

```
python3 -I docs/design/tools/check_boards.py docs/design/canvas-source     # All boards pass
python3 -m unittest discover -s docs/design/tools                          # OK
grep -n "R5[5-9]\|F5\|AE1[2-4]" docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md
```
Plus: every new board viewed, and the flow chart rendered and checked against R1 and F5.

## Done · design redesign pass (Phases 1–5, completed 2026-10-30)

Goal: bring `docs/design/` in line with the updated requirements (`docs/brainstorms/2026-10-29-nor4x4-rebuild-requirements.md`) so the build plan can point at boards that are correct. Design only; no app code.

### Decisions needed before Phase 2

1. **Gauge size (R29) — decided: 9 mm time / 6 mm HR (75 / 50 pt), corner panel about 224 pt wide.** 12 mm / 8 mm (100 / 66 pt) was tried on 3.2 and made the panel a third of the screen.
2. **R10 vs R15 conflict — decided and applied.** The R10 table's Easy rows column is a count; length comes from the remembered choice.

### Canonical example (all boards use this)

- Rower: Beginner, age 34 → max 184 bpm. Push zone 156–175, Steady 105–120.
- Days Mon · Wed · Sat, remembered easy-row length 30 min.
- Today: **week 3, Wednesday**, hard session **3×3′ / 3′ at 85–90% (156–166 bpm), 30 min**. Mon was an easy row (done), Sat is the long row, 45 min.
- Route: Bergen → Shetland → Faroe Islands → Iceland with real stops (e.g. Fedje, Lerwick, Fair Isle, Tórshavn, Mykines, Vestmannaeyjar, Reykjavík). Week 3 sits between Lerwick and Fair Isle.

### Phase 1 — Tooling and data

- `docs/design/tools/snapshot.py`: board list becomes data-driven (number, slug, file, width, height); supports portrait rowing boards (390 × 844) and the new boards.
- `docs/design/tools/check_boards.py` (new): fails if any board contains stale data (flags `The 4-min intro`, `Foundations`, `Stone bridge`, `Pine gorge`, `Instruments` in onboarding, `Tap anywhere to pause`) or a rowing board whose time/HR font size is below the Decision 1 value.
- Verify: `python3 -I docs/design/tools/check_boards.py docs/design/canvas-source` lists every current board as failing (proves the check works).

### Phase 2 — Rowing mode (landscape), gated

Edit in `docs/design/canvas-source/`:
- `ShuimoRow` (3.2): gauge to Decision 1 size, time remaining, zone word + shape (R50), progress strip ≥ 12 pt (R31), "Hold anywhere to pause" (R32).
- **Gate:** export 3.2 at 3×, you view it on your phone on the holder at 1 m. Continue only on your OK.
- `ShuimoHorn` (3.3): full-screen pulse + large banner as the horn's visual twin (R51); caller line as on-screen text.
- `ShuimoEasy` (3.4): steady zone with word + shape, time remaining, leg scenery label (R28).
- `ShuimoPause` (3.5): Resume, Restart this push, sound mode, End session with hold-to-confirm (R32). No music notice: R41 now lowers ambience rather than muting it.
- `ShuimoCountdown` → `ShuimoGetSeated` (3.1a–d, hold timer) and `ShuimoGetSeatedPM5` (3.1e, waits for first stroke); caller's final 5 (R23).
- New `ShuimoNoStrap` (3.6): effort guidance "7–8 of 10 · single words only" (R30, AE7); new `ShuimoStrapLost` (3.7).
- New `ShuimoRowFreely` (3.8): open-ended easy row showing time rowed, "doesn't move the ship" note (R20). R52 now states this exception.

### Phase 3 — Rowing mode (portrait)

New portrait boards 3.1p, 3.2p, 3.3p, 3.5p (`Shuimo*Portrait`, R33): same content, bottom-band panel, time 96 pt and HR 56 pt.

### Phase 4 — Home, onboarding, session end

- Onboarding is 4 steps: `ShuimoCrew` removed; `ShuimoWeek` is 1.4 (three-day pick, clash variant, first week from R10 week 1). Method, Level (self-check lines), Heart show "of 4".
- 2.1 `ShuimoHome`: canonical week 3, today's card (R19), tally (R48), real landmarks.
- 2.2 `ShuimoSettings`: full R47 list, Sensors section.
- 2.3 `ShuimoLandfall`: R44 stats, coaching line, 1–5 rating (R53), ship moved on the route.
- 2.4 `ShuimoRestDay`: rest day with Row freely (R49), and the F4 "Moved from Wed" shift.
- 2.5 `ShuimoHealth` and 2.6 `ShuimoHealthLocked` (R5, AE8).
- 2.7 `ShuimoStrapPrompt` and 2.8 `ShuimoStrapBluetooth` (R6).
- 2.9 `ShuimoPartly` (R54, AE11) and 2.10 `ShuimoVoyageEnd` (R22, R45).

### Phase 5 — Snapshot and index

- Regenerate `docs/design/screens/` (old 1.4 instruments PNG removed, replaced by new numbering).
- Rewrite the board table in `docs/design/README.md` with the R-IDs each board covers and an empty "Not yet designed" list.
- Republishing the live canvas artifact is optional and needs your say-so; the repo copy is the source of truth.

### Verification (exact commands)

```
python3 -I docs/design/tools/check_boards.py docs/design/canvas-source          # passes after Phase 4
python3 -I docs/design/tools/snapshot.py docs/design/canvas-source docs/design/screens /private/tmp/claude-501/-Users-davidhe-Dev-nord4x4/cd5bbc82-bc68-4117-81db-389aef3e0f46/scratchpad/snap
grep -rnE "4-min intro|Foundations|Stone bridge|Pine gorge" docs/design/canvas-source   # no output
```

Plus: I view every regenerated PNG and report per board which R-IDs it shows; you do the 1 m phone check at the Phase 2 gate.

### Out of scope

Plan doc update (next task), app code, audio, final illustration assets.
