const express = require('express');
const { createHash, randomUUID } = require('node:crypto');
const { HttpError, object, text, integer, boolean } = require('../http');
const { allowEventDeletion, date, id, list, unique } = require('./workflow-util');
const { clubCode, clubCodes, grantAccess, requireAccess } = require('../access');
const { requireAccount } = require('../auth');
const { withLibraryService, withTransaction } = require('../db');
const { clubRule } = require('./club-rule');
const { validatePlan } = require('./cycles');
const { coverUrl } = require('./titles');

const router = express.Router();
const tables = [
  'kit_loans', 'schedule_checkpoints', 'cycle_working_drafts', 'schedule_assignments', 'finalized_rankings', 'finalized_groups', 'ballot_marks', 'ballots',
  'meeting_slots', 'club_history', 'club_kits', 'memberships', 'membership_versions',
  'firebase_identities', 'people', 'kit_identifiers', 'title_label_assignments',
  'circulation_events', 'kits', 'titles', 'kit_labels', 'cycles', 'clubs', 'lending_settings',
];

const maxLibraries = 5;
async function checkLibraryLimit(c, uid) {
  // Held until the transaction ends, so simultaneous requests can't pass the limit together.
  await c.query('SELECT pg_advisory_xact_lock(180313025, hashtext($1))', [uid]);
  const created = (await c.query(`SELECT count(*)::int AS count FROM library_services s WHERE created_by=$1
    AND NOT EXISTS (SELECT 1 FROM demo_libraries d WHERE d.library_service_id=s.id)`, [uid])).rows[0].count;
  if (created >= maxLibraries) throw new HttpError(409, `You have already created ${maxLibraries} libraries. Delete one from its Admin page first.`);
}

// Only the name and branches are needed. Books, clubs and a plan can all be added later.
// Up to a year, for loan lengths and the gap between loans.
function days(value, field, minimum) {
  if (integer(value, field, minimum) > 365) throw new HttpError(400, `${field} is invalid.`);
  return value;
}
// Apps from before setup templates leave out the fields that have defaults here.
function setupInput(value) {
  const b = object(value);
  const requestId = id(b.requestId, 'requestId');
  const name = text(b.name, 'name', true, 200);
  const branches = unique(list(b.branches, 'branches', 100).map((branch) => text(branch, 'branch', true, 200)), 'branches');
  if (!branches.length) throw new HttpError(400, 'Add at least one branch.');
  const titles = list(b.titles, 'titles', 100).map((item) => {
    const title = object(item);
    const copies = integer(title.copies, 'copies', 1);
    if (copies > 10000) throw new HttpError(400, 'copies is invalid.');
    const branch = title.branch === undefined ? branches[0] : text(title.branch, 'title branch', true, 200);
    if (!branches.includes(branch)) throw new HttpError(400, 'Each book must use one of the library’s branches.');
    return { name: text(title.name, 'title name', true, 200), branch, author: text(title.author, 'author', true, 200),
      isbn: text(title.isbn, 'isbn', false, 40), copies, pages: title.pages === undefined ? 0 : integer(title.pages, 'pages', 0),
      genres: title.genres === undefined ? '' : text(title.genres, 'genres', false, 2000), coverUrl: coverUrl(title.coverUrl) };
  });
  const clubs = list(b.clubs, 'clubs', 50).map((item) => {
    const club = object(item);
    const branch = text(club.branch, 'club branch', true, 200);
    if (!branches.includes(branch)) throw new HttpError(400, 'Each club must use one of the library’s branches.');
    return { id: id(club.id, 'club id'), name: text(club.name, 'club name', true, 200), size: integer(club.size, 'club size', 1), branch,
      rule: clubRule({ cadence: club.cadence ?? 1, pickupOffsetDays: club.pickupOffsetDays ?? -7, skipMonths: club.skipMonths ?? 0,
        meetingWeekday: club.meetingWeekday, meetingOccurrence: club.meetingOccurrence }),
      address: club.address === undefined ? '' : text(club.address, 'club address').trim() };
  });
  unique(clubs.map((club) => club.id), 'clubs');
  return { requestId, name, branches, loanDays: b.loanDays === undefined ? 28 : days(b.loanDays, 'loanDays', 1),
    bufferDays: b.bufferDays === undefined ? 3 : days(b.bufferDays, 'bufferDays', 0), titles, clubs, plan: b.plan === null ? null : planInput(b.plan, titles, clubs) };
}
function planInput(value, titles, clubs) {
  const plan = { ...validatePlan(value, { requireSlots: true }), deadline: null };
  if (plan.slots.some((slot) => !clubs.some((club) => club.id === slot.clubId))) throw new HttpError(400, 'Every meeting must belong to one of the clubs.');
  if (!boolean(value.openVoting, 'openVoting')) return plan;
  if (!titles.length || !clubs.length) throw new HttpError(400, 'Voting needs at least one book and one club.');
  return { ...plan, deadline: date(value.deadline, 'deadline') };
}

// What the last step of setup shows: the new library, and each club's code to share.
async function setupResult(serviceId) {
  return withLibraryService(serviceId, () => withTransaction(async (c) => {
    const service = (await c.query('SELECT id,name FROM library_services WHERE id=$1', [serviceId])).rows[0];
    const codes = new Map((await clubCodes(c, serviceId)).map((row) => [row.clubId, row.code]));
    const clubs = (await c.query('SELECT id,name FROM clubs WHERE archived_at IS NULL ORDER BY lower(name),id')).rows;
    return { ...service, clubs: clubs.filter((club) => codes.has(club.id)).map((club) => ({ ...club, code: codes.get(club.id) })) };
  }));
}

router.post('/library-services/setup', requireAccount, async (req, res) => {
  const b = setupInput(req.body);
  const hash = createHash('sha256').update(JSON.stringify(b)).digest('hex');
  const serviceId = randomUUID();
  const { uid, email = null } = req.auth;
  const result = await withLibraryService(serviceId, () => withTransaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(180313024, hashtext($1))', [`${uid}:${b.requestId}`]);
    const previous = await c.query('SELECT id,setup_payload_hash FROM library_services WHERE created_by=$1 AND setup_request_id=$2', [uid, b.requestId]);
    if (previous.rowCount) {
      if (previous.rows[0].setup_payload_hash !== hash) throw new HttpError(409, 'This setup request was already used with different details.');
      await requireAccess(uid, previous.rows[0].id, c);
      return { id: previous.rows[0].id, existing: true };
    }
    await checkLibraryLimit(c, uid);
    if (b.plan?.deadline && !(await c.query('SELECT $1::date >= CURRENT_DATE AS valid', [b.plan.deadline])).rows[0].valid) {
      throw new HttpError(400, 'The voting deadline must be today or later.');
    }
    await c.query('INSERT INTO library_services(id,name,created_by,setup_request_id,setup_payload_hash) VALUES($1,$2,$3,$4,$5)',
      [serviceId, b.name, uid, b.requestId, hash]);
    await grantAccess(c, { uid, email, serviceId, grantedBy: 'creator' });
    await c.query('INSERT INTO lending_settings(name,branches,loan_days,buffer_days) VALUES($1,$2,$3,$4)', [b.name, b.branches, b.loanDays, b.bufferDays]);
    for (const title of b.titles) {
      const titleId = randomUUID();
      const kitId = randomUUID();
      await c.query('INSERT INTO titles(id,name,author,isbn,pages,genres,cover_url) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [titleId, title.name, title.author, title.isbn, title.pages, title.genres, title.coverUrl]);
      await c.query("INSERT INTO kits(id,title_id,branch,copies,extras) VALUES($1,$2,$3,$4,'')", [kitId, titleId, title.branch, title.copies]);
      await c.query("INSERT INTO kit_identifiers(kit_id,identifier,kind) VALUES($1,$2,'kit')", [kitId, `starter-${kitId}`]);
    }
    for (const club of b.clubs) {
      await c.query(`INSERT INTO clubs(id,name,branch,size,cadence,meeting_weekday,meeting_occurrence,pickup_offset_days,skip_months,pickup,address)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [club.id, club.name, club.branch, club.size, ...club.rule, club.address ? 'delivery' : 'pickup', club.address]);
      await clubCode(c, { serviceId, clubId: club.id, createdBy: uid });
    }
    if (b.plan) {
      const planId = randomUUID();
      await c.query("INSERT INTO cycles(id,name,deadline,starts_on,ends_on,status,voting_open) VALUES($1,$2,$3,$4,$5,'drafted',$6)",
        [planId, b.plan.name, b.plan.deadline, b.plan.startsOn, b.plan.endsOn, b.plan.deadline !== null]);
      for (const slot of b.plan.slots) {
        await c.query('INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES($1,$2,$3,$4,$5)', [slot.id, planId, slot.clubId, slot.month, slot.meeting]);
      }
    }
    return { id: serviceId, existing: false };
  }, { allowMissingService: true }));
  res.status(result.existing ? 200 : 201).json(await setupResult(result.id));
});

router.get('/library-services/setup/:requestId', requireAccount, async (req, res) => {
  const requestId = id(req.params.requestId, 'requestId');
  const found = await withTransaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(180313024, hashtext($1))', [`${req.auth.uid}:${requestId}`]);
    const result = await c.query('SELECT id FROM library_services WHERE created_by=$1 AND setup_request_id=$2', [req.auth.uid, requestId]);
    if (!result.rowCount) throw new HttpError(404, 'Setup result not found.');
    await requireAccess(req.auth.uid, result.rows[0].id, c);
    return result.rows[0].id;
  });
  res.json(await setupResult(found));
});

// Children before parents, so rows can be deleted in this order.
async function tablesToDelete(c) {
  const scopedTables = [...tables];
  if ((await c.query("SELECT to_regclass('kit_label_assignments') IS NOT NULL AS present")).rows[0].present) {
    scopedTables.splice(scopedTables.indexOf('title_label_assignments'), 0, 'kit_label_assignments');
  }
  return scopedTables;
}
// Everything in the library. Call it inside that library, in a transaction with exclusiveService.
async function deleteLibrary(c, serviceId) {
  await allowEventDeletion(c, serviceId);
  for (const table of await tablesToDelete(c)) await c.query(`DELETE FROM ${table} WHERE library_service_id=$1`, [serviceId]);
  await c.query('DELETE FROM library_services WHERE id=$1', [serviceId]);
}

async function deletionSnapshot(c, serviceId) {
  const service = (await c.query('SELECT id,name FROM library_services WHERE id=$1', [serviceId])).rows[0];
  if (!service) throw new HttpError(404, 'Library service not found.');
  const counts = {};
  const fingerprints = {};
  for (const table of await tablesToDelete(c)) {
    const result = await c.query(`SELECT count(*)::int AS count,
      md5(COALESCE(string_agg(md5(row_to_json(t)::text), '' ORDER BY md5(row_to_json(t)::text)), '')) AS fingerprint
      FROM ${table} t WHERE library_service_id=$1`, [serviceId]);
    counts[table] = result.rows[0].count;
    fingerprints[table] = result.rows[0].fingerprint;
  }
  const token = createHash('sha256').update(JSON.stringify({ service, counts, fingerprints })).digest('hex');
  return { service, counts, token };
}

router.post('/library-services/:serviceId/deletion-preview', requireAccount, async (req, res) => {
  const serviceId = id(req.params.serviceId, 'serviceId');
  await requireAccess(req.auth.uid, serviceId);
  const preview = await withLibraryService(serviceId, () => withTransaction(
    (c) => deletionSnapshot(c, serviceId), { exclusiveService: true }));
  res.json({ service: preview.service, counts: preview.counts, token: preview.token });
});

router.delete('/library-services/:serviceId', requireAccount, async (req, res) => {
  const serviceId = id(req.params.serviceId, 'serviceId');
  await requireAccess(req.auth.uid, serviceId);
  const body = object(req.body);
  if (body.acknowledge !== true || typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) {
    throw new HttpError(400, 'Review and confirm the service deletion preview first.');
  }
  await withLibraryService(serviceId, () => withTransaction(async (c) => {
    const preview = await deletionSnapshot(c, serviceId);
    if (body.name !== preview.service.name || body.token !== preview.token) {
      throw new HttpError(409, 'Service details changed or the name does not match. Review the deletion again.');
    }
    await deleteLibrary(c, serviceId);
  }, { exclusiveService: true }));
  res.status(204).end();
});

module.exports = { router, checkLibraryLimit, deleteLibrary };
