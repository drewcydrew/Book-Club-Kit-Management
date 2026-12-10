const { HttpError } = require('../http');

const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// Checks a proposed set of assignments for one cycle against kits, club history, lending
// settings and every other cycle's assignments. Returns the warnings, plus the inputs they
// were computed from so callers can fold them into a validation token.
// Assignments must already be matched to their meeting slots by the caller.
async function scheduleWarnings(c, { cycleId, cycleStatus, assignments, settings }) {
  const allOther = (await c.query(`SELECT a.id,a.cycle_id AS "cycleId",a.slot_id AS "slotId",a.club_id AS "clubId",a.kit_id AS "kitId",
    to_char(a.ready,'YYYY-MM-DD') AS ready,to_char(a.due,'YYYY-MM-DD') AS due,k.title_id AS "titleId",cy.status
    FROM schedule_assignments a JOIN kits k ON k.id=a.kit_id JOIN cycles cy ON cy.id=a.cycle_id WHERE a.cycle_id<>$1 AND cy.archived_at IS NULL ORDER BY a.id`, [cycleId])).rows;
  const existing = (await c.query(`SELECT id,slot_id AS "slotId",club_id AS "clubId",kit_id AS "kitId",to_char(ready,'YYYY-MM-DD') AS ready,to_char(meeting,'YYYY-MM-DD') AS meeting,
    to_char(due,'YYYY-MM-DD') AS due FROM schedule_assignments WHERE cycle_id=$1 ORDER BY id`, [cycleId])).rows;
  // Kits of the live assignments are included so changes to them can be checked too.
  const kitIds = [...new Set([...assignments, ...existing].map((a) => a.kitId))].sort();
  const clubIds = [...new Set(assignments.map((a) => a.clubId))];
  const kits = (await c.query('SELECT id,title_id AS "titleId",status FROM kits WHERE id=ANY($1) ORDER BY id FOR SHARE', [kitIds])).rows;
  const history = (await c.query('SELECT club_id,title_id FROM club_history WHERE club_id=ANY($1) ORDER BY club_id,title_id', [clubIds])).rows;
  const active = (await c.query(`SELECT DISTINCT ON (a.kit_id) a.kit_id AS "kitId",a.id,to_char(a.ready,'YYYY-MM-DD') AS ready,to_char(a.due,'YYYY-MM-DD') AS due
    FROM schedule_assignments a JOIN cycles cy ON cy.id=a.cycle_id WHERE a.kit_id=ANY($1) AND cy.status='published' AND cy.archived_at IS NULL AND a.ready <= CURRENT_DATE ORDER BY a.kit_id,a.ready DESC,a.id`, [kitIds])).rows;
  const dbToday = (await c.query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS today")).rows[0].today;
  const kitById = new Map(kits.map((r) => [r.id, r]));
  const readTitles = new Set(history.map((r) => `${r.club_id}|${r.title_id}`));
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const activeByKit = new Map(active.map((r) => [r.kitId, r]));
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
      if (cycleStatus !== 'published' || !historic) warn(a, { kind: 'alreadyRead', clubId: a.clubId, titleId: kit.titleId });
    }
    if (kit.status === 'out') {
      const current = activeByKit.get(a.kitId);
      if (!current || (current.id !== a.id && (a.ready <= addDays(current.due, settings.buffer_days) || (current.due < dbToday && a.ready <= addDays(dbToday, settings.buffer_days))))) {
        warn(a, { kind: 'kitOnLoan', kitId: a.kitId });
      }
    }
    const candidate = { ...a, titleId: kit.titleId };
    for (const other of [...allOther, ...enriched]) {
      if (other.cycleId === cycleId && other.clubId === a.clubId && other.titleId === kit.titleId) warn(a, { kind: 'titleRepeated', clubId: a.clubId, titleId: kit.titleId });
      if (other.kitId === a.kitId && a.ready <= addDays(other.due, settings.buffer_days) && other.ready <= addDays(a.due, settings.buffer_days)) {
        warn(a, { kind: 'loanClash', kitId: a.kitId, clubId: a.clubId, ready: a.ready, due: a.due,
          otherClubId: other.clubId, otherCycleId: other.cycleId, otherReady: other.ready, otherDue: other.due });
      }
    }
    enriched.push(candidate);
  }
  // Changes to the live schedule that members or circulation may already depend on.
  const proposedById = new Map(assignments.map((a) => [a.id, a]));
  for (const old of existing) {
    const now = proposedById.get(old.id);
    if (now && ['slotId', 'kitId', 'ready', 'meeting', 'due'].every((key) => old[key] === now[key])) continue;
    if (old.meeting < dbToday) warn(old, { kind: 'pastMeeting', meeting: old.meeting, removed: !now });
    else if (old.ready <= dbToday && kitById.get(old.kitId)?.status === 'out' && activeByKit.get(old.kitId)?.id === old.id) {
      warn(old, { kind: 'inCirculation', kitId: old.kitId, removed: !now });
    }
  }
  return { warnings, inputs: { kits, history, existing, active, allOther, dbToday } };
}

module.exports = { scheduleWarnings, addDays };
