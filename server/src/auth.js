const { getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { randomUUID } = require('node:crypto');
const { findGuest, findMemberSession } = require('./access');
const { getPool } = require('./db');
const { HttpError } = require('./http');
const { firebaseOptions } = require('./firebase-config');
const { transaction } = require('./routes/workflow-util');

async function verifyToken(token) {
  try {
    const app = getApps().find((item) => item.name === 'book-club-auth') ||
      initializeApp(firebaseOptions(), 'book-club-auth');
    return await getAuth(app).verifyIdToken(token, true);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (['auth/argument-error', 'auth/id-token-expired', 'auth/id-token-revoked',
      'auth/invalid-id-token', 'auth/user-disabled', 'auth/user-not-found'].includes(error.code)) {
      throw new HttpError(401, 'Your session is invalid or expired. Sign in again.');
    }
    console.error('Firebase verification failed:', error.code || 'unknown');
    throw new HttpError(503, 'Unable to verify your session. Try again later.');
  }
}

// The only routes reachable without signing in. The first two need an access code, and the last opens a demo.
function isPublicRoute(method, path) {
  return method === 'POST' && /^\/(?:access-codes\/preview|member-sessions|demo-sessions)$/i.test(path);
}

// Everything a signed-in member can reach. Where a route names a person, it must be them.
const memberRoutes = {
  GET: [
    /^\/member-session$/i,
    /^\/users$/i,
    /^\/users\/(?<person>[^/]+)\/views\/(?:home|preferences|schedule)$/i,
    /^\/users\/(?<person>[^/]+)\/clubs\/[^/]+\/cycles\/[^/]+\/review$/i,
    /^\/covers$/i,
    /^\/titles\/[^/]+\/discussion-notes$/i,
  ],
  POST: [/^\/member-session\/clubs$/i],
  PUT: [
    /^\/cycles\/[^/]+\/clubs\/[^/]+\/ballots\/(?<person>[^/]+)$/i,
    /^\/cycles\/[^/]+\/clubs\/[^/]+\/ranking$/i,
  ],
  DELETE: [
    /^\/member-session$/i,
    /^\/member-session\/person$/i,
    /^\/users\/(?<person>[^/]+)\/clubs\/[^/]+$/i,
  ],
};
function memberMayUse(method, path, personId) {
  return (memberRoutes[method] ?? []).some((pattern) => {
    const match = pattern.exec(path);
    if (!match) return false;
    const person = match.groups?.person;
    if (person === undefined) return true;
    try { return decodeURIComponent(person) === personId; } catch { return false; }
  });
}

// Sets req.auth for a Firebase account or a guest in their own demo library, or req.member for a device
// that joined with a club code. Guests can do anything in their demo except what requireAccount guards.
function authenticate(verify = verifyToken, findMember = findMemberSession, findDemoGuest = findGuest) {
  return async (req, _res, next) => {
    const header = req.get('Authorization');
    const path = req.path.replace(/\/+$/, '') || '/';
    if (header) {
      const match = /^(Bearer|Member|Guest) ([^\s]+)$/i.exec(header);
      if (!match) throw new HttpError(401, 'A valid bearer token is required.');
      if (match[1].toLowerCase() === 'bearer') {
        req.auth = await verify(match[2]);
      } else if (match[1].toLowerCase() === 'guest') {
        const guest = await findDemoGuest(match[2]);
        if (guest) req.auth = guest;
        else if (!isPublicRoute(req.method, path)) throw new HttpError(401, 'That demo has ended. You can start a new one.');
      } else {
        const member = await findMember(match[2]);
        if (!member) {
          if (isPublicRoute(req.method, path)) return next();
          throw new HttpError(401, 'You have been signed out. Use your club’s code to join again.');
        }
        if (!isPublicRoute(req.method, path) && !memberMayUse(req.method, path, member.personId)) {
          throw new HttpError(403, 'Members can’t do this.');
        }
        req.member = member;
      }
    } else if (!isPublicRoute(req.method, path)) {
      throw new HttpError(401, 'Sign in to perform this action.');
    }
    next();
  };
}

// Guests have no account, so they can't create libraries, join them, or share anything with other people.
function requireAccount(req, _res, next) {
  if (!req.auth || req.auth.guest) throw new HttpError(403, 'Create an account to do this.');
  next();
}

// A member session is tied to a person, whose role staff can change later. Only members may keep using one.
async function requireMember(personId, client = getPool()) {
  const result = await client.query("SELECT 1 FROM people WHERE id=$1 AND role='member'", [personId]);
  if (!result.rowCount) throw new HttpError(403, 'This action requires a member.');
}

// The person an account acts as in the selected library. Callers check the account has access first.
async function provisionPerson({ uid, name, email }) {
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [uid]);
    const existing = await client.query(`SELECT p.id,p.name,p.role,p.revision,true AS "firebaseManaged"
      FROM firebase_identities f JOIN people p ON p.id=f.person_id WHERE f.uid=$1`, [uid]);
    if (existing.rowCount) return existing.rows[0];
    const personId = randomUUID();
    const result = await client.query(`INSERT INTO people(id,name,role) VALUES($1,$2,'admin')
      RETURNING id,name,role,revision,true AS "firebaseManaged"`, [personId, (name?.trim() || email || 'Administrator').slice(0, 200)]);
    await client.query('INSERT INTO firebase_identities(uid,person_id) VALUES($1,$2)', [uid, personId]);
    return result.rows[0];
  });
}

module.exports = { authenticate, isPublicRoute, memberMayUse, provisionPerson, requireAccount, requireMember };
