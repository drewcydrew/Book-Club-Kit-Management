# Replacing cycles with plans

Status: implemented 2026-12-14, not yet deployed. Left to do: drop the old `status` column in the release after this one, and retake the screenshots in the PDF guides.

## Goal

Users stop seeing "cycles". Staff and admins work with **plans**, which they can create, duplicate, edit and delete freely. At any time, at most one plan is **active** and at most one is **open for voting**.

| | Who sees it | Where |
|---|---|---|
| Active plan | Members, staff | Members: Schedule, shared club links. Staff: also Circulation |
| Plan open for voting | Members, staff | Members: Preferences |
| Any other plan | Staff and admins only | Plans section of Admin, Schedule, Preferences |

## Agreed behaviour

- Plans can overlap in dates. Overlaps are never blocked or flagged.
- Kit clashes are checked within a plan, never between plans.
- Activating a plan is manual and takes effect immediately. Nothing is scheduled, and the previous plan stops being active in the same step.
- Opening voting is also manual. Opening it on one plan closes it on any other, after a confirmation.
- The two settings are independent, so a plan can be active, open for voting, both or neither.
- Plans can be built without opening voting. Today a cycle must be collecting votes before its schedule can be edited.
- All staff and admins can create, duplicate and edit plans, and delete plans that have never been active.

## Choices made in this plan

These weren't discussed explicitly. Change any that are wrong before starting.

1. **Preferences on the active plan become read-only** unless that plan is also open for voting. Today members can keep changing choices after publication. Collecting choices from a late-joining club means opening voting on the active plan, which closes it on the next one.
2. **The voting deadline still applies.** After it, the plan stays the voting plan but choices are read-only. It is only required when opening voting.
3. **Meetings no longer have to fall after the deadline.** That rule would break same-date duplicates and mid-year plans. Opening voting shows a note if meetings fall before the deadline.
4. **Every meeting needs a kit before activation**, as for publishing today.
5. **A plan that has been active** must be archived before it can be deleted, and only admins can delete it permanently, as today. The active plan can't be archived, deleted or cleared.
6. **There is no "deactivate".** To go back, activate the previous plan again.

## How activation works

Because the switch is immediate, the old plan's remaining meetings disappear from members' schedules straight away. The confirmation therefore shows:

- The old plan's remaining meetings that members will stop seeing, by count and by club.
- The new plan's first meeting date, with a warning if that leaves a gap. For example: "Members will see no meetings until 14 January."
- Kits still out, and any that the new plan needs before they are due back.
- The new plan's unresolved conflicts, and any unassigned meetings, which block activation.

On confirmation, one transaction:

1. applies the new plan's working draft, if it has one
2. takes a checkpoint of both plans
3. switches the active plan

Like publishing today, it uses a validation token, so it fails safely if anything changed after the preview.

## How duplication works

| | Same dates | New dates |
|---|---|---|
| Use | Try an alternative | Start next year's plan |
| Name and months | New name, same months | New name and first month; same length by default |
| Meetings | Copied exactly | Recalculated from each club's meeting rule, for clubs in the source plan |
| Votes and final rankings | Copied | Copied, with the change described below |
| Kit assignments and locks | Copied | Not copied |
| Unpublished draft changes | Included | Not applicable, as meetings are recalculated |
| Active, voting, history | Not copied | Not copied |

- Copies are snapshots. Later changes to either plan don't affect the other.
- **New dates marks this year's books as "Already read" in the copied votes.** Otherwise each club's top choices would be the books it has just read, and generation would pick them again. Only titles assigned to that club in the source plan are marked. They are also removed from copied final rankings.
- Archived clubs and their votes are left out.
- Every copied meeting and assignment gets a new ID.

## Data changes (migrations 029 and 030)

Keep the `cycles` table and `cycle_id` columns. Renaming them would touch every query for no user benefit.

**On `cycles`**
- `is_active boolean NOT NULL DEFAULT false`
- `voting_open boolean NOT NULL DEFAULT false`
- `first_activated_at timestamptz`, which records whether a plan has ever been active
- `deadline` becomes nullable, with a check that it is set when `voting_open` is true
- Two partial unique indexes on `library_service_id`, one `WHERE is_active` and one `WHERE voting_open`, so the database enforces "only one" per library
- A check that an archived plan is neither active nor open for voting

**New `kit_loans` table**, with one row per kit currently out: kit, club, due date, pickup event, and the plan and assignment it came from. The plan and assignment are stored as plain values without foreign keys.

This table is what makes an immediate switch safe. Circulation currently works out who has a kit, and when it is due, from published assignments. After a switch, the old plan's loans would vanish, or a same-date copy could claim loans that never happened under it. Recording the loan at pickup removes that dependency.

**Existing data**, for each library:
- Active: of the published, unarchived cycles, the one covering today. Failing that, the nearest upcoming, then the most recent. This matches the member default in `selectMemberScheduleCycle`.
- Open for voting: of the collecting, unarchived cycles whose deadline hasn't passed, the one with the earliest deadline.
- All published cycles get `first_activated_at`.
- `kit_loans` is filled for kits currently out, using today's rule. Kits with no matching assignment get a row with no club or due date.

Before migrating, run this read-only query as the migration role. It lists each library's published and collecting cycles. The rows marked `active` and `voting` will be chosen; members will stop seeing the others.

```sql
SELECT library_service_id, status, name, starts_on, ends_on, deadline,
  CASE WHEN row_number() OVER (PARTITION BY library_service_id, status ORDER BY
      CASE WHEN status = 'collecting' THEN deadline END,
      CASE WHEN starts_on <= CURRENT_DATE AND ends_on >= CURRENT_DATE THEN 0 WHEN starts_on > CURRENT_DATE THEN 1 ELSE 2 END,
      CASE WHEN starts_on > CURRENT_DATE THEN starts_on END,
      CASE WHEN starts_on <= CURRENT_DATE AND ends_on >= CURRENT_DATE THEN starts_on ELSE ends_on END DESC, id) = 1
    THEN CASE status WHEN 'published' THEN 'active' ELSE 'voting' END ELSE '' END AS becomes
FROM cycles
WHERE archived_at IS NULL AND (status = 'published' OR (status = 'collecting' AND deadline >= CURRENT_DATE))
ORDER BY library_service_id, status DESC, becomes DESC, starts_on;
```

**`status` column:** keep it for one release, written alongside the new columns (active → `published`, open for voting → `collecting`, otherwise `drafted`), so older app builds keep working. Remove it later.

**Deployment:** the production API role needs `SELECT, INSERT, UPDATE, DELETE` granted on `kit_loans`, or requests fail with error 42501. Add the table, with row-level security, to the library deletion list, the Hume copy script and the expected schema used for repair.

## Phases

Each phase can ship on its own. Phases 1 and 2 don't change what users see, apart from the migration settling on one published and one collecting cycle.

### Phase 1: Loans independent of plans

- Create and fill `kit_loans`. Add a row on "picked up" or "delivered"; remove it on "returned".
- At pickup, match the kit to the active plan's assignment with the earliest pickup date that isn't past its due date. If there is none, use the most recent. Record the loan without a due date if nothing matches.
- Replace the four copies of the "current loan" rule: [circulation.tsx](../src/app/circulation.tsx), [logic.ts](../src/domain/logic.ts), [schedule-warnings.js](../server/src/routes/schedule-warnings.js) and [archive.js](../server/src/routes/archive.js).

**Done when:** due dates and overdue kits are unchanged for existing data, and stay correct when the plan they came from is replaced or archived.

### Phase 2: Server rules

- Add the plan columns, indexes and data migration.
- New endpoints:
  - `POST /cycles/:id/activate/preview` and `/activate`
  - `POST /cycles/:id/voting` to open (with a deadline) or close voting
  - `POST /cycles/:id/duplicate`, in one transaction, with the same 2 MB body limit as schedule saves because new-date meetings are calculated in the app
- Replace status checks in `cycles`, `schedules`, `drafts`, `ballots`, `checkpoint-util` and `scoped`. Remove "collecting before drafting".
- Saving or publishing a non-active plan's draft updates that plan without making it visible, and may leave meetings unassigned.
- Members' Preferences data contains only the voting plan. Members' Schedule data and shared club links contain only the active plan. Ballot and ranking saves are refused for any other plan.
- Limit checks to the right plan. These currently look across all cycles:
  - Clash warnings and schedule generation: this plan, plus kits currently out.
  - The "shared inputs changed" check: this plan's revision only, so editing one plan doesn't interrupt another.
  - **Turnaround buffer in lending settings:** active plan only. Otherwise a same-date copy, which uses the same kits on the same dates, would stop the setting from ever being changed.
  - **Reading history edits:** active plan's upcoming meetings only. Otherwise any experimental plan could block them.
- Satisfaction scores used in generation count plans that have been active, not copies.
- Remove the deadline rule from the server and from `logic.ts`, `schedule-options.ts`, `schedule-redate.ts`, `schedule-regeneration.ts` and `schedule-workspace.tsx`.
- Update library setup, the demo seed and the import scripts. A new library's first plan is open for voting, as now.

**Done when:** tests show the database rejects a second active or voting plan, two simultaneous activations leave exactly one active, and members can't load or vote on other plans.

### Phase 3: Plans in Admin

- Add a **Plans** section to [admin.tsx](../src/app/admin.tsx), available to staff and admins. The other Admin tools stay admin-only.
- List each plan's name, months, meetings with a kit, votes, and **Active** or **Voting open** badges. Active and voting plans come first, then the newest.
- Actions: New plan, Open schedule, Duplicate, Rename and edit months, Open or close voting, Activate, Archive, Delete.
- **New plan** asks for a name and months, and adds each club's meetings automatically. No deadline is needed.
- **Delete** takes one confirmation showing how many votes, meetings and assignments will go. Close voting first if it's open.
- Move archived plans here from the Cycles page.

**Done when:** every Cycles page action has a home, on both phone and desktop layouts.

### Phase 4: Schedule, Preferences and removing Cycles

- **Staff Schedule:** opens on the active plan, then the voting plan, then the newest. It currently opens on the first cycle by ID. The picker shows badges and a **Manage plans** link.
- **Main button:** "Publish changes" on the active plan, "Activate plan" on others. Other plans also get "Save to plan" in the ⋯ menu, so named checkpoints include the latest work.
- **Staff Preferences:** opens on the voting plan. Add the votes-by-club progress table from the Cycles page.
- **Member Preferences:** no picker. Shows the voting plan's name and deadline, or "No plan is open for voting."
- **Member Schedule:** no picker. Shows the active plan, or "No schedule is available yet."
- If voting moves to another plan while a member has unsaved choices, explain that and don't save them to the wrong plan.
- Remove the Cycles page and its navigation item. Redirect `/cycles` to Admin.
- Replace "cycle" with "plan" in all user-facing text, including errors, exports, checkpoint reasons, the share panel and library setup.

**Done when:** a search finds no user-facing "cycle", and a full year can be run without the old page: create, vote, generate, activate, edit, duplicate, switch.

### Phase 5: Documentation and cleanup

- Update the README and the schedule editing guide, including screenshots.
- Once older app builds are no longer in use, drop `status` and the old reopen and clear endpoints.

## Testing

- **Server:** "only one" rules, separate libraries, activation preview going stale, both duplication modes, draft changes included in copies, deletion rules, loans across a switch.
- **App logic:** generation ignores other plans, month shifting including skipped months and six-weekly clubs, default plan selection.
- **By hand:** switch plans while a kit is out, then check its due date in Circulation and record its return.
- Run lint and typecheck for each phase. 29 server integration tests already failed before this work, so compare results with a clean checkout rather than expecting a full pass.

## Main risks

| Risk | How it's handled |
|---|---|
| Activating too early hides this year's remaining meetings | Preview lists them and warns about gaps; the previous plan can be activated again |
| Loans lose their due dates at the switch | Phase 1 ships before switching is possible |
| Experimental plans interfere with real ones | Checks limited to one plan; non-active plans are never sent to members |
| The migration picks the wrong active or voting plan | Read-only check of the choices before migrating |

## Not included

- Scheduled activation
- Merging changes between plans
- Adding finished books to a club's reading history automatically
- Stronger server-side role checks, which remain a separate task
