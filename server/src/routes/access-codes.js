const express = require('express');
const { randomUUID } = require('node:crypto');
const access = require('../access');
const { requireAccount, requireMember } = require('../auth');
const { withLibraryService, withTransaction } = require('../db');
const { HttpError, object, text, boolean } = require('../http');
const { rateLimit } = require('../rate-limit');
const { deletePerson } = require('./users');
const { id, one, transaction } = require('./workflow-util');

const maxClubMembers = 200;
const notFound = 'That code isn’t right, or it has been replaced. Check it, or ask your library for a new one.';

// Wrong codes are counted per address. The limit is generous because a whole club may share one.
const wrongCodes = rateLimit({ max: 100, windowMs: 10 * 60 * 1000, message: 'Too many attempts. Wait a few minutes and try again.' });
async function lookUp(req, code) {
  wrongCodes.check(req.ip);
  const found = await access.findCode(code);
  if (!found) { wrongCodes.add(req.ip); throw new HttpError(404, notFound); }
  return found;
}
// Runs work in the code's library, holding the code so it can't be reset or used twice meanwhile.
function withCode(code, found, work) {
  return withLibraryService(found.serviceId, () => transaction(async (c) => {
    const held = await access.findCode(code, c, { lock: true });
    if (!held) throw new HttpError(404, notFound);
    return work(c, held);
  }));
}
async function openClub(c, clubId) {
  const club = (await c.query('SELECT id,name FROM clubs WHERE id=$1 AND archived_at IS NULL', [clubId])).rows[0];
  if (!club) throw new HttpError(404, 'This club is no longer running. Ask your library for another code.');
  return club;
}
const clubPeople = `SELECT p.id,p.name FROM memberships m JOIN people p ON p.id=m.person_id WHERE m.club_id=$1 AND p.role='member'`;
async function addToClub(c, clubId, personId) {
  const added = await c.query('INSERT INTO memberships(club_id,person_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [clubId, personId]);
  if (added.rowCount) await c.query('INSERT INTO membership_versions(club_id,revision) VALUES($1,1) ON CONFLICT(club_id) DO UPDATE SET revision=membership_versions.revision+1', [clubId]);
}
async function describe(c, serviceId, personId) {
  return {
    service: await one(c, 'SELECT id,name FROM library_services WHERE id=$1', [serviceId], 'Library service'),
    person: await one(c, 'SELECT id,name,role,revision FROM people WHERE id=$1', [personId], 'User'),
    // Where to send them first: voting, or the schedule.
    votingOpen: (await c.query('SELECT 1 FROM cycles WHERE voting_open AND archived_at IS NULL AND deadline>=CURRENT_DATE')).rowCount > 0,
  };
}

// Reached before a library is chosen: the code or the session says which one.
const open = express.Router();

open.post('/access-codes/preview', async (req, res) => {
  const found = await lookUp(req, object(req.body).code);
  res.json(await withLibraryService(found.serviceId, () => withTransaction(async (c) => {
    const { name: library } = await one(c, 'SELECT name FROM library_services WHERE id=$1', [found.serviceId], 'Library service');
    if (found.kind === 'staff') return { kind: 'staff', library };
    const club = await openClub(c, found.clubId);
    return { kind: 'club', library, serviceId: found.serviceId, club: club.name, members: (await c.query(`${clubPeople} ORDER BY lower(p.name),p.id`, [club.id])).rows };
  }, { readOnly: true })));
});

// Signs a device in as a member: someone already in the club, or a new person with the name given.
open.post('/member-sessions', async (req, res) => {
  const b = object(req.body);
  if ((b.personId === undefined) === (b.name === undefined)) throw new HttpError(400, 'Choose your name or enter a new one.');
  const chosen = b.personId === undefined ? null : id(b.personId, 'personId');
  const name = chosen ? null : text(b.name, 'name', true, 200);
  const found = await lookUp(req, b.code);
  if (found.kind !== 'club') throw new HttpError(409, 'This code is for library staff. Sign in or create an account to use it.');
  res.status(201).json(await withCode(b.code, found, async (c, { codeHash, clubId, serviceId }) => {
    await openClub(c, clubId);
    const people = (await c.query(clubPeople, [clubId])).rows;
    let personId = chosen;
    if (chosen) {
      if (!people.some((person) => person.id === chosen)) throw new HttpError(404, 'That person is no longer in this club.');
    } else {
      if (people.some((person) => person.name.trim().toLowerCase() === name.toLowerCase())) {
        throw new HttpError(409, 'Someone with that name is already in this club. If it’s you, pick your name from the list. If not, add an initial.');
      }
      if (people.length >= maxClubMembers) throw new HttpError(409, 'This club is full. Ask your library for help.');
      personId = randomUUID();
      await c.query("INSERT INTO people(id,name,role) VALUES($1,$2,'member')", [personId, name]);
      await addToClub(c, clubId, personId);
    }
    const token = await access.createMemberSession(c, { serviceId, personId, codeHash });
    return { token, ...await describe(c, serviceId, personId) };
  }));
});

open.get('/member-session', async (req, res) => {
  const { serviceId, personId } = requireMemberSession(req);
  res.json(await withLibraryService(serviceId, () => withTransaction((c) => describe(c, serviceId, personId), { readOnly: true })));
});
open.delete('/member-session', async (req, res) => {
  await access.endMemberSession(requireMemberSession(req).tokenHash);
  res.status(204).end();
});
// Deletes the member themselves, with their votes. Every device signed in as them is signed out.
open.delete('/member-session/person', async (req, res) => {
  const { serviceId, personId } = requireMemberSession(req);
  await withLibraryService(serviceId, () => transaction(async (c) => {
    await requireMember(personId, c);
    await deletePerson(c, personId);
  }));
  res.status(204).end();
});
// Joins another club in the same library, as the person already signed in.
open.post('/member-session/clubs', async (req, res) => {
  const { serviceId, personId } = requireMemberSession(req);
  const { code } = object(req.body);
  const found = await lookUp(req, code);
  if (found.kind !== 'club') throw new HttpError(409, 'This code is for library staff, not a club.');
  if (found.serviceId !== serviceId) throw new HttpError(409, 'This code is for a different library. Sign out first, then use it.');
  res.json(await withCode(code, found, async (c, { clubId }) => {
    const club = await openClub(c, clubId);
    await addToClub(c, clubId, personId);
    return club;
  }));
});

// Links the signed-in account to a library with a staff code.
open.post('/access-codes/redeem', requireAccount, async (req, res) => {
  const { code } = object(req.body);
  const found = await lookUp(req, code);
  if (found.kind !== 'staff') throw new HttpError(409, 'This is a club code, for members. Sign out to join as a member.');
  res.json(await withCode(code, found, async (c, { codeHash, serviceId }) => {
    // Someone who already has access doesn't use up the invite.
    if (await access.grantAccess(c, { uid: req.auth.uid, email: req.auth.email ?? null, serviceId, grantedBy: 'invite' })) {
      await access.useStaffCode(c, codeHash, req.auth.uid);
    }
    return one(c, 'SELECT id,name FROM library_services WHERE id=$1', [serviceId], 'Library service');
  }));
});

function requireMemberSession(req) {
  if (!req.member) throw new HttpError(403, 'Only members can do this.');
  return req.member;
}

// For staff, inside their selected library.
const scoped = express.Router();

scoped.post('/clubs/:clubId/access-code', requireAccount, async (req, res) => {
  const clubId = id(req.params.clubId, 'clubId');
  const reset = boolean(object(req.body).reset ?? false, 'reset');
  const code = await transaction(async (c) => {
    await one(c, 'SELECT id FROM clubs WHERE id=$1 AND archived_at IS NULL', [clubId], 'Club');
    return access.clubCode(c, { serviceId: req.serviceId, clubId, createdBy: req.auth.uid, reset });
  });
  res.json({ code });
});
scoped.post('/staff-invites', requireAccount, async (req, res) => {
  res.status(201).json(await withTransaction((c) => access.createStaffCode(c, { serviceId: req.serviceId, createdBy: req.auth.uid })));
});
scoped.get('/library-access', requireAccount, async (req, res) => {
  const accounts = await withTransaction((c) => access.listAccess(c, req.serviceId));
  res.json(accounts.map((account) => ({ ...account, you: account.uid === req.auth.uid })));
});
scoped.delete('/library-access/:uid', requireAccount, async (req, res) => {
  const uid = text(req.params.uid, 'uid', true, 200);
  await transaction((c) => access.revokeAccess(c, req.serviceId, uid));
  res.status(204).end();
});

module.exports = { open, scoped };
