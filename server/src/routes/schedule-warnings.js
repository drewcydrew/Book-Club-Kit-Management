const { HttpError } = require('../http');

const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Whether an assignment is the loan a kit is out on now. A replacement plan can hold the same
// loan under another assignment, so a matching club with overlapping dates counts too.
const isCurrentLoan = (loan, a) => loan.assignmentId === a.id || (loan.clubId !== null && loan.clubId === a.clubId && a.ready <= loan.due && loan.ready <= a.due);

// Whether a kit that is out won't be back in time for an assignment. Assignments that ended
// before the loan began don't conflict with it.
function blockedByLoan(loan, a, bufferDays, today) {
  if (!loan || !loan.due) return true;
  if (isCurrentLoan(loan, a) || a.due < loan.ready) return false;
  return a.ready <= addDays(loan.due, bufferDays) || (loan.due < today && a.ready <= addDays(today, bufferDays));
}

// Checks a proposed set of assignments for one plan against kits, club history, lending
// settings and kits that are out now. Other plans are never considered. Returns the warnings, plus the inputs they
// were computed from so callers can fold them into a validation token.
// Assignments must already be matched to their meeting slots by the caller.
async function scheduleWarnings(c, { cycleId, active, assignments, settings }) {
  const existing = (await c.query(`SELECT id,slot_id AS "slotId",club_id AS "clubId",kit_id AS "kitId",to_char(ready,'YYYY-MM-DD') AS ready,to_char(meeting,'YYYY-MM-DD') AS meeting,
    to_char(due,'YYYY-MM-DD') AS due FROM schedule_assignments WHERE cycle_id=$1 ORDER BY id`, [cycleId])).rows;
  // Kits of the live assignments are included so changes to them can be checked too.
  const kitIds = [...new Set([...assignments, ...existing].map((a) => a.kitId))].sort();
  const clubIds = [...new Set(assignments.map((a) => a.clubId))];
  const kits = (await c.query('SELECT id,title_id AS "titleId",status FROM kits WHERE id=ANY($1) ORDER BY id FOR SHARE', [kitIds])).rows;
  const history = (await c.query('SELECT club_id,title_id FROM club_history WHERE club_id=ANY($1) ORDER BY club_id,title_id', [clubIds])).rows;
  const loans = (await c.query(`SELECT kit_id AS "kitId",club_id AS "clubId",assignment_id AS "assignmentId",to_char(ready,'YYYY-MM-DD') AS ready,to_char(due,'YYYY-MM-DD') AS due
    FROM kit_loans WHERE kit_id=ANY($1) ORDER BY kit_id`, [kitIds])).rows;
  const dbToday = (await c.query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS today")).rows[0].today;
  const kitById = new Map(kits.map((r) => [r.id, r]));
  const readTitles = new Set(history.map((r) => `${r.club_id}|${r.title_id}`));
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const loanByKit = new Map(loans.map((r) => [r.kitId, r]));
  const enriched = [];
  const warnings = [];
  const warn = (a, issue) => warnings.push({ slotId: a.slotId, issue });
  for (const a of assignments) {
    const kit = kitById.get(a.kitId);
    if (!kit) throw new HttpError(404, 'Kit not found.');
    if (['inspection', 'unavailable'].includes(kit.status)) warn(a, { kind: 'kitUnavailable', kitId: a.kitId });
    const previous = existingById.get(a.id);
    const changed = !previous || previous.ready !== a.ready || previous.meeting !== a.meeting || previous.due !== a.due;
    if (changed && a.ready >= a.meeting) throw new HttpError(409, 'Pickup must be before the meeting.');
    const loanLength = (Date.parse(`${a.due}T00:00:00Z`) - Date.parse(`${a.ready}T00:00:00Z`)) / 86400000;
    if (loanLength > settings.loan_days + settings.buffer_days) warn(a, { kind: 'longLoan', days: loanLength, loanDays: settings.loan_days, bufferDays: settings.buffer_days });
    if (readTitles.has(`${a.clubId}|${kit.titleId}`)) {
      const historic = previous && previous.clubId === a.clubId && previous.kitId === a.kitId && previous.meeting === a.meeting && previous.meeting < dbToday;
      if (!active || !historic) warn(a, { kind: 'alreadyRead', clubId: a.clubId, titleId: kit.titleId });
    }
    if (kit.status === 'out' && blockedByLoan(loanByKit.get(a.kitId), a, settings.buffer_days, dbToday)) warn(a, { kind: 'kitOnLoan', kitId: a.kitId });
    const candidate = { ...a, titleId: kit.titleId };
    for (const other of enriched) {
      if (other.clubId === a.clubId && other.titleId === kit.titleId) warn(a, { kind: 'titleRepeated', clubId: a.clubId, titleId: kit.titleId });
      if (other.kitId === a.kitId && a.ready <= addDays(other.due, settings.buffer_days) && other.ready <= addDays(a.due, settings.buffer_days)) {
        warn(a, { kind: 'loanClash', kitId: a.kitId, clubId: a.clubId, ready: a.ready, due: a.due,
          otherClubId: other.clubId, otherCycleId: other.cycleId, otherReady: other.ready, otherDue: other.due });
      }
    }
    enriched.push(candidate);
  }
  // Changes to the live schedule that members or circulation may already depend on.
  const proposedById = new Map(assignments.map((a) => [a.id, a]));
  for (const old of active ? existing : []) {
    const now = proposedById.get(old.id);
    if (now && ['slotId', 'kitId', 'ready', 'meeting', 'due'].every((key) => old[key] === now[key])) continue;
    if (old.meeting < dbToday) warn(old, { kind: 'pastMeeting', meeting: old.meeting, removed: !now });
    else if (old.ready <= dbToday && kitById.get(old.kitId)?.status === 'out' && loanByKit.get(old.kitId)?.assignmentId === old.id) {
      warn(old, { kind: 'inCirculation', kitId: old.kitId, removed: !now });
    }
  }
  return { warnings, inputs: { kits, history, existing, loans, dbToday } };
}

module.exports = { scheduleWarnings, blockedByLoan, addDays };
