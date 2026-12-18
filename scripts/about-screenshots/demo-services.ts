/// <reference types="node" />
// The real app's back end on this computer, for recording its demo library: a throwaway Postgres, the API, and a stand-in for
// Firebase that knows one made-up member of staff. Nothing here reads .env, and the API is only ever given the database made below.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { base, coverDir, firebase, root, sleep, temp, type Answer } from './harness';

const pgBin = process.env.PG_BIN ?? (process.platform === 'win32' ? 'C:\\Program Files\\PostgreSQL\\17\\bin' : '');
const pg = (name: string) => pgBin ? path.join(pgBin, name) : name;
const folder = path.join(temp, 'demo-postgres');
const dateFile = path.join(folder, 'made-on.txt');
const dbPort = 54331;
const apiPort = 8101;
const authPort = 8102;
const working = 'demo';
const project = 'demo-book-club';
const databaseUrl = (role: string) => `postgresql://${role}@127.0.0.1:${dbPort}/${working}`;
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

export const staff = { uid: 'demo-video-staff', name: 'Robin Ellis', email: 'robin@harbour.example' };

const connection = ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'postgres'];
export const sql = (database: string, ...statements: string[]) => execFileSync(pg('psql'), [...connection, '-d', database, '-qAt', '-v', 'ON_ERROR_STOP=1', ...statements.flatMap((statement) => ['-c', statement])], { encoding: 'utf8' }).trim();

// The server's settings are given here in full, so nothing from the developer's own environment reaches it.
const serverEnv = (role: string) => {
  const { PATH, Path, SystemRoot, TEMP, TMP, HOME, USERPROFILE } = process.env;
  return { ...Object.fromEntries(Object.entries({ PATH, Path, SystemRoot, TEMP, TMP, HOME, USERPROFILE }).filter(([, value]) => value)), NODE_ENV: 'development' as const, DATABASE_URL: databaseUrl(role), PORT: String(apiPort), ALLOWED_ORIGINS: base,
    FIREBASE_PROJECT_ID: project, GCLOUD_PROJECT: project, FIREBASE_AUTH_EMULATOR_HOST: `127.0.0.1:${authPort}` };
};

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
// An unsigned token, which the API accepts only because it is pointed at the stand-in above.
export const staffToken = () => `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ iss: `https://securetoken.google.com/${project}`, aud: project, sub: staff.uid, user_id: staff.uid,
  auth_time: now() - 60, iat: now() - 60, exp: now() + 12 * 3600, name: staff.name, email: staff.email, email_verified: true, firebase: { identities: {}, sign_in_provider: 'password' } })}.`;
const account = () => ({ kind: 'identitytoolkit#GetAccountInfoResponse', users: [{ localId: staff.uid, email: staff.email, emailVerified: true, displayName: staff.name, validSince: '1700000000', lastLoginAt: '1700000000000', createdAt: '1700000000000',
  providerUserInfo: [{ providerId: 'password', rawId: staff.email, email: staff.email, federatedId: staff.email }] }] });

// What the app keeps for a signed-in account.
export const staffSession = () => ({
  key: `firebase:authUser:${firebase.apiKey}:${firebase.appName}`,
  value: JSON.stringify({ uid: staff.uid, email: staff.email, emailVerified: true, displayName: staff.name, isAnonymous: false, photoURL: null, phoneNumber: null, tenantId: null,
    providerData: [{ providerId: 'password', uid: staff.email, displayName: staff.name, email: staff.email, phoneNumber: null, photoURL: null }],
    stsTokenManager: { refreshToken: 'demo-refresh', accessToken: staffToken(), expirationTime: Date.now() + 12 * 3600 * 1000 },
    createdAt: '1700000000000', lastLoginAt: '1700000000000', apiKey: firebase.apiKey, appName: firebase.appName }),
});

// The demo's covers are on a public site. They come from the local cache instead, and Firebase's answers from above.
export const answer: Answer = async (url) => {
  if (url.hostname === 'identitytoolkit.googleapis.com' && url.pathname.endsWith('accounts:lookup')) return { status: 200, type: 'application/json', body: Buffer.from(JSON.stringify(account())) };
  const book = books.find((item) => item.coverUrl === url.href);
  return book ? { status: 200, type: 'image/jpeg', body: fs.readFileSync(path.join(coverDir, `${book.isbn}.jpg`)) } : null;
};
const books = JSON.parse(fs.readFileSync(path.join(root, 'server', 'data', 'demo-titles.json'), 'utf8')) as { name: string; isbn: string; coverUrl: string }[];
export function requireDemoCovers() {
  const missing = books.filter((book) => !fs.existsSync(path.join(coverDir, `${book.isbn}.jpg`)));
  if (missing.length) throw new Error(`Save these covers in ${coverDir} as <isbn>.jpg first:\n${missing.map((book) => `${book.name}: ${book.isbn}, ${book.coverUrl}`).join('\n')}`);
}

// Passes the app's API calls on to the real server.
export function forward(request: http.IncomingMessage, response: http.ServerResponse) {
  const onward = http.request({ host: '127.0.0.1', port: apiPort, path: request.url, method: request.method, headers: request.headers }, (answered) => {
    response.writeHead(answered.statusCode ?? 502, answered.headers);
    answered.pipe(response);
  });
  onward.on('error', () => { response.writeHead(502).end(); });
  request.pipe(onward);
}

export async function startServices({ fresh }: { fresh: boolean }) {
  let api: ChildProcess | undefined;
  const isRunning = () => { try { execFileSync(pg('pg_ctl'), ['-D', folder, 'status'], { stdio: 'ignore' }); return true; } catch { return false; } };
  const stopDatabase = () => { if (fs.existsSync(folder) && isRunning()) execFileSync(pg('pg_ctl'), ['-D', folder, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' }); };
  const startDatabase = () => execFileSync(pg('pg_ctl'), ['-D', folder, '-l', path.join(folder, 'server.log'), '-o', `-p ${dbPort} -h 127.0.0.1`, '-w', 'start'], { stdio: 'ignore' });

  const auth = http.createServer((request, response) => {
    request.resume();
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(/accounts:lookup/.test(request.url ?? '') ? account() : {}));
  });
  await new Promise<void>((resolve) => auth.listen(authPort, '127.0.0.1', resolve));

  async function stopApi() {
    const running = api;
    api = undefined;
    if (!running || running.exitCode !== null || running.signalCode !== null) return;
    const gone = new Promise((resolve) => running.once('exit', resolve));
    running.kill();
    await gone;
  }
  async function startApi() {
    api = spawn(process.execPath, ['src/server.js'], { cwd: path.join(root, 'server'), env: serverEnv('bookclub_api'), stdio: ['ignore', 'ignore', 'inherit'] });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await fetch(`http://127.0.0.1:${apiPort}/api/session`).then(() => true, () => false)) return;
      await sleep(100);
    }
    throw new Error('The API did not start.');
  }
  // Each take starts from a saved copy of the library, so it can be recorded again on its own.
  const has = (name: string) => sql('postgres', `SELECT 1 FROM pg_database WHERE datname='${name}'`) === '1';
  const copy = (from: string, to: string) => sql('postgres', `DROP DATABASE IF EXISTS ${to} WITH (FORCE)`, `CREATE DATABASE ${to} TEMPLATE ${from} OWNER app`);
  async function restore(name: string) {
    if (!has(name)) throw new Error(`There is no saved library called ${name}. Record the takes before this one first.`);
    await stopApi();
    copy(name, working);
    await startApi();
  }
  async function save(name: string) {
    await stopApi();
    copy(working, name);
  }
  async function stop() {
    await stopApi();
    stopDatabase();
    auth.closeAllConnections();
    auth.close();
  }

  try {
    stopDatabase();
    const old = !fs.existsSync(dateFile) || fs.readFileSync(dateFile, 'utf8') !== today();
    if (old && !fresh && fs.existsSync(dateFile)) throw new Error('The saved demo library was made on another day, so its dates would not match. Record every take again with --fresh.');
    if (old || fresh) {
      fs.rmSync(folder, { recursive: true, force: true });
      execFileSync(pg('initdb'), ['-D', folder, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale'], { stdio: 'ignore' });
      startDatabase();
      sql('postgres', 'CREATE ROLE app LOGIN NOSUPERUSER NOBYPASSRLS', "ALTER ROLE app SET app.library_service_id='hume'", 'CREATE ROLE bookclub_api LOGIN NOSUPERUSER NOBYPASSRLS', `CREATE DATABASE ${working} OWNER app`);
      execFileSync(process.execPath, ['src/migrate.js'], { cwd: path.join(root, 'server'), env: serverEnv('app'), stdio: ['ignore', 'ignore', 'inherit'] });
      sql(working, 'GRANT USAGE ON SCHEMA public TO bookclub_api', 'GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO bookclub_api', 'GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO bookclub_api');
      await startApi();
      // The same request the app makes when someone opens the demo.
      const opened = await fetch(`http://127.0.0.1:${apiPort}/api/demo-library`, { method: 'POST', headers: { authorization: `Bearer ${staffToken()}`, 'content-type': 'application/json' }, body: '{}' });
      if (!opened.ok) throw new Error(`The demo library could not be made: ${opened.status} ${await opened.text()}`);
      await save('start');
      fs.writeFileSync(dateFile, today());
    } else startDatabase();
  } catch (error) {
    await stop();
    throw error;
  }
  const libraryId = () => sql(working, `SELECT library_service_id FROM demo_libraries WHERE uid='${staff.uid}'`);
  // The code the share take showed for a club, for a member to join with.
  const clubCode = (club: string) => sql(working, `SELECT code FROM access_codes JOIN clubs ON clubs.id=access_codes.club_id WHERE access_codes.kind='club' AND clubs.name='${club}'`);
  return { restore, save, stop, libraryId, clubCode };
}
