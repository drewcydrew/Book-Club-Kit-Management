const express = require('express');
const { randomUUID } = require('node:crypto');
const { countGuests, createGuest, expiredGuests, grantAccess } = require('../access');
const { getPool, withLibraryService, withTransaction } = require('../db');
const { demoName, insertDemo } = require('../demo-library');
const { HttpError } = require('../http');
const { rateLimit } = require('../rate-limit');
const { deleteLibrary } = require('./library-services');

// Each account, and each guest without one, has at most one demo library. It is an ordinary library that
// only they can open, so every page works in it and nothing done there reaches anyone else.
const router = express.Router();
const restarts = rateLimit({ max: 10, windowMs: 60 * 60 * 1000, message: 'You’ve started the demo again several times. Wait a while and try again.' });
// Counted per address, and generous because a whole library may share one.
const newGuests = rateLimit({ max: 30, windowMs: 60 * 60 * 1000, message: 'Too many demos have been started from here. Wait a while, or create an account.' });
const maxGuests = 500;

const demoOf = async (c, uid) => (await c.query(`SELECT d.library_service_id AS id,s.name FROM demo_libraries d
  LEFT JOIN library_services s ON s.id=d.library_service_id WHERE d.uid=$1`, [uid])).rows[0] ?? null;

// The person's demo, made if they don't have one.
async function openDemo({ uid, email = null }) {
  const serviceId = randomUUID();
  return withLibraryService(serviceId, () => withTransaction(async (c) => {
    // Held until the transaction ends, so two requests at once can't make two.
    await c.query('SELECT pg_advisory_xact_lock(180313026, hashtext($1))', [uid]);
    const existing = await demoOf(c, uid);
    if (existing?.id) return { id: existing.id, name: existing.name, demo: true };
    await c.query('INSERT INTO library_services(id,name,created_by) VALUES($1,$2,$3)', [serviceId, demoName, uid]);
    await c.query('INSERT INTO demo_libraries(uid,library_service_id) VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET library_service_id=EXCLUDED.library_service_id,created_at=clock_timestamp()', [uid, serviceId]);
    await grantAccess(c, { uid, email, serviceId, grantedBy: 'demo' });
    const { today } = (await c.query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS today")).rows[0];
    await insertDemo(c, today);
    return { id: serviceId, name: demoName, demo: true };
  }, { allowMissingService: true }));
}
async function deleteDemo(uid) {
  const old = await withTransaction((c) => demoOf(c, uid));
  if (!old?.id) return;
  await withLibraryService(old.id, () => withTransaction((c) => deleteLibrary(c, old.id), { exclusiveService: true })).catch((error) => {
    // Another request has just deleted it.
    if (!(error instanceof HttpError && error.status === 404)) throw error;
  });
}
// The guest's token stops working, because their row is what it is checked against.
async function endGuest(uid) {
  await deleteDemo(uid);
  await getPool().query('DELETE FROM demo_libraries WHERE uid=$1', [uid]);
}
// Run as new guests arrive, and clears more than arrive, so expired demos don't pile up.
async function clearExpiredGuests() {
  for (const uid of await expiredGuests(5)) await endGuest(uid);
}

// Opens a demo for someone without an account. Their device keeps the token.
router.post('/demo-sessions', async (req, res) => {
  newGuests.check(req.ip);
  newGuests.add(req.ip);
  void clearExpiredGuests().catch((error) => console.error('Unable to clear expired demos:', error.code || error.message));
  if (await countGuests() >= maxGuests) throw new HttpError(503, 'A lot of people are trying the demo right now. Create an account to open one, or try again later.');
  const guest = createGuest();
  await openDemo(guest);
  res.status(201).json({ token: guest.token });
});
router.delete('/demo-session', async (req, res) => {
  if (!req.auth.guest) throw new HttpError(403, 'Only guests can do this.');
  await endGuest(req.auth.uid);
  res.status(204).end();
});

router.post('/demo-library', async (req, res) => {
  res.json({ library: await openDemo(req.auth) });
});

router.post('/demo-library/restart', async (req, res) => {
  restarts.check(req.auth.uid);
  restarts.add(req.auth.uid);
  await deleteDemo(req.auth.uid);
  res.json({ library: await openDemo(req.auth) });
});

module.exports = { router, clearExpiredGuests };
