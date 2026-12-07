/// <reference types="node" />
// Captures the About page screenshots from the real app, running against entirely fictional data.
// Usage (from the repository root): node --import tsx scripts/about-screenshots/capture.ts [--skip-build] [--discover]
//   or: node --import tsx scripts/about-screenshots/capture.ts --serve --scenario=highlight   (serve the highlight video's app)
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { build, buildHighlightShowcase, clubSchedule, featuredKit, serviceId, services, snapshot, viewFor, admin } from './fixtures';

const root = path.resolve(__dirname, '..', '..');
const work = path.join(root, '.expo', 'about-screenshots');
const dist = path.join(work, 'dist');
const output = process.argv.includes('--discover') ? path.join(work, 'discover') : path.join(root, 'assets', 'about');
const port = 8098;
const debugPort = 9333;
// Photographic covers compress worse than flat artwork, so quality is set to keep each image comfortably small.
const webpQuality = Number(process.argv.find((arg) => arg.startsWith('--quality='))?.slice(10)) || 80;
const base = `http://127.0.0.1:${port}`;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const firebase = { apiKey: 'fixture-api-key', appName: 'book-club' };
// `--serve --scenario=highlight` keeps the fixture app running for the highlight video instead of taking screenshots.
const serveOnly = process.argv.includes('--serve');
const showcase = process.argv.includes('--scenario=highlight') ? buildHighlightShowcase() : null;
const built = showcase?.built ?? build();
const featured = featuredKit(built);
const coverDir = path.join(work, 'covers');
const unhandled = new Set<string>();
const missingCovers = new Set<string>();
const mutations: string[] = [];

function buildExport() {
  fs.rmSync(dist, { recursive: true, force: true });
  // Everything the app needs at build time points at this machine, so no real service or credential is involved.
  const env = {
    ...process.env,
    EXPO_PUBLIC_API_URL: base,
    EXPO_PUBLIC_FIREBASE_API_KEY: firebase.apiKey,
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'fixture.invalid',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'fixture-project',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:1:web:fixture',
  };
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['expo', 'export', '-p', 'web', '--output-dir', dist], { cwd: root, env, stdio: 'inherit', shell: process.platform === 'win32' });
}

const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.png': 'image/png',
  '.ttf': 'font/ttf', '.json': 'application/json', '.webp': 'image/webp', '.pdf': 'application/pdf',
};

function json(response: http.ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
}

function handleApi(request: http.IncomingMessage, response: http.ServerResponse, pathname: string) {
  if (request.method !== 'GET') {
    mutations.push(`${request.method} ${pathname}`);
    return json(response, 405, { error: 'Read-only fixture server.' });
  }
  const parts = pathname.split('/').filter(Boolean);
  if (pathname === '/api/library-services') return json(response, 200, services);
  if (pathname === '/api/session') return json(response, 200, admin);
  if (pathname === '/api/users') return json(response, 200, built.shared.people);
  if (parts[1] === 'users' && parts[3] === 'views') return json(response, 200, viewFor(built, decodeURIComponent(parts[2])));
  if (parts[1] === 'users' && parts[3] === 'enrolment') {
    const own = new Set(built.shared.memberships.filter((item) => item.personId === decodeURIComponent(parts[2])).map((item) => item.clubId));
    return json(response, 200, built.shared.clubs.map((club) => ({ id: club.id, name: club.name, revision: 1, enrolled: own.has(club.id) })));
  }
  if (pathname === '/api/club-schedules') return json(response, 200, built.shared.clubs.map((club) => ({ id: club.id, name: club.name, branch: club.branch })));
  if (parts[1] === 'club-schedules' && parts[2]) {
    const schedule = clubSchedule(built, decodeURIComponent(parts[2]));
    return schedule ? json(response, 200, schedule) : json(response, 404, { error: 'Club not found.' });
  }
  if (parts[1] === 'covers') return json(response, 200, { imageUrl: null });
  unhandled.add(`GET ${request.url}`);
  return json(response, 404, { error: 'Not available in the fixture server.' });
}

function serve(): Promise<http.Server> {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', base);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith('/api/')) return handleApi(request, response, pathname);
    // Real catalogue covers come from the local cache written by snapshot.ts, never from the network.
    if (pathname.startsWith('/covers/')) {
      const cover = path.resolve(coverDir, path.basename(pathname));
      if (!fs.existsSync(cover)) { missingCovers.add(path.basename(pathname)); response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Content-Type': 'image/jpeg' });
      fs.createReadStream(cover).pipe(response);
      return;
    }
    let file = path.resolve(dist, `.${pathname}`);
    if (file !== dist && !file.startsWith(dist + path.sep)) { response.writeHead(403).end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(dist, 'index.html');
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function chromePath(): string {
  const found = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Chrome or Edge is required to capture screenshots.');
  return found;
}

type Pending = { resolve: (value: Record<string, unknown>) => void; reject: (reason: Error) => void };

async function connect() {
  let version: { webSocketDebuggerUrl: string } | undefined;
  for (let attempt = 0; attempt < 100 && !version; attempt++) {
    try { version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then((response) => response.json() as Promise<{ webSocketDebuggerUrl: string }>); }
    catch { await sleep(100); }
  }
  if (!version) throw new Error('Chrome did not start.');
  const target = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' }).then((response) => response.json() as Promise<{ webSocketDebuggerUrl: string }>);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => { socket.addEventListener('open', () => resolve(), { once: true }); socket.addEventListener('error', () => reject(new Error('Unable to connect.')), { once: true }); });
  let id = 0;
  const pending = new Map<number, Pending>();
  const blocked = new Set<string>();
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<Record<string, unknown>>((resolve, reject) => {
    const next = ++id;
    pending.set(next, { resolve, reject });
    socket.send(JSON.stringify({ id: next, method, params }));
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as { id?: number; error?: unknown; result?: Record<string, unknown>; method?: string; params?: Record<string, any> };
    if (message.id) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter?.reject(new Error(JSON.stringify(message.error))); else waiter?.resolve(message.result ?? {});
      return;
    }
    if (message.method !== 'Fetch.requestPaused' || !message.params) return;
    const { requestId, request } = message.params as { requestId: string; request: { url: string; method: string } };
    const url = new URL(request.url);
    if (url.origin === base || url.protocol === 'data:') { send('Fetch.continueRequest', { requestId }).catch(() => undefined); return; }
    const headers = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }];
    if (url.hostname === 'identitytoolkit.googleapis.com' && url.pathname.endsWith('accounts:lookup')) {
      if (request.method === 'OPTIONS') { send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: headers }).catch(() => undefined); return; }
      const body = { kind: 'identitytoolkit#GetAccountInfoResponse', users: [{ localId: 'fixture-admin', email: 'admin@harbour.example', emailVerified: true, displayName: admin.name, providerUserInfo: [{ providerId: 'password', rawId: 'admin@harbour.example', email: 'admin@harbour.example', federatedId: 'admin@harbour.example' }], validSince: '1700000000', lastLoginAt: '1700000000000', createdAt: '1700000000000' }] };
      send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(body)).toString('base64') }).catch(() => undefined);
      return;
    }
    blocked.add(`${url.hostname}${url.pathname}`);
    send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => undefined);
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  return { send, blocked, close: () => socket.close() };
}

type Client = Awaited<ReturnType<typeof connect>>;

async function evaluate<T>(client: Client, expression: string): Promise<T> {
  const result = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }) as { result: { value: T }; exceptionDetails?: { exception?: { description?: string } } };
  if (result.exceptionDetails) throw new Error(`${expression}: ${result.exceptionDetails.exception?.description}`);
  return result.result.value;
}

async function waitFor(client: Client, expression: string, label: string) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await evaluate<boolean>(client, expression).catch(() => false)) return;
    await sleep(100);
  }
  const text = await evaluate<string>(client, 'document.body.innerText').catch(() => '');
  throw new Error(`Timed out waiting for ${label}. Page text: ${text.slice(0, 400)}`);
}

async function open(client: Client, url: string) {
  await client.send('Page.navigate', { url });
  await waitFor(client, "document.readyState === 'complete'", 'page load');
}

function fakeJwt() {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: 'fixture-admin', exp: Math.floor(Date.now() / 1000) + 315360000 })}.fixture`;
}

// A fabricated persisted Firebase session lets the app treat the capture browser as a signed-in administrator.
async function signInAsAdmin(client: Client) {
  const user = {
    uid: 'fixture-admin', email: 'admin@harbour.example', emailVerified: true, displayName: admin.name, isAnonymous: false, photoURL: null, phoneNumber: null, tenantId: null,
    providerData: [{ providerId: 'password', uid: 'admin@harbour.example', displayName: admin.name, email: 'admin@harbour.example', phoneNumber: null, photoURL: null }],
    stsTokenManager: { refreshToken: 'fixture-refresh', accessToken: fakeJwt(), expirationTime: Date.now() + 315360000000 },
    createdAt: '1700000000000', lastLoginAt: '1700000000000', apiKey: firebase.apiKey, appName: firebase.appName,
  };
  await evaluate(client, `localStorage.setItem('firebase:authUser:${firebase.apiKey}:${firebase.appName}', ${JSON.stringify(JSON.stringify(user))})`);
}

async function reset(client: Client, signedIn: boolean) {
  await open(client, `${base}/about`);
  await evaluate(client, 'localStorage.clear(); sessionStorage.clear(); true');
  // Firebase moves a persisted session into IndexedDB, so that must be cleared too or it leaks into later shots.
  await evaluate(client, "new Promise((resolve) => { const request = indexedDB.deleteDatabase('firebaseLocalStorageDb'); request.onsuccess = request.onerror = request.onblocked = () => resolve(true); })");
  await evaluate(client, `localStorage.setItem('selected-library-service', '${serviceId}')`);
  if (signedIn) await signInAsAdmin(client);
}

type Shot = {
  name: string; who: 'admin' | 'member' | 'public'; url: string; ready: string; width: number; height: number; scale?: number;
  // Script to run once the page is ready, for example to open a tab or an expanded row.
  prepare?: string;
  // Scrolls the page content so the element starting with this text sits at the top, below the app header.
  scrollTo?: string; extraWait?: number;
};

const clickButton = (text: string) => `[...document.querySelectorAll('[role=button]')].find((button) => button.innerText.trim() === ${JSON.stringify(text)}).click()`;
const clickButtonIncluding = (text: string) => `[...document.querySelectorAll('[role=button]')].find((button) => button.innerText.includes(${JSON.stringify(text)})).click()`;

const member = built.members.find((item) => item.id === 'm1-2')!;
// File names are the About page's media; the app screens are captured exactly as members and staff see them.
const shots: Shot[] = [
  { name: 'schedule-grid', who: 'admin', url: '/schedule', ready: "document.body.innerText.includes('Harbour Readers')", width: 1440, height: 900, scrollTo: 'Cover badges show club priority' },
  { name: 'preference-comparison', who: 'admin', url: '/preferences', ready: "document.body.innerText.includes('Export preferences')", width: 1440, height: 900, scrollTo: 'Select an arrow to sort' },
  {
    name: 'kit-calendar', who: 'admin', url: '/schedule', ready: "document.body.innerText.includes('Harbour Readers')", width: 1440, height: 900, extraWait: 1500, scrollTo: `${featured.title}\n${featured.barcode}`,
    prepare: `(async () => { ${clickButton('Kits')}; await new Promise((resolve) => setTimeout(resolve, 700)); ${clickButtonIncluding(featured.barcode)}; })()`,
  },
  { name: 'member-ranking', who: 'member', url: `/preferences?serviceId=${serviceId}&personId=${member.id}`, ready: "document.body.innerText.includes('Your ranked choices')", width: 390, height: 844, scale: 2, scrollTo: 'Your ranked choices' },
  { name: 'club-calendar', who: 'public', url: `/club-schedule?serviceId=${serviceId}&clubId=c1`, ready: "document.body.innerText.includes('Overview')", width: 1280, height: 800, scrollTo: 'Overview\n12 books' },
];

async function capture(client: Client, shot: Shot) {
  await reset(client, shot.who === 'admin');
  const height = Number(process.argv.find((arg) => arg.startsWith('--height='))?.slice(9)) || shot.height;
  await client.send('Emulation.setDeviceMetricsOverride', { width: shot.width, height, deviceScaleFactor: shot.scale ?? 1, mobile: shot.width < 500 });
  await open(client, `${base}${shot.url}`);
  await waitFor(client, shot.ready, shot.name);
  if (shot.prepare) { await evaluate(client, shot.prepare); await sleep(600); }
  if (shot.scrollTo) {
    const found = await evaluate<boolean>(client, `(() => {
      const text = ${JSON.stringify(shot.scrollTo)};
      const target = [...document.querySelectorAll('*')].find((element) => (element.innerText || '').trim().startsWith(text));
      if (!target) return false;
      target.scrollIntoView({ block: 'start' });
      let scroller = target.parentElement;
      while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      if (scroller) scroller.scrollTop = Math.max(0, scroller.scrollTop - 12);
      return true;
    })()`);
    if (!found) throw new Error(`Unable to find "${shot.scrollTo}" on ${shot.name}.`);
    await sleep(400);
  }
  await waitFor(client, "[...document.images].every((image) => image.complete)", 'images');
  await sleep(shot.extraWait ?? 1200);
  const discover = process.argv.includes('--discover');
  const result = await client.send('Page.captureScreenshot', discover ? { format: 'png' } : { format: 'webp', quality: webpQuality }) as { data: string };
  fs.mkdirSync(output, { recursive: true });
  const file = path.join(output, `${shot.name}.${discover ? 'png' : 'webp'}`);
  fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
  console.log(`${shot.name}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

async function main() {
  const uncached = snapshot.filter((item) => !fs.existsSync(path.join(coverDir, `${item.isbn}.jpg`)));
  if (uncached.length) throw new Error(`${uncached.length} covers are not cached. Run: node --import tsx scripts/about-screenshots/snapshot.ts`);
  if (!process.argv.includes('--skip-build')) buildExport();
  const server = await serve();
  if (serveOnly) {
    // Read-only: the fixture API rejects every write. Stop with Ctrl+C.
    console.log(`Serving the fixture app at ${base}/schedule`);
    if (showcase) console.log(`SHOWCASE ${JSON.stringify(showcase.showcase)}`);
    await new Promise<void>(() => undefined);
  }
  const profile = path.join(work, 'profile');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(chromePath(), ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let client: Client | undefined;
  try {
    client = await connect();
    const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7);
    for (const shot of shots.filter((item) => !only || item.name === only)) await capture(client, shot);
    if (mutations.length) throw new Error(`The app attempted to change data: ${mutations.join(', ')}`);
    if (missingCovers.size) throw new Error(`Covers were requested but not cached: ${[...missingCovers].join(', ')}`);
    // Real covers must come from the local cache, so any request to another host means something is wrong.
    if (client.blocked.size) throw new Error(`The page tried to reach external hosts: ${[...client.blocked].join(', ')}`);
    if (unhandled.size) console.warn(`Unhandled fixture requests: ${[...unhandled].join(', ')}`);
    console.log('Network check passed: no external hosts, no writes, every cover served from the local cache.');
  } finally {
    client?.close();
    chrome.kill();
    server.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
