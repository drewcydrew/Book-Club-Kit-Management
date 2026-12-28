const { createHash, randomBytes, randomInt } = require('node:crypto');
const { getPool } = require('./db');
const { HttpError } = require('./http');

// Who may open which library. Every query on library_access, access_codes and member_sessions is
// here, because those tables are read before a library is known and have no row-level security.

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const codeLength = 10;
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// Codes are typed by hand, so case, spaces, dashes and look-alike letters don't matter.
function normaliseCode(value) {
  if (typeof value !== 'string' || value.length > 100) return null;
  const code = value.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return code.length === codeLength && [...code].every((letter) => alphabet.includes(letter)) ? code : null;
}
function makeCode() {
  const code = Array.from({ length: codeLength }, () => alphabet[randomInt(alphabet.length)]).join('');
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}
const hashCode = (code) => sha256(normaliseCode(code));

async function hasAccess(uid, serviceId, client = getPool()) {
  return (await client.query('SELECT 1 FROM library_access WHERE uid=$1 AND library_service_id=$2', [uid, serviceId])).rowCount > 0;
}
// The same answer as for a library that doesn't exist, so ids can't be probed.
async function requireAccess(uid, serviceId, client = getPool()) {
  if (!uid || !(await hasAccess(uid, serviceId, client))) throw new HttpError(404, 'Library service not found.');
}
// Demos come last, so the app opens someone's real library first.
async function listLibraries(uid) {
  return (await getPool().query(`SELECT s.id,s.name,d.uid IS NOT NULL AS demo FROM library_services s JOIN library_access a ON a.library_service_id=s.id
    LEFT JOIN demo_libraries d ON d.library_service_id=s.id WHERE a.uid=$1 ORDER BY demo,lower(s.name),s.id`, [uid])).rows;
}
async function grantAccess(client, { uid, email = null, serviceId, grantedBy }) {
  return (await client.query(`INSERT INTO library_access(uid,library_service_id,email,granted_by) VALUES($1,$2,$3,$4)
    ON CONFLICT(uid,library_service_id) DO NOTHING`, [uid, serviceId, email, grantedBy])).rowCount > 0;
}
async function listAccess(client, serviceId) {
  return (await client.query(`SELECT uid,email,created_at AS "createdAt" FROM library_access
    WHERE library_service_id=$1 ORDER BY created_at,uid`, [serviceId])).rows;
}
async function revokeAccess(client, serviceId, uid) {
  const people = (await client.query('SELECT uid FROM library_access WHERE library_service_id=$1 ORDER BY uid FOR UPDATE', [serviceId])).rows;
  if (!people.some((row) => row.uid === uid)) throw new HttpError(404, 'Account not found.');
  if (people.length === 1) throw new HttpError(409, 'The last account with access cannot be removed.');
  await client.query("DELETE FROM access_codes WHERE library_service_id=$1 AND kind='staff' AND created_by=$2 AND used_at IS NULL", [serviceId, uid]);
  await client.query('DELETE FROM library_access WHERE library_service_id=$1 AND uid=$2', [serviceId, uid]);
}

// The libraries an account can open, and whether it is the only one that can.
async function accountLibraries(client, uid) {
  return (await client.query(`SELECT s.id,s.name,d.uid IS NOT NULL AS demo,
    NOT EXISTS (SELECT 1 FROM library_access other WHERE other.library_service_id=s.id AND other.uid<>$1) AS sole
    FROM library_services s JOIN library_access a ON a.library_service_id=s.id
    LEFT JOIN demo_libraries d ON d.library_service_id=s.id WHERE a.uid=$1 ORDER BY demo,lower(s.name),s.id`, [uid])).rows;
}
// Every library that could mention an account. Those it was removed from still can, but their rows are
// hidden until each library is selected, so only other people's demos are ruled out.
async function librariesToClear(client, uid) {
  return (await client.query(`SELECT s.id FROM library_services s LEFT JOIN demo_libraries d ON d.library_service_id=s.id
    WHERE d.uid IS NULL OR d.uid=$1 ORDER BY s.id`, [uid])).rows.map((row) => row.id);
}
// Unlike revokeAccess, for an account that is being deleted. The caller handles the last account.
async function removeAccess(client, serviceId, uid) {
  await client.query('DELETE FROM library_access WHERE library_service_id=$1 AND uid=$2', [serviceId, uid]);
}
// What is left of a deleted account outside any one library.
async function forgetAccount(client, uid) {
  await client.query("DELETE FROM access_codes WHERE kind='staff' AND created_by=$1 AND used_at IS NULL", [uid]);
  await client.query('UPDATE access_codes SET created_by=NULL WHERE created_by=$1', [uid]);
  await client.query('UPDATE access_codes SET used_by=NULL WHERE used_by=$1', [uid]);
  await client.query('UPDATE library_services SET created_by=NULL WHERE created_by=$1', [uid]);
  await client.query('DELETE FROM demo_libraries WHERE uid=$1', [uid]);
}

// The code's row, or null when it is malformed, unknown, used or expired. lock holds it for redeeming.
async function findCode(code, client = getPool(), { lock = false } = {}) {
  const normalised = normaliseCode(code);
  if (!normalised) return null;
  const result = await client.query(`SELECT code_hash AS "codeHash",kind,library_service_id AS "serviceId",club_id AS "clubId"
    FROM access_codes WHERE code_hash=$1 AND used_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())${lock ? ' FOR UPDATE' : ''}`, [sha256(normalised)]);
  return result.rows[0] ?? null;
}
async function createStaffCode(client, { serviceId, createdBy }) {
  if ((await client.query('SELECT 1 FROM demo_libraries WHERE library_service_id=$1', [serviceId])).rowCount) {
    throw new HttpError(409, 'A demo library is only for you. Create your own library to invite colleagues.');
  }
  const code = makeCode();
  const row = (await client.query(`INSERT INTO access_codes(code_hash,kind,library_service_id,created_by,expires_at)
    VALUES($1,'staff',$2,$3,clock_timestamp()+interval '7 days') RETURNING expires_at AS "expiresAt"`, [hashCode(code), serviceId, createdBy])).rows[0];
  return { code, expiresAt: row.expiresAt };
}
async function useStaffCode(client, codeHash, uid) {
  await client.query('UPDATE access_codes SET used_at=clock_timestamp(),used_by=$2 WHERE code_hash=$1', [codeHash, uid]);
}
// The club's code, made the first time it is asked for. Resetting it signs out everyone who joined with the old one.
async function clubCode(client, { serviceId, clubId, createdBy, reset = false }) {
  if (reset) await client.query("DELETE FROM access_codes WHERE club_id=$1 AND kind='club'", [clubId]);
  const code = makeCode();
  await client.query(`INSERT INTO access_codes(code_hash,code,kind,library_service_id,club_id,created_by) VALUES($1,$2,'club',$3,$4,$5)
    ON CONFLICT (club_id) WHERE kind='club' DO NOTHING`, [hashCode(code), code, serviceId, clubId, createdBy]);
  return (await client.query("SELECT code FROM access_codes WHERE club_id=$1 AND kind='club'", [clubId])).rows[0].code;
}
async function clubCodes(client, serviceId) {
  return (await client.query("SELECT club_id AS \"clubId\",code FROM access_codes WHERE library_service_id=$1 AND kind='club'", [serviceId])).rows;
}

async function createMemberSession(client, { serviceId, personId, codeHash }) {
  const token = randomBytes(32).toString('base64url');
  await client.query('INSERT INTO member_sessions(token_hash,library_service_id,person_id,code_hash) VALUES($1,$2,$3,$4)',
    [sha256(token), serviceId, personId, codeHash]);
  return token;
}
async function findMemberSession(token) {
  return (await getPool().query('SELECT library_service_id AS "serviceId",person_id AS "personId",token_hash AS "tokenHash" FROM member_sessions WHERE token_hash=$1',
    [sha256(token)])).rows[0] ?? null;
}
// Someone exploring a demo without an account. Their device holds the token, and the demo's own row
// stands in for an account, under a uid that no Firebase account can have.
const guestDays = 7;
const guestUid = (token) => `guest:${sha256(token)}`;
function createGuest() {
  const token = randomBytes(32).toString('base64url');
  return { token, uid: guestUid(token) };
}
async function findGuest(token) {
  const uid = guestUid(token);
  const found = await getPool().query('SELECT 1 FROM demo_libraries WHERE uid=$1 AND created_at>clock_timestamp()-make_interval(days=>$2)', [uid, guestDays]);
  return found.rowCount ? { uid, name: 'Guest', guest: true } : null;
}
async function countGuests() {
  return (await getPool().query("SELECT count(*)::int AS count FROM demo_libraries WHERE uid LIKE 'guest:%'")).rows[0].count;
}
async function expiredGuests(limit) {
  return (await getPool().query(`SELECT uid FROM demo_libraries WHERE uid LIKE 'guest:%' AND created_at<=clock_timestamp()-make_interval(days=>$1)
    ORDER BY created_at LIMIT $2`, [guestDays, limit])).rows.map((row) => row.uid);
}
async function endMemberSession(tokenHash) {
  await getPool().query('DELETE FROM member_sessions WHERE token_hash=$1', [tokenHash]);
}

module.exports = {
  normaliseCode, requireAccess, listLibraries, grantAccess, listAccess, revokeAccess,
  accountLibraries, librariesToClear, removeAccess, forgetAccount, findCode, createStaffCode, useStaffCode,
  clubCode, clubCodes, createMemberSession, findMemberSession, endMemberSession,
  createGuest, findGuest, countGuests, expiredGuests,
};
