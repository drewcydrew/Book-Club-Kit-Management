const express = require('express');
const { randomUUID } = require('node:crypto');
const { grantAccess } = require('../access');
const { withLibraryService, withTransaction } = require('../db');
const { demoName, insertDemo } = require('../demo-library');
const { HttpError, boolean, object } = require('../http');
const { rateLimit } = require('../rate-limit');
const { deleteLibrary } = require('./library-services');

// Each account has at most one demo library. It is an ordinary library that only that account can
// open, so every page works in it and nothing done there reaches anyone else.
const router = express.Router();
const restarts = rateLimit({ max: 10, windowMs: 60 * 60 * 1000, message: 'You’ve started the demo again several times. Wait a while and try again.' });

const demoOf = async (c, uid) => (await c.query(`SELECT d.library_service_id AS id,s.name FROM demo_libraries d
  LEFT JOIN library_services s ON s.id=d.library_service_id WHERE d.uid=$1`, [uid])).rows[0] ?? null;

// The account's demo, made if it doesn't have one. On a first visit, a demo they deleted stays deleted.
async function openDemo({ uid, email = null }, firstVisit) {
  const serviceId = randomUUID();
  return withLibraryService(serviceId, () => withTransaction(async (c) => {
    // Held until the transaction ends, so two requests at once can't make two.
    await c.query('SELECT pg_advisory_xact_lock(180313026, hashtext($1))', [uid]);
    const existing = await demoOf(c, uid);
    if (existing?.id) return { id: existing.id, name: existing.name, demo: true };
    if (existing && firstVisit) return null;
    await c.query('INSERT INTO library_services(id,name,created_by) VALUES($1,$2,$3)', [serviceId, demoName, uid]);
    await c.query('INSERT INTO demo_libraries(uid,library_service_id) VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET library_service_id=EXCLUDED.library_service_id,created_at=clock_timestamp()', [uid, serviceId]);
    await grantAccess(c, { uid, email, serviceId, grantedBy: 'demo' });
    const { today } = (await c.query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS today")).rows[0];
    await insertDemo(c, today);
    return { id: serviceId, name: demoName, demo: true };
  }, { allowMissingService: true }));
}

router.post('/demo-library', async (req, res) => {
  const firstVisit = boolean(object(req.body).firstVisit ?? false, 'firstVisit');
  res.json({ library: await openDemo(req.auth, firstVisit) });
});

router.post('/demo-library/restart', async (req, res) => {
  const { uid } = req.auth;
  restarts.check(uid);
  restarts.add(uid);
  const old = await withTransaction((c) => demoOf(c, uid));
  if (old?.id) {
    await withLibraryService(old.id, () => withTransaction((c) => deleteLibrary(c, old.id), { exclusiveService: true })).catch((error) => {
      // Another request has just deleted it.
      if (!(error instanceof HttpError && error.status === 404)) throw error;
    });
  }
  res.json({ library: await openDemo(req.auth, false) });
});

module.exports = router;
