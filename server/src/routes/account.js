const express = require('express');
const access = require('../access');
const { requireAccount } = require('../auth');
const { withLibraryService, withTransaction } = require('../db');
const { HttpError, object } = require('../http');
const { deleteLibrary } = require('./library-services');
const { deletePerson } = require('./users');
const { id, list, unique } = require('./workflow-util');

// Lets someone delete their account's data. The app then deletes the Firebase sign-in itself, which
// has to come last because it is what authorises this.
const router = express.Router();
const recentSeconds = 5 * 60;
const changed = 'Who can open your libraries has changed. Review what will be deleted again.';

router.get('/account/deletion', requireAccount, async (req, res) => {
  const libraries = await withTransaction((c) => access.accountLibraries(c, req.auth.uid));
  res.json({ libraries: libraries.map(({ id: serviceId, name, demo, sole }) => ({ id: serviceId, name, demo, outcome: sole ? 'delete' : 'leave' })) });
});

// Removes the account from one library, or the library itself when nobody else can open it.
async function leaveLibrary(serviceId, uid, confirmed) {
  await withLibraryService(serviceId, () => withTransaction(async (c) => {
    // Checked again here, because the lock stops anyone else joining or leaving until this is done.
    const library = (await access.accountLibraries(c, uid)).find((item) => item.id === serviceId);
    if (library?.sole) {
      if (!library.demo && !confirmed.has(serviceId)) throw new HttpError(409, changed);
      await deleteLibrary(c, serviceId);
      return;
    }
    const people = (await c.query('DELETE FROM firebase_identities WHERE uid=$1 RETURNING person_id', [uid])).rows;
    for (const person of people) await deletePerson(c, person.person_id);
    await c.query('UPDATE schedule_checkpoints SET created_by=NULL WHERE created_by=$1', [uid]);
    await c.query('UPDATE cycle_working_drafts SET updated_by=NULL WHERE updated_by=$1', [uid]);
    await c.query('UPDATE clubs SET archived_by=NULL WHERE archived_by=$1', [uid]);
    await c.query('UPDATE cycles SET archived_by=NULL WHERE archived_by=$1', [uid]);
    await access.removeAccess(c, serviceId, uid);
  }, { exclusiveService: true })).catch((error) => {
    // Someone else has just deleted it.
    if (!(error instanceof HttpError && error.status === 404)) throw error;
  });
}

// Every step does nothing if it is already done, so a request that was cut off can be sent again.
router.delete('/account', requireAccount, async (req, res) => {
  const { uid, auth_time: signedInAt } = req.auth;
  // Not a 401, which would sign the app out.
  if (!Number.isFinite(signedInAt) || Date.now() / 1000 - signedInAt > recentSeconds) {
    throw new HttpError(403, 'Enter your password again to delete your account.');
  }
  const body = object(req.body);
  if (body.acknowledge !== true) throw new HttpError(400, 'Review and confirm the account deletion first.');
  const confirmed = new Set(unique(list(body.deleteLibraries, 'deleteLibraries').map((item) => id(item, 'deleteLibraries')), 'deleteLibraries'));

  const { libraries, serviceIds } = await withTransaction(async (c) => ({
    libraries: await access.accountLibraries(c, uid), serviceIds: await access.librariesToClear(c, uid),
  }));
  if (libraries.some((library) => library.sole && !library.demo && !confirmed.has(library.id))) throw new HttpError(409, changed);
  // Includes libraries the account can no longer open, which may still hold its name.
  for (const serviceId of serviceIds) await leaveLibrary(serviceId, uid, confirmed);
  await withTransaction(async (c) => {
    // A library joined or created on another device in the meantime.
    if ((await access.accountLibraries(c, uid)).length) throw new HttpError(409, changed);
    await access.forgetAccount(c, uid);
  });
  res.status(204).end();
});

module.exports = router;
