/// <reference types="node" />
// Captures the About page screenshots from the real app, running against entirely fictional data.
// Usage (from the repository root): node --import tsx scripts/about-screenshots/capture.ts [--skip-build] [--discover]
//   or: node --import tsx scripts/about-screenshots/capture.ts --serve --scenario=highlight   (serve the highlight video's app)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=share   (record the club-schedule share video, needs FFMPEG)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=preferences   (record the preference video, needs FFMPEG)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=promo   (record the promotional video, needs FFMPEG)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=promo-marketing [--replace]   (record the marketing promo into PromotionalVideo/, needs FFMPEG)
import { execFileSync, spawn } from 'node:child_process';
import { crossfadeGraph, promoFps, zoomGraph } from './marketing-post';
import { clearRecording, pdfDir, planScenes, promoDir, sourceDir, timelineFile, timelineFor, writeTimeline, type Card, type Device } from './scene-timeline';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Ballot } from '../../src/domain/model';
import { build, buildClubShareShowcase, buildHighlightShowcase, buildPreferenceDemoShowcase, clubSchedule, discussionNotesFor, featuredKit, serviceId, services, snapshot, viewFor, admin } from './fixtures';

const root = path.resolve(__dirname, '..', '..');
const work = path.join(root, '.expo', 'about-screenshots');
// Builds, browser profiles and recording frames are created and deleted in bulk, so they stay outside the project:
// a running Expo server watches the project folder and falls far behind on the deletions.
const temp = path.join(os.tmpdir(), 'book-club-about-screenshots');
const dist = path.join(temp, 'dist');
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
const record = process.argv.find((arg) => arg.startsWith('--record='))?.slice(9);
const showcase = process.argv.includes('--scenario=highlight') ? buildHighlightShowcase() : null;
const shareShowcase = process.argv.includes('--scenario=share') || record === 'share' ? buildClubShareShowcase() : null;
const preferenceShowcase = record === 'preferences' ? buildPreferenceDemoShowcase() : null;
// The promo runs through every area in one session, so it uses the highlight showcase's data (published, with a flagged loan).
const marketingPromo = record === 'promo-marketing';
const promoShowcase = record === 'promo' || marketingPromo ? buildHighlightShowcase() : null;
const built = showcase?.built ?? shareShowcase?.built ?? preferenceShowcase?.built ?? promoShowcase?.built ?? build(true);
const featured = featuredKit(built);
const coverDir = path.join(work, 'covers');
const coverHost = 'covers.harbour.example';
const recordDir = path.join(temp, 'share-recording');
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

// The preference video needs a member's edits to show in the app, so they are kept in memory for that recording only.
// Nothing is sent anywhere, and every other write is still rejected.
function saveDemoBallot(request: http.IncomingMessage, response: http.ServerResponse, [cycleId, clubId, personId]: string[]) {
  let body = '';
  request.on('data', (chunk: Buffer) => { body += chunk; });
  request.on('end', () => {
    const update = JSON.parse(body) as Pick<Ballot, 'marks' | 'ranking'>;
    const ballot = built.shared.ballots.find((item) => item.cycleId === cycleId && item.clubId === clubId && item.personId === personId);
    if (!ballot) return json(response, 404, { error: 'Ballot not found.' });
    Object.assign(ballot, { marks: update.marks, ranking: update.ranking, revision: ballot.revision + 1 });
    return json(response, 200, ballot);
  });
}

function handleApi(request: http.IncomingMessage, response: http.ServerResponse, pathname: string) {
  if (request.method === 'PUT' && (record === 'preferences' || record === 'promo' || marketingPromo)) {
    const ballotPath = /^\/api\/cycles\/([^/]+)\/clubs\/([^/]+)\/ballots\/([^/]+)$/.exec(pathname);
    if (ballotPath) return saveDemoBallot(request, response, ballotPath.slice(1));
  }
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
  // Nobody has a working draft, so staff see the published schedule.
  if (parts[1] === 'cycles' && parts[3] === 'draft' && parts.length === 4) return json(response, 200, null);
  if (parts[1] === 'titles' && parts[3] === 'discussion-notes') {
    const notes = discussionNotesFor(decodeURIComponent(parts[2]));
    return notes === null ? json(response, 404, { error: 'Title not found.' }) : json(response, 200, { notes, revision: 1 });
  }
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
type ScreencastFrame = { data: string; metadata: { timestamp?: number }; sessionId: number };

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
  let onFrame: ((frame: ScreencastFrame) => void) | undefined;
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
    if (message.method === 'Page.screencastFrame' && message.params) { onFrame?.(message.params as ScreencastFrame); return; }
    // The preferences page guards unsaved edits with a beforeunload prompt, which would otherwise stall the next navigation.
    if (message.method === 'Page.javascriptDialogOpening') { send('Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined); return; }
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
    // The promo recording maps covers to this placeholder host, which is answered from the same local cache, so the app's https-only cover check passes offline.
    if (url.hostname === coverHost) {
      const cover = path.join(coverDir, path.basename(url.pathname));
      if (!fs.existsSync(cover)) { missingCovers.add(path.basename(url.pathname)); send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => undefined); return; }
      send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [...headers, { name: 'Content-Type', value: 'image/jpeg' }], body: fs.readFileSync(cover).toString('base64') }).catch(() => undefined);
      return;
    }
    blocked.add(`${url.hostname}${url.pathname}`);
    send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => undefined);
  });
  await send('Page.enable');
  // The app follows the system theme, so this keeps images the same on a computer set to dark.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  return { send, blocked, close: () => socket.close(), onScreencastFrame: (handler: (frame: ScreencastFrame) => void) => { onFrame = handler; } };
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
  { name: 'schedule-grid', who: 'admin', url: '/schedule', ready: "document.body.innerText.includes('Harbour Readers')", width: 1440, height: 900 },
  { name: 'preference-comparison', who: 'admin', url: '/preferences', ready: "document.body.innerText.includes('Harbour Readers')", width: 1440, height: 900 },
  {
    name: 'kit-calendar', who: 'admin', url: '/schedule', ready: "document.body.innerText.includes('Harbour Readers')", width: 1440, height: 900, extraWait: 1500, scrollTo: `${featured.title}\n${featured.barcode}`,
    prepare: `(async () => { ${clickButton('Kits')}; await new Promise((resolve) => setTimeout(resolve, 700)); ${clickButtonIncluding(featured.barcode)}; })()`,
  },
  { name: 'member-ranking', who: 'member', url: `/preferences?serviceId=${serviceId}&personId=${member.id}`, ready: "document.body.innerText.includes('Ranking (')", width: 390, height: 844, scale: 2, prepare: clickButtonIncluding('Ranking (') },
  { name: 'club-calendar', who: 'member', url: `/schedule?serviceId=${serviceId}&personId=${member.id}&clubId=c1`, ready: "document.body.innerText.includes('Overview')", width: 1280, height: 800, prepare: clickButtonIncluding('Overview') },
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

// The promo's captions are larger so they read at a glance on a phone.
const captionPx = record === 'promo' || marketingPromo ? 34 : 18;
// Cursor, captions and chapter cards for the recording. Mouse events from CDP reach the overlay through document listeners.
const demoOverlay = `(() => {
  if (window.__demo) return true;
  const style = document.createElement('style');
  style.textContent = '#demo-cursor{position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none}'
    + '#demo-caption{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483646;pointer-events:none;background:rgba(17,24,39,.88);color:#fff;font:600 ${captionPx}px/1.3 system-ui,sans-serif;padding:12px 22px;border-radius:999px;opacity:0;transition:opacity .3s;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.25)}'
    + '.demo-ripple{position:fixed;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;border:3px solid #2563eb;pointer-events:none;z-index:2147483646;animation:demo-ripple .6s ease-out forwards}'
    + '@keyframes demo-ripple{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}'
    + '#demo-card{position:fixed;inset:0;z-index:2147483645;pointer-events:none;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 90px;    text-align:center;background:#111827;color:#fff;font-family:system-ui,sans-serif;opacity:0;transition:opacity .7s ease}'
        + '#demo-card.on{opacity:1}#demo-card h1{margin:0 0 20px;font-size:72px;font-weight:700}#demo-card p{margin:0;font-size:34px;line-height:1.3;opacity:.9;max-width:1000px}'
    + '#demo-pdf{position:fixed;inset:0;z-index:2147483644;pointer-events:none;display:flex;justify-content:center;align-items:center;    background:rgba(17,24,39,.94);opacity:0;transition:opacity .7s ease}'
        + '#demo-pdf.on{opacity:1}#demo-pdf img{height:86%;border-radius:8px;box-shadow:0 12px 40px rgba(0,0,0,.45)}'
    // The spotlight follows its element; the dim class darkens the rest of the page, and the ring pulses either way.
    + '#demo-spot{position:fixed;left:0;top:0;width:0;height:0;z-index:2147483642;pointer-events:none;border-radius:12px;opacity:0;transition:opacity .35s ease,box-shadow .35s ease}'
    + '#demo-spot.on{opacity:1}#demo-spot.dim{box-shadow:0 0 0 200vmax rgba(10,20,30,.42)}'
    + '#demo-spot::after{content:"";position:absolute;inset:-6px;border:3px solid #14b8a6;border-radius:16px;animation:demo-pulse 1.2s ease-in-out infinite}'
    + '@keyframes demo-pulse{0%,100%{box-shadow:0 0 0 0 rgba(20,184,166,.65)}50%{box-shadow:0 0 0 14px rgba(20,184,166,0)}}'
    // On a phone-sized screen the cursor is a fingertip rather than an arrow.
    + '#demo-cursor.touch{width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.5);border:2px solid rgba(17,24,39,.5);box-shadow:0 2px 10px rgba(0,0,0,.25)}#demo-cursor.touch svg{display:none}';
  document.head.appendChild(style);
  const cursor = document.createElement('div');
  cursor.id = 'demo-cursor';
  cursor.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M5 3l14 8-6 2-3 6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const caption = document.createElement('div');
  caption.id = 'demo-caption';
  const card = document.createElement('div');
  card.id = 'demo-card';
  card.innerHTML = '<h1></h1><p></p>';
  const pdf = document.createElement('div');
  pdf.id = 'demo-pdf';
  pdf.innerHTML = '<img alt="">';
  const spot = document.createElement('div');
  spot.id = 'demo-spot';
  cursor.classList.toggle('touch', innerWidth < 500);
  document.body.append(spot, card, pdf, cursor, caption);
  let spotFind = null;
  document.addEventListener('mousemove', (event) => { cursor.style.transform = 'translate(' + event.clientX + 'px,' + event.clientY + 'px)'; }, true);
  document.addEventListener('mousedown', (event) => {
    const ripple = document.createElement('div');
    ripple.className = 'demo-ripple';
    ripple.style.left = event.clientX + 'px';
    ripple.style.top = event.clientY + 'px';
    document.body.append(ripple);
    setTimeout(() => ripple.remove(), 700);
  }, true);
  window.__demo = {
    caption(text) { caption.textContent = text; caption.style.opacity = text ? '1' : '0'; },
    // A null title hides the card; it fades and slides out to the right.
    card(title, text) {
      if (!title) { card.classList.remove('on'); return; }
      card.querySelector('h1').textContent = title;
      card.querySelector('p').textContent = text;
      card.classList.add('on');
    },
    // A null finder hides the spotlight; otherwise it tracks the element the finder returns on every frame.
    spot(find, dim) {
      spotFind = find;
      if (!find) { spot.classList.remove('on'); return; }
      spot.classList.toggle('dim', !!dim);
      // The element is found once, as searching a large page every frame slows it down; only its box is read each frame.
      let element = null;
      const tick = () => {
        if (spotFind !== find) return;
        if (!element || !element.isConnected) element = find();
        if (element) {
          const box = element.getBoundingClientRect();
          Object.assign(spot.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
          spot.classList.add('on');
        }
        requestAnimationFrame(tick);
      };
      tick();
    },
    // A null source hides the PDF page; it fades and slides out.
    pdf(src) {
      if (!src) { pdf.classList.remove('on'); return; }
      pdf.querySelector('img').src = src;
      pdf.classList.add('on');
    },
  };
  return true;
})()`;

// Runs before each page's own scripts, so the veil covers the first paint of every navigation. The veil sits below the cards and the PDF overlay.
const demoVeilScript = `(() => {
  const install = () => {
    const style = document.createElement('style');
    style.textContent = 'html::after{content:"";position:fixed;inset:0;z-index:2147483643;pointer-events:none;background:#111827;opacity:0;transition:opacity .7s ease}html.demo-veil::after{opacity:1}';
    document.documentElement.append(style);
    document.documentElement.classList.add('demo-veil');
  };
  if (document.documentElement) install();
  else new MutationObserver((records, observer) => { if (document.documentElement) { observer.disconnect(); install(); } }).observe(document, { childList: true });
})()`;

const setVeil = (on: boolean) => `document.documentElement.classList.toggle('demo-veil', ${on})`;

type Box = { top: number; left: number; width: number; height: number };
const buttonNamed = (text: string) => `[...document.querySelectorAll('[role=button]')].find((button) => button.innerText.trim() === ${JSON.stringify(text)})`;
// Web labels carry a trailing state hint such as ", activate for ascending", which is not part of the name.
const buttonLabelled = (label: string) => `[...document.querySelectorAll('[role=button]')].find((button) => (button.getAttribute('aria-label') || button.innerText.trim()).replace(/, activate for \\w+$/, '') === ${JSON.stringify(label)})`;

// Cursor, click, scroll and caption helpers shared by the recordings. The real app runs under real mouse input;
// only the cursor and captions are drawn on top.
// With onCaption, captions are not drawn: each one is reported with its wall-clock time, to become a callout in the edit.
function createRecorder(client: Client, onClick?: (x: number, y: number) => void, onCaption?: (at: number, text: string) => void) {
  let cursor = { x: 640, y: 400 };
  const dispatch = (params: Record<string, unknown>) => client.send('Input.dispatchMouseEvent', params);
  async function moveTo(x: number, y: number, ms = 700) {
    const start = cursor;
    const steps = Math.max(1, Math.round(ms / 16));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      await dispatch({ type: 'mouseMoved', x: start.x + (x - start.x) * eased, y: start.y + (y - start.y) * eased });
      await sleep(16);
    }
    cursor = { x, y };
  }
  async function click() {
    onClick?.(cursor.x, cursor.y);
    await dispatch({ type: 'mousePressed', x: cursor.x, y: cursor.y, button: 'left', clickCount: 1 });
    await sleep(90);
    await dispatch({ type: 'mouseReleased', x: cursor.x, y: cursor.y, button: 'left', clickCount: 1 });
  }
  async function wheel(deltaY: number, deltaX = 0) {
    await dispatch({ type: 'mouseWheel', x: cursor.x, y: cursor.y, deltaX, deltaY });
    await sleep(30);
  }
  // Measures a horizontally scrolling table (and optionally a button in it), with the cursor point over its visible part.
  type PanState = { x: number; y: number; scrollLeft: number; max: number; centreX: number; buttonX: number | null };
  const panState = (scroller: string, button: string | null) => evaluate<PanState>(client, `(() => { const el = ${scroller}; if (!el) return null; const r = el.getBoundingClientRect(); const b = ${button ?? 'null'}; const br = b ? b.getBoundingClientRect() : null; const top = Math.max(r.top, 0); const bottom = Math.min(r.bottom, innerHeight); return { x: r.left + r.width / 2, y: (top + bottom) / 2, scrollLeft: el.scrollLeft, max: el.scrollWidth - el.clientWidth, centreX: r.left + r.width / 2, buttonX: br ? br.left + br.width / 2 : null }; })()`);
  // Pans a horizontally scrolling table with the wheel to its start or end.
  async function panAcross(scroller: string, to: 'start' | 'end') {
    let state = await panState(scroller, null);
    if (!state) throw new Error(`Unable to find ${scroller} on the page.`);
    await moveTo(state.x, state.y);
    for (let attempt = 0; attempt < 300; attempt++) {
      state = (await panState(scroller, null))!;
      const remaining = (to === 'end' ? state.max : 0) - state.scrollLeft;
      if (Math.abs(remaining) < 2) return;
      await wheel(0, Math.sign(remaining) * Math.min(Math.abs(remaining), 30));
    }
    throw new Error(`Unable to pan ${scroller} to the ${to}.`);
  }
  // Pans a horizontally scrolling table until the given button sits in the middle of it.
  async function panToward(scroller: string, button: string) {
    const first = await panState(scroller, button);
    if (!first) throw new Error(`Unable to find ${scroller} on the page.`);
    await moveTo(first.x, first.y);
    for (let attempt = 0; attempt < 300; attempt++) {
      const state = (await panState(scroller, button))!;
      if (state.buttonX === null) throw new Error(`Unable to find ${button} on the page.`);
      const delta = state.buttonX - state.centreX;
      if (Math.abs(delta) < 12) return;
      // Near either end the button can't reach the middle, so stop at the limit.
      if ((delta < 0 && state.scrollLeft <= 0) || (delta > 0 && state.scrollLeft >= state.max - 1)) return;
      await wheel(0, Math.sign(delta) * Math.min(Math.abs(delta), 30));
    }
    throw new Error(`Unable to centre ${button} in ${scroller}.`);
  }
  const boxOf = (finder: string) => evaluate<Box | null>(client, `(() => { const element = ${finder}; if (!element) return null; const { top, left, width, height } = element.getBoundingClientRect(); return { top, left, width, height }; })()`);
  // Scrolls with the wheel until the element's top sits between minTop and maxTop, then returns its box.
  async function scrollUntil(finder: string, minTop: number, maxTop: number): Promise<Box> {
    let last: Box | null = null;
    for (let attempt = 0; attempt < 300; attempt++) {
      const box = await boxOf(finder);
      if (!box) throw new Error(`Unable to find ${finder} on the page.`);
      last = box;
      if (box.top >= minTop && box.top <= maxTop) return box;
      const target = (minTop + maxTop) / 2;
      await wheel(Math.sign(box.top - target) * Math.min(Math.abs(box.top - target), 30));
    }
    throw new Error(`Unable to scroll ${finder} into ${minTop}-${maxTop}px; last top ${last?.top}.`);
  }
  const centreOf = (box: Box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  const caption = async (text: string) => {
    if (onCaption) onCaption(Date.now() / 1000, text);
    else await evaluate(client, `window.__demo.caption(${JSON.stringify(text)})`);
  };
  async function clickButton(finder: string, minTop: number, maxTop: number) {
    const centre = centreOf(await scrollUntil(finder, minTop, maxTop));
    await moveTo(centre.x, centre.y);
    await sleep(400);
    await click();
  }
  return { moveTo, click, wheel, panAcross, panToward, boxOf, scrollUntil, centreOf, caption, clickButton };
}

function requireFfmpeg() {
  const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
  try { execFileSync(ffmpeg, ['-version'], { stdio: 'ignore' }); }
  catch { throw new Error('ffmpeg is required to encode the video. Install it, or set FFMPEG to its path.'); }
  return ffmpeg;
}

// Frames arrive only when the page changes, so each one is kept with its timestamp for encodeVideo to hold it for the right time.
function captureFrames(client: Client, frameDir: string) {
  fs.rmSync(frameDir, { recursive: true, force: true });
  fs.mkdirSync(frameDir, { recursive: true });
  const timestamps: number[] = [];
  client.onScreencastFrame((frame) => {
    fs.writeFileSync(path.join(frameDir, `${String(timestamps.length).padStart(6, '0')}.jpg`), Buffer.from(frame.data, 'base64'));
    timestamps.push(frame.metadata.timestamp ?? 0);
    void client.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  });
  return timestamps;
}

// Waits for the compact PDF to download, then checks it is a real PDF with the expected name.
// Names in `seen` are earlier downloads, so several exports can share one download folder.
async function waitForCompactPdf(downloadDir: string, seen = new Set<string>()) {
  // Chrome writes a .crdownload file and renames it on completion, so a .pdf name means the download is complete.
  let file: string | undefined;
  for (let attempt = 0; attempt < 600 && !file; attempt++) {
    file = fs.readdirSync(downloadDir).find((name) => name.endsWith('.pdf') && !seen.has(name));
    if (!file) await sleep(100);
  }
  if (!file) throw new Error('The compact PDF did not download.');
  seen.add(file);
  const bytes = fs.readFileSync(path.join(downloadDir, file));
  if (bytes.length < 1000 || bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error(`${file} is not a valid PDF.`);
  if (!/-compact-overview-.+\.pdf$/.test(file)) throw new Error(`Unexpected download name ${file}.`);
  console.log(`Compact PDF downloaded: ${file} (${(bytes.length / 1024).toFixed(0)} KB)`);
  return path.join(downloadDir, file);
}

// Renders the first page of the compact PDF so the video can show what the club receives.
async function rasterisePdfPage(pdfPath: string): Promise<string> {
  return `data:image/png;base64,${(await rasterisePdfPng(pdfPath, 1.4)).toString('base64')}`;
}

async function rasterisePdfPng(pdfPath: string, scale: number): Promise<Buffer> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = await import('@napi-rs/canvas');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), useSystemFonts: true, isEvalSupported: false }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvasContext: canvas.getContext('2d') as never, viewport }).promise;
  return canvas.toBuffer('image/png');
}

// Records the club-schedule share video: the club card, the staff share link, the overview calendars, then the compact PDF export.
async function recordShare(client: Client, clubId: string) {
  const ffmpeg = requireFfmpeg();
  fs.rmSync(recordDir, { recursive: true, force: true });
  const frameDir = path.join(recordDir, 'frames');
  const downloadDir = path.join(recordDir, 'downloads');
  fs.mkdirSync(downloadDir, { recursive: true });
  const timestamps = captureFrames(client, frameDir);
  const { moveTo, click, wheel, scrollUntil, centreOf, caption } = createRecorder(client);

  await client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  await reset(client, true);
  await open(client, `${base}/club-schedule?serviceId=${serviceId}&clubId=${clubId}`);
  await waitFor(client, "document.body.innerText.includes('Share with club members') && document.body.innerText.includes('Export compact PDF')", 'club schedule');
  await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
  await sleep(1000);

  await client.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
  try {
    await evaluate(client, demoOverlay);
    await caption('One club, one shareable schedule');
    await sleep(2600);

    const copy = await scrollUntil(buttonNamed('Copy link'), 60, 500);
    await caption('Staff share a link with the club’s members');
    await moveTo(centreOf(copy).x, centreOf(copy).y);
    await sleep(500);
    await click();
    await sleep(1500);

    await caption('The overview shows every meeting date, with its book beside it');
    const tab = await scrollUntil(buttonNamed('Overview'), 60, 160);
    await moveTo(640, tab.top + 300, 900);
    await sleep(3000);

    await caption('Export a compact PDF to send to the club');
    const exportButton = await scrollUntil(buttonNamed('Export compact PDF'), 120, 700);
    await moveTo(centreOf(exportButton).x, centreOf(exportButton).y);
    await sleep(500);
    await click();
    await waitForCompactPdf(downloadDir);
    await caption('Ready to send to the club');
    await sleep(2400);

    // Scroll back to the top so the loop restarts from the same place it began.
    await moveTo(640, 400, 600);
    for (let step = 0; step < 40; step++) await wheel(-400);
    await caption('');
    await sleep(1500);
  } finally {
    await client.send('Page.stopScreencast').catch(() => undefined);
    await sleep(300);
  }
  await encodeVideo(ffmpeg, 'club-share', frameDir, timestamps);
}

// Records the preference video: a member adds a title to their choices and moves it, then staff sort the grid by one club's ranking.
// It is one clip: the member's page first, then the admin grid, switched in place so the same recording keeps running.
async function recordPreferences(client: Client, showcase: ReturnType<typeof buildPreferenceDemoShowcase>) {
  const ffmpeg = requireFfmpeg();
  fs.rmSync(recordDir, { recursive: true, force: true });
  const frameDir = path.join(recordDir, 'frames');
  const timestamps = captureFrames(client, frameDir);
  const { caption, clickButton } = createRecorder(client);
  const { built, memberId, clubId } = showcase;
  const ballot = built.shared.ballots.find((item) => item.personId === memberId && item.clubId === clubId)!;
  const added = built.shared.titles.find((title) => !ballot.ranking.includes(title.id))!.name;
  const clubName = built.shared.clubs.find((club) => club.id === clubId)!.name;

  await client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await reset(client, false);
  await open(client, `${base}/preferences?serviceId=${serviceId}&personId=${memberId}`);
  await waitFor(client, "document.body.innerText.includes('Your ranked choices')", 'member preferences');
  await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
  await sleep(1000);

  await client.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
  try {
    await evaluate(client, demoOverlay);
    await caption('Members choose the titles they want to read');
    await sleep(2000);
    await caption('Add a title from the palette to the ranking');
    await clickButton(buttonLabelled(`Add ${added}`), 120, 600);
    await sleep(1200);
    await caption('Reorder the ranking by moving a title earlier or later');
    await clickButton(buttonLabelled(`Move ${added} earlier`), 120, 600);
    await sleep(1000);
    await caption('Every change is saved automatically');
    await sleep(2000);

    await caption('Staff see every club’s choices in one grid');
    await sleep(1500);
    // Signing in and navigating reloads the page, which clears the overlay, so it is injected again afterwards.
    await signInAsAdmin(client);
    await open(client, `${base}/preferences`);
    await waitFor(client, "document.body.innerText.includes('Export preferences')", 'admin preferences');
    await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
    await sleep(800);
    await evaluate(client, demoOverlay);
    await sleep(1200);
    await caption('Sort the titles by how one club ranked them');
    await sleep(1200);
    await clickButton(buttonLabelled(`Sort titles by ${clubName} ranking`), 120, 600);
    await sleep(1800);
    await caption('Reset the sorting to return to the default order');
    await clickButton(buttonLabelled('Reset sorting'), 120, 600);
    await sleep(1500);
    await caption('');
    await sleep(600);
  } finally {
    await client.send('Page.stopScreencast').catch(() => undefined);
    await sleep(300);
  }
  await encodeVideo(ffmpeg, 'preference-demo', frameDir, timestamps);
}


// Viewports for the promos. The marketing promo records its desktop scenes at 1600x1000 CSS pixels and 1.2x density, so
// more of each page is in view and the frames are still 1920x1200; its Gather scene is recorded on a phone, whose
// frames the screencast fits to the same 1200-pixel height. The other promo keeps its 1280x800 layout.
type View = { width: number; height: number; scale: number; device: Device };
const promoDesktop: View = marketingPromo ? { width: 1600, height: 1000, scale: 1.2, device: 'desktop' } : { width: 1280, height: 800, scale: 1, device: 'desktop' };
const promoPhone: View = { width: 390, height: 844, scale: 3, device: 'phone' };
const marketingFrame = { width: 1920, height: 1200 };
// The marketing cut's pacing, all in one place. It plays everything `baseSpeed` times faster than it was recorded, and
// travel between moments faster again (`quick`, `scroll`). Beats and cards are seconds on screen, so each moment lasts
// as long as it needs to be read; raise them, or lower `baseSpeed`, for a calmer video.
const promoPace = {
  baseSpeed: 2.6,
  // Cursor travel and clicks between beats, and the phone's long scrolls.
  quick: 2,
  scroll: 3.4,
  // A new callout shows on its own this long before the action it describes.
  lead: 0.7,
  // After a focus ends, the zoom eases back out before the page changes.
  release: 0.8,
  card: 2.4,
  intro: 3,
  outro: 3.2,
  beats: {
    added: 1, details: 2.6, reorder: 1.6, overview: 2, sorted: 2.4, clash: 1.8, clashPanel: 2,
    highlight: 2.2, otherTitle: 1.2, kits: 2.8, copied: 1.6, exported: 2,
  },
};

// Records the general promo in one session: title card, then gather, compare, schedule and share with a chapter card before each.
// Product stops play at 1.2x through per-stop speed marks, so the video runs quicker without changing the recorded flow.
async function recordPromo(client: Client) {
  const ffmpeg = requireFfmpeg();
  fs.rmSync(recordDir, { recursive: true, force: true });
  const frameDir = path.join(recordDir, 'frames');
  const downloadDir = path.join(recordDir, 'downloads');
  fs.mkdirSync(downloadDir, { recursive: true });
  const timestamps = captureFrames(client, frameDir);
  const speeds: SpeedMark[] = [];
  let speed = 1;
  const setSpeed = (value: number) => { speed = value; speeds.push({ at: Date.now() / 1000, speed: value }); };
  const cutFrames: number[] = [];
  const cutCards: Card[] = [];
  const hidden: { from: number; to: number; at: number }[] = [];
  const say = (plain: string, marketing: string) => (marketingPromo ? marketing : plain);
  // The marketing cut is timed in seconds on screen, so a moment lasts as long as it needs to be read at the current
  // speed; `hold` keeps the other promo's wall-clock timings unchanged.
  const hold = (plain: number, seconds: number) => sleep(marketingPromo ? seconds * 1000 * promoPace.baseSpeed * speed : plain);
  const pace = promoPace;
  // Travel speed between beats; the other promo keeps its own.
  const quick = marketingPromo ? pace.quick : 2.3;
  const cardMs = (seconds: number, plain: number) => (marketingPromo ? seconds * 1000 : plain);
  const captionMarks: CaptionMark[] = [];
  const onCaption = marketingPromo ? (at: number, text: string) => captionMarks.push({ at, text }) : undefined;
  // Moments for the opening montage, as wall-clock times. Focus marks add theirs when they are encoded.
  const montageMarks: number[] = [];
  const mark = () => { montageMarks.push(Date.now() / 1000); };
  const { caption, clickButton, moveTo, scrollUntil, panAcross, panToward, boxOf } = createRecorder(client, undefined, onCaption);
  // A callout appears, then holds on its own before the action it describes, so it is read first.
  async function callout(plain: string, marketing: string) {
    await caption(say(plain, marketing));
    if (marketingPromo) await hold(0, pace.lead);
  }
  const { built, showcase } = promoShowcase!;
  // Covers must be https for the compact PDF export, so the promo points them at the placeholder host served from the cache.
  for (const title of built.shared.titles) title.coverUrl = `https://${coverHost}/${title.isbn}.jpg`;
  const { memberId, clubId } = buildPreferenceDemoShowcase(built);
  const ballot = built.shared.ballots.find((item) => item.personId === memberId && item.clubId === clubId)!;
  let added = built.shared.titles.find((title) => !ballot.ranking.includes(title.id))!.name;
  // The details panel is shown for the first ranked title with a full synopsis, so it has a description worth reading.
  const detailsId = ballot.ranking.find((id) => (built.shared.titles.find((title) => title.id === id)?.synopsis ?? '').length >= 120) ?? ballot.ranking[0];
  const topRanked = built.shared.titles.find((title) => title.id === detailsId)!.name;
  const clubName = built.shared.clubs.find((club) => club.id === clubId)!.name;
  const flaggedCell = "[...document.querySelectorAll('[role=button]')].find((button) => (button.getAttribute('aria-label') || '').includes('needs review'))";
  const sortButton = buttonLabelled(`Sort titles by ${clubName} ranking`);
  // The table's scroll container is the nearest ancestor of the sort button that overflows horizontally.
  const tableScroller = `(() => { let element = ${sortButton}; while (element && !(element.scrollWidth > element.clientWidth + 4)) element = element.parentElement; return element; })()`;
  // The sorted club's header cell. Once sorted, the button's label also gives its direction, so it is found by its start.
  const sortedHeader = `(() => { const button = [...document.querySelectorAll('[role=button]')].find((item) => (item.getAttribute('aria-label') || '').startsWith(${JSON.stringify(`Sort titles by ${clubName} ranking`)})); return button && button.parentElement && button.parentElement.parentElement; })()`;
  const highlightButton = "[...document.querySelectorAll('[role=button]')].find((button) => button.innerText.trim().startsWith('Highlight title'))";
  // The details panel a flagged meeting opens: the nearest ancestor of its Highlight button that explains the clash.
  const clashPanel = `(() => { let element = ${highlightButton}; while (element && element !== document.body && !(element.innerText || '').toLowerCase().includes('needs review')) element = element.parentElement; return element === document.body ? null : element; })()`;
  const descriptionHeading = "[...document.querySelectorAll('h3')].find((heading) => heading.innerText.trim().toLowerCase() === 'description')";
  // Grid cells are labelled "<club>, <title>, <month>…", so a title's cell is found by its title between two commas.
  const cellFor = (title: string) => `[...document.querySelectorAll('[role=button]')].find((button) => (button.getAttribute('aria-label') || '').includes(${JSON.stringify(`, ${title}, `)}))`;
  const titleOfKit = (kitId: string) => built.shared.kits.find((kit) => kit.id === kitId)!.titleId;
  const clubsByTitle = new Map<string, Set<string>>();
  for (const assignment of built.shared.assignments) {
    const titleId = titleOfKit(assignment.kitId);
    clubsByTitle.set(titleId, (clubsByTitle.get(titleId) ?? new Set<string>()).add(assignment.clubId));
  }
  // The titles with the most club meetings, so the highlight loop shows different titles (one more in the marketing cut, two otherwise).
  const otherTitles = [...clubsByTitle]
    .map(([titleId, clubs]) => ({ name: built.shared.titles.find((title) => title.id === titleId)!.name, clubs: clubs.size }))
    .filter((title) => title.name !== showcase.title)
    .sort((a, b) => b.clubs - a.clubs)
    .slice(0, marketingPromo ? 1 : 2)
    .map((title) => title.name);
  const featured = featuredKit(built);

  // The viewport in use, and when it changed, so the encoder knows which frames are the phone's.
  let view = marketingPromo ? promoPhone : promoDesktop;
  const viewMarks: ViewMark[] = [];
  async function useView(next: View) {
    view = next;
    viewMarks.push({ at: Date.now() / 1000, view: next });
    await client.send('Emulation.setDeviceMetricsOverride', { width: next.width, height: next.height, deviceScaleFactor: next.scale, mobile: next.device === 'phone' });
  }
  // A focus draws the eye to part of the page: a pulsing ring around it (with the rest dimmed, for `dim`) baked into the
  // footage, and in the marketing cut a zoom on it, written to timeline.json for the edit. `area` widens the zoom to
  // more than the element, from the element's top-left corner, in CSS pixels.
  const focusMarks: FocusMark[] = [];
  async function focus(finder: string, options: { spot?: 'ring' | 'dim' | false; scale?: number; area?: { width?: number; height?: number }; montage?: boolean } = {}) {
    await unfocus();
    const box = await boxOf(finder);
    if (!box) throw new Error(`Unable to find ${finder} to focus on.`);
    const area = { ...box, width: options.area?.width ?? box.width, height: options.area?.height ?? box.height };
    if (marketingPromo) focusMarks.push({ start: Date.now() / 1000, box: area, view, scale: options.scale, montage: options.montage });
    const spot = options.spot ?? 'dim';
    if (spot && marketingPromo) await evaluate(client, `window.__demo.spot(() => ${finder}, ${spot === 'dim'})`);
  }
  async function unfocus() {
    const open = focusMarks.find((item) => item.end === undefined);
    if (open) open.end = Date.now() / 1000;
    if (marketingPromo) await evaluate(client, 'window.__demo && window.__demo.spot(null)');
  }

  const showCard = (title: string | null, text = '') => evaluate(client, `window.__demo.card(${JSON.stringify(title)}, ${JSON.stringify(text)})`);
  // A marketing cut is a still of the page held for the card's length; its title is added as a Resolve title instead of being drawn here.
  async function cutFrame(card: Card) {
    const shot = (await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })) as { data: string };
    const index = timestamps.length;
    fs.writeFileSync(path.join(frameDir, `${String(index).padStart(6, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
    timestamps.push(Date.now() / 1000);
    cutFrames.push(index);
    cutCards.push(card);
  }
  // Chapters inside a page fade the card in and out; the fade-out finishes before the next action.
  async function chapter(card: Card) {
    setSpeed(1);
    if (marketingPromo) {
      await cutFrame(card);
      return;
    }
    await showCard(card.title, card.text);
    await sleep(card.ms);
    await showCard(null);
    await sleep(700);
  }
  // The veil fades to dark over the old page, the navigation happens under it, and the card and veil fade out together to reveal the new page.
  // A new view (phone to desktop) is switched while the navigation is hidden.
  async function arrive(url: string, ready: string, card: Card, next?: View) {
    setSpeed(1);
    await unfocus();
    if (marketingPromo) {
      const hiddenFrom = timestamps.length;
      const hiddenAt = Date.now() / 1000;
      if (next) await useView(next);
      await open(client, url);
      await waitFor(client, ready, url);
      await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
      await sleep(500);
      await evaluate(client, demoOverlay);
      await evaluate(client, setVeil(false));
      await cutFrame(card);
      hidden.push({ from: hiddenFrom, to: timestamps.length - 1, at: hiddenAt });
      return;
    }
    await evaluate(client, setVeil(true));
    await sleep(800);
    await open(client, url);
    await waitFor(client, ready, url);
    await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
    await sleep(500);
    await evaluate(client, demoOverlay);
    await showCard(card.title, card.text);
    await sleep(card.ms);
    await showCard(null);
    await evaluate(client, setVeil(false));
    await sleep(700);
  }

  await client.send('Emulation.setDeviceMetricsOverride', { width: promoDesktop.width, height: promoDesktop.height, deviceScaleFactor: promoDesktop.scale, mobile: false });
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  // The marketing cut ends on a flick through several clubs' PDFs. They are exported before recording starts, through
  // the same staff page and fixture data as the recorded export, and kept as page renders for the timeline.
  const seenPdfs = new Set<string>();
  const pdfPages: { name: string; png: Buffer }[] = [];
  if (marketingPromo) {
    const scheduled = new Set(built.shared.assignments.map((assignment) => assignment.clubId));
    const flickClubs = [clubId, ...built.shared.clubs.map((club) => club.id).filter((id) => id !== clubId && scheduled.has(id))].slice(0, flickClubCount);
    await reset(client, true);
    for (const [index, id] of flickClubs.entries()) {
      await open(client, `${base}/club-schedule?serviceId=${serviceId}&clubId=${id}`);
      await waitFor(client, "document.body.innerText.includes('Export compact PDF')", `club schedule ${id}`);
      await evaluate(client, `${buttonNamed('Export compact PDF')}.click()`);
      const pdf = await waitForCompactPdf(downloadDir, seenPdfs);
      pdfPages.push({ name: `${String(index + 1).padStart(2, '0')}-${id}.png`, png: await rasterisePdfPng(pdf, 2) });
      // Removed once rendered, so the recorded export of the same club downloads under the same name again.
      fs.rmSync(pdf);
      seenPdfs.delete(path.basename(pdf));
    }
  }
  await reset(client, false);
  if (marketingPromo) await useView(promoPhone);
  // Registered after reset so its navigations are not veiled; every page the promo navigates to then starts dark, before its first paint.
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source: demoVeilScript });
  await open(client, `${base}/preferences?serviceId=${serviceId}&personId=${memberId}`);
  await waitFor(client, "document.body.innerText.includes('Your ranked choices')", 'member preferences');
  await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
  await evaluate(client, setVeil(false));
  await sleep(800);

  if (marketingPromo) {
    // On a phone the palette is long, so the title added is the unranked one nearest the top of the page.
    const nearest = await evaluate<string | null>(client, `(() => { const found = [...document.querySelectorAll('[role=button]')].map((button) => ({ label: (button.getAttribute('aria-label') || '').replace(/, activate for \\w+$/, ''), top: button.getBoundingClientRect().top + scrollY })).filter((item) => item.label.startsWith('Add ') && item.top > 0).sort((a, b) => a.top - b.top)[0]; return found ? found.label.slice(4) : null; })()`);
    if (nearest) added = nearest;
    // The cursor starts in the middle of the screen, so the wheel scrolls the page from the first step.
    await moveTo(view.width / 2, view.height / 2, 16);
  }
  const frameSize = marketingPromo ? marketingFrame : { width: promoDesktop.width, height: promoDesktop.height };
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: frameSize.width, maxHeight: frameSize.height, everyNthFrame: 1 });
  try {
    await evaluate(client, demoOverlay);
    await chapter({ title: 'Book Club Paradise', text: say('Gather, compare, schedule and share your book club kits', 'Book club kits, sorted. From first vote to final meeting.'), ms: cardMs(pace.intro, 2200), badge: 'logo' });

    await chapter({ title: 'Gather', text: say('Members pick the titles they want to read', 'Every member gets a say, right from their phone'), ms: cardMs(pace.card, 2000), badge: 'ranking' });
    setSpeed(quick);
    await callout('Add a title to a ranking in one click', 'Add a must-read in one click');
    await sleep(900);
    // The phone's palette is a long scroll, so it is passed over quickly.
    if (marketingPromo) {
      setSpeed(pace.scroll);
      await scrollUntil(buttonLabelled(`Add ${added}`), 120, 600);
      setSpeed(quick);
    }
    await clickButton(buttonLabelled(`Add ${added}`), 120, 600);
    await sleep(1800);
    // Scrolls back to the ranking, where the new cover now sits, and lets it be seen before the details.
    setSpeed(marketingPromo ? pace.scroll : 1);
    await moveTo(view.width * 0.78, view.height * 0.62);
    await scrollUntil(`[...document.querySelectorAll('*')].filter((element) => (element.innerText || '').trim().startsWith('Your ranked choices')).pop()`, 110, 150);
    setSpeed(1);
    await hold(600, pace.beats.added);
    await callout('Details show the synopsis and title labels', 'Preview every book before you vote');
    await clickButton(buttonLabelled(`Show details for ${topRanked}`), 120, 600);
    if (marketingPromo) {
      await hold(0, 0.8);
      // On a phone the description sits below the cover and the catalogue details, so the panel scrolls to it.
      setSpeed(quick);
      await moveTo(view.width / 2, view.height * 0.6);
      // A short panel may not scroll that far, so anywhere in the top half of the screen will do.
      if (await boxOf(descriptionHeading)) await scrollUntil(descriptionHeading, 90, 420);
      setSpeed(1);
      await hold(0, 0.8);
      mark();
    }
    await hold(2500, pace.beats.details);
    await clickButton('document.querySelector(\'[aria-label="Close details"]\')', 0, 600);
    await sleep(800);
    setSpeed(quick);
    await callout('Reorder with ← and → to change priority', 'Reprioritise in a tap, saved instantly');
    await sleep(600);
    await clickButton(buttonLabelled(`Move ${topRanked} later`), 120, 600);
    if (marketingPromo) setSpeed(1);
    await hold(1500, pace.beats.reorder);
    if (!marketingPromo) {
      await caption('Changes save automatically');
      await sleep(1200);
    }
    await caption('');

    await signInAsAdmin(client);
    await arrive(`${base}/preferences`, "document.body.innerText.includes('Export preferences')", { title: 'Compare', text: say('Staff see every club’s ranking side by side', 'Know what every club wants to read'), ms: cardMs(pace.card, 2000), badge: 'compare' }, promoDesktop);
    setSpeed(1);
    await moveTo(view.width * 0.78, view.height * 0.62);
    await scrollUntil(sortButton, 230, 280);
    await sleep(600);
    await callout('Scan each club’s column for its ranking', 'Every club’s favourites, side by side');
    await sleep(600);
    // A wide enough page shows every club at once; otherwise the table is panned to show them all.
    const scrolls = await boxOf(tableScroller);
    if (scrolls) {
      await panAcross(tableScroller, 'end');
      await sleep(1000);
      await panAcross(tableScroller, 'start');
      await sleep(600);
    } else {
      await hold(0, pace.beats.overview);
    }
    await callout('Sort the titles by one club’s ranking', 'Sort by any club to find the crowd-pleasers');
    await sleep(1000);
    if (scrolls) await panToward(tableScroller, sortButton);
    await sleep(500);
    await clickButton(sortButton, 120, 600);
    await sleep(300);
    // The sorted column: a ring on its header, and a zoom that takes in the rows under it.
    await focus(sortedHeader, { spot: 'ring', area: { height: 480 }, montage: true });
    await hold(2500, pace.beats.sorted);
    await unfocus();
    await caption('');
    await hold(400, pace.release);

    await arrive(`${base}/schedule?serviceId=${serviceId}`, `${flaggedCell} !== undefined`, { title: 'Schedule', text: say(`Trace ${showcase.title} through every club’s meetings`, 'Every meeting, every kit, one view'), ms: cardMs(pace.card, 2000), badge: 'calendar' });
    setSpeed(quick);
    await callout('Spot the clash flagged for review', 'Spot kit clashes before they cause problems');
    await sleep(900);
    await scrollUntil(flaggedCell, 120, 600);
    setSpeed(1);
    await focus(flaggedCell, { spot: 'dim', montage: true });
    await hold(0, pace.beats.clash);
    setSpeed(quick);
    await clickButton(flaggedCell, 120, 600);
    await sleep(900);
    // The opened panel explains the clash, so the spotlight moves to it and holds while it is read, without a zoom.
    if (marketingPromo) {
      setSpeed(1);
      if (await boxOf(clashPanel)) await focus(clashPanel, { spot: 'dim', scale: 1 });
      await hold(0, pace.beats.clashPanel);
    }
    await unfocus();
    await callout(`Highlight every meeting that uses ${showcase.title}`, 'Trace any book across every club');
    if (marketingPromo) setSpeed(quick);
    await clickButton(highlightButton, 120, 600);
    setSpeed(1);
    await sleep(600);
    if (marketingPromo) await hold(0, 0.8);
    mark();
    await hold(2400, pace.beats.highlight);
    for (const name of otherTitles) {
      if (!marketingPromo) {
        await caption(`Trace ${name} the same way`);
        await sleep(1500);
      }
      setSpeed(quick);
      await clickButton(cellFor(name), 120, 600);
      await sleep(900);
      await clickButton(highlightButton, 120, 600);
      setSpeed(1);
      await hold(3000, pace.beats.otherTitle);
    }
    if (marketingPromo) setSpeed(quick);
    await callout('Switch to Kits to see when each kit is out', 'Know where every kit is, and when it’s back');
    await sleep(1500);
    await clickButton(buttonNamed('Kits'), 120, 600);
    await sleep(1200);
    const featuredRow = buttonLabelled(`${featured.title}, ${featured.barcode}`);
    await clickButton(featuredRow, 120, 600);
    await sleep(600);
    await scrollUntil(featuredRow, 110, 170);
    setSpeed(1);
    // The kit's row and the first months of its loan calendar, which open below it; dimming would hide the bars.
    await focus(featuredRow, { spot: false, area: { height: 360 } });
    await sleep(400);
    if (!marketingPromo) await caption('Bars run from pickup to return, with each meeting marked');
    await hold(5000, pace.beats.kits);
    await unfocus();
    await caption('');
    await hold(400, pace.release);

    await arrive(`${base}/club-schedule?serviceId=${serviceId}&clubId=${clubId}`, "document.body.innerText.includes('Share with club members') && document.body.innerText.includes('Export compact PDF')", { title: 'Share', text: say('Send each club its schedule, or a compact PDF', 'Keep every club in the loop'), ms: cardMs(pace.card, 2000), badge: 'share' });
    setSpeed(quick);
    await callout('Staff share a link with the club’s members', 'One link keeps every member up to date');
    await sleep(600);
    await scrollUntil(buttonNamed('Copy link'), 60, 500);
    setSpeed(1);
    await focus(buttonNamed('Copy link'), { spot: 'ring', scale: 1.3 });
    await clickButton(buttonNamed('Copy link'), 60, 500);
    await hold(1200, pace.beats.copied);
    await unfocus();
    await hold(0, pace.release);
    setSpeed(quick);
    await callout('Export a compact PDF to send to the club', 'Or send a polished one-page PDF');
    await scrollUntil(buttonNamed('Export compact PDF'), 120, 900);
    setSpeed(1);
    await focus(buttonNamed('Export compact PDF'), { spot: 'dim', scale: 1.4 });
    await clickButton(buttonNamed('Export compact PDF'), 120, 900);
    if (!marketingPromo) mark();
    const pdfPath = await waitForCompactPdf(downloadDir, seenPdfs);
    // The marketing cut shows the PDFs as a flick in the timeline instead of over the page.
    if (!marketingPromo) {
      const pdfPage = await rasterisePdfPage(pdfPath);
      await sleep(900);
      setSpeed(1);
      await evaluate(client, `window.__demo.pdf(${JSON.stringify(pdfPage)})`);
      await caption('One page with covers, dates and a calendar');
      await sleep(3000);
      await evaluate(client, 'window.__demo.pdf(null)');
      await sleep(900);
      setSpeed(2.3);
    } else {
      await hold(0, pace.beats.exported);
    }
    await unfocus();
    await caption('');
    await hold(400, pace.release);

    setSpeed(1);
    if (marketingPromo) {
      await cutFrame({ title: 'Your next book club starts here', text: '', ms: cardMs(pace.outro, 2400), badge: 'logo', button: 'bookclubparadise.app' });
    } else {
      await showCard('Try it yourself', 'bookclubparadise.app');
      await sleep(2000);
    }
  } finally {
    await client.send('Page.stopScreencast').catch(() => undefined);
    await sleep(300);
  }
  await encodeVideo(ffmpeg, marketingPromo ? 'promo-marketing' : 'promo', frameDir, timestamps, speeds, marketingPromo ? { baseSpeed: promoPace.baseSpeed, cutFrames, cutCards, hidden, captions: captionMarks, montage: montageMarks, focus: focusMarks, views: viewMarks, pdfPages, footage: marketingFrame } : undefined);
}

type CaptionMark = { at: number; text: string };
// A change of playback speed, from a wall-clock time onward.
type SpeedMark = { at: number; speed: number };
type ViewMark = { at: number; view: View };
// A focus as recorded: wall-clock start and end, and the area in CSS pixels of the view it was in.
// `montage` marks it as one of the opening montage's moments.
type FocusMark = { start: number; end?: number; box: Box; view: View; scale?: number; montage?: boolean };
type MarketingFinish = {
  baseSpeed: number; cutFrames: number[]; cutCards: Card[]; hidden: { from: number; to: number; at: number }[]; captions: CaptionMark[];
  montage: number[]; focus: FocusMark[]; views: ViewMark[]; pdfPages: { name: string; png: Buffer }[]; footage: { width: number; height: number };
};
const flickClubCount = 6;
const flickCallout = 'A ready-to-send schedule for every club';
const navigationHoldSeconds = 0.5;
// The shortest time a recorded frame is shown, half a frame of the 25 fps video.
const minFrameSeconds = 0.02;
// The montage takes at most this many moments, in story order.
const montageCuts = 4;
// A zoom fits its area with this much room around it, and stays within these magnifications.
const zoomMargin = 1.35;
const zoomRange = { min: 1.15, max: 1.6 };

// Frames arrive only when the page changes, so each frame is held for the time until the next one.
// Speed marks apply from a moment onward, so a stop can play faster while the recording stays one continuous capture.
// The marketing finish also crossfades at each cut for its review cut, and writes the editable package: clips, zooms and timeline.json.
async function encodeVideo(ffmpeg: string, name: string, frameDir: string, timestamps: number[], speeds: SpeedMark[] = [], marketing?: MarketingFinish) {
  const files = fs.readdirSync(frameDir).sort();
  if (files.length < 2) throw new Error('The recording captured too few frames.');
  const hiddenAt = (index: number) => marketing?.hidden.some((range) => index >= range.from && index < range.to) ?? false;
  const cards = marketing?.cutCards ?? [];
  const holds = new Map((marketing?.cutFrames ?? []).map((frame, position) => [frame, cards[position].ms / 1000] as const));
  const marks = [...speeds].sort((a, b) => a.at - b.at);
  const speedAt = (time: number) => marks.reduce((current, mark) => (mark.at <= time ? mark.speed : current), 1) * (marketing?.baseSpeed ?? 1);
  // Seconds of video for a stretch of the recording, at the speed in force through each part of it. Speeds change by
  // the clock rather than by frame, so a still page held across a change plays partly at each speed.
  const encodedBetween = (from: number, to: number) => {
    let total = 0;
    let time = from;
    for (const change of [...marks.map((mark) => mark.at).filter((at) => at > from && at < to), to]) {
      if (change > time) total += (change - time) / speedAt(time);
      time = change;
    }
    return total;
  };
  // Hidden navigation frames are dropped, and a cut holds for its card's length. The page before a gap holds until
  // the navigation began, as a still page sends no new frames; without that time it holds only briefly.
  const navigationAt = (index: number) => marketing?.hidden.find((range) => range.from === index)?.at;
  const kept = files.flatMap((file, index) => {
    if (hiddenAt(index)) return [];
    if (index + 1 >= files.length) return [{ file, index, duration: holds.get(index) ?? 1 }];
    const gap = encodedBetween(timestamps[index], timestamps[index + 1]);
    const began = navigationAt(index + 1);
    const beforeGap = began === undefined ? Math.min(navigationHoldSeconds, gap) : encodedBetween(timestamps[index], began);
    const duration = holds.get(index) ?? (hiddenAt(index + 1) ? Math.min(beforeGap, gap) : gap);
    return [{ file, index, duration }];
  }).reduce<{ file: string; index: number; duration: number }[]>((frames, frame) => {
    // Fast-forwarded animation can send frames far closer together than the video's frame rate. Such a frame is
    // dropped and its time given to the frame before, so the timing stays true; a floor per frame would stretch it.
    const previous = frames[frames.length - 1];
    if (previous && previous.duration < minFrameSeconds && !holds.has(frame.index)) previous.duration += frame.duration;
    else frames.push(frame);
    return frames;
  }, []);
  const startOf = new Map<number, number>();
  let elapsed = 0;
  for (const frame of kept) {
    startOf.set(frame.index, elapsed);
    elapsed += frame.duration;
  }
  const lines = kept.map((frame) => `file '${path.join(frameDir, frame.file).replace(/\\/g, '/')}'\nduration ${frame.duration.toFixed(3)}`);
  lines.push(`file '${path.join(frameDir, kept[kept.length - 1].file).replace(/\\/g, '/')}'`);
  const list = path.join(recordDir, 'frames.txt');
  fs.writeFileSync(list, `${lines.join('\n')}\n`);
  const raw = path.join(recordDir, 'raw.mp4');
  const run = (args: string[]) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  // The marketing recording changes size between the phone and the desktop, so every frame is fitted to one size:
  // the phone's narrower frames sit in the middle, and its clip is cropped back out of them below.
  const fit = marketing ? ['-vf', `scale=${marketing.footage.width}:${marketing.footage.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${marketing.footage.width}:${marketing.footage.height}:(ow-iw)/2:(oh-ih)/2`] : [];
  run(['-f', 'concat', '-safe', '0', '-i', list, ...fit, '-r', '25', '-c:v', 'libx264', '-crf', '12', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', raw]);
  const media = path.join(root, 'public', 'media');
  fs.mkdirSync(media, { recursive: true });
  if (marketing) {
    const cutRows = marketing.cutFrames
      .map((frame, position) => ({ frame, card: marketing.cutCards[position] }))
      .filter((row) => startOf.has(row.frame));
    const shots = cutRows.map((row) => ({ start: startOf.get(row.frame)!, card: row.card }));
    // A wall-clock moment maps into the encoded timeline through the kept frame showing at that moment: its start, plus
    // the time since, at that frame's speed and no longer than the frame is held. A moment inside dropped navigation
    // frames therefore lands at the end of the last frame shown before them.
    const elapsedAt = (at: number) => {
      let time = 0;
      for (const frame of kept) {
        if (timestamps[frame.index] > at) return time;
        time = startOf.get(frame.index)! + Math.min(frame.duration, encodedBetween(timestamps[frame.index], at));
      }
      return Math.min(time, elapsed);
    };
    // Each caption shows until the next caption call; an empty caption only ends the one before it.
    const callouts = marketing.captions.flatMap((mark, position) => {
      const next = marketing.captions[position + 1];
      return mark.text ? [{ text: mark.text, start: elapsedAt(mark.at), end: next ? elapsedAt(next.at) : elapsed }] : [];
    });
    // The editable package goes to PromotionalVideo/, replacing only what an earlier recording wrote there.
    const sceneDir = promoDir;
    clearRecording(sceneDir);
    const scenes = planScenes(shots, elapsed, sceneDir, callouts);
    fs.mkdirSync(path.join(sceneDir, pdfDir), { recursive: true });
    const pages = marketing.pdfPages.map((page) => {
      fs.writeFileSync(path.join(sceneDir, pdfDir, page.name), page.png);
      return `${pdfDir}/${page.name}`;
    });

    // Where a view's frames sit in the fitted recording: the scale from CSS pixels, and the frame's own size and left edge.
    const frame = marketing.footage;
    const placeOf = (view: View) => {
      const scale = frame.height / view.height;
      const width = Math.min(frame.width, 2 * Math.floor((view.width * scale) / 2));
      return { scale, width, left: (frame.width - width) / 2 };
    };
    // The view in use at a time of the encoded recording.
    const viewAt = (time: number) => marketing.views.reduce<View>((current, mark) => (elapsedAt(mark.at) <= time + 1e-6 ? mark.view : current), marketing.views[0]?.view ?? promoDesktop);
    // Each focus becomes a zoom of the recording it falls in, with its point in that clip's pixels.
    const zooms = marketing.focus.flatMap((mark) => {
      const start = elapsedAt(mark.start);
      const end = elapsedAt(mark.end ?? mark.start);
      const place = placeOf(mark.view);
      const width = mark.box.width * place.scale;
      const height = mark.box.height * place.scale;
      const fitted = Math.min(place.width / (width * zoomMargin), frame.height / (height * zoomMargin));
      const scale = mark.scale ?? Math.min(zoomRange.max, Math.max(zoomRange.min, fitted));
      return [{ start, end, x: (mark.box.left + mark.box.width / 2) * place.scale, y: (mark.box.top + mark.box.height / 2) * place.scale, scale, left: place.left, montage: !!mark.montage }];
    });
    for (const scene of scenes) {
      const recording = scene.recording;
      if (!recording) continue;
      const view = viewAt(recording.start);
      const place = placeOf(view);
      recording.device = view.device;
      recording.footage = { width: place.width, height: frame.height };
      recording.zooms = zooms
        .filter((zoom) => zoom.start >= recording.start && zoom.start < recording.end && zoom.end > zoom.start)
        .map((zoom) => ({ start: zoom.start, end: Math.min(zoom.end, recording.end), x: zoom.x, y: zoom.y, scale: zoom.scale }));
    }

    // The review cut (cards baked in, no callouts) stays next to the package rather than in the deployed public/media.
    // Its zooms use the fitted recording's pixels, so a phone zoom is offset by the phone frame's left edge.
    const graph = crossfadeGraph(cutRows.map((row) => startOf.get(row.frame)!), elapsed);
    const reviewZoom = zoomGraph(zooms.map((zoom) => ({ in: Math.round(zoom.start * promoFps), out: Math.round(zoom.end * promoFps), x: zoom.x + zoom.left, y: zoom.y, scale: zoom.scale })), frame.width, frame.height);
    const out = path.join(sceneDir, 'review.mp4');
    run(['-i', raw, '-filter_complex', `${graph.filter};${graph.output}${reviewZoom ?? 'null'}[out]`, '-map', '[out]', '-an', '-r', String(promoFps), '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
    console.log(`Encoded ${path.relative(root, out)} from ${files.length} frames, ${elapsed.toFixed(1)}s before crossfades.`);

    // Unzoomed clips go to source/; writeTimeline renders the zoomed clips the timeline uses from them.
    fs.mkdirSync(path.join(sceneDir, sourceDir), { recursive: true });
    const recordings = scenes.flatMap((scene) => (scene.recording ? [scene.recording] : []));
    for (const clip of recordings) {
      const crop = clip.device === 'phone' ? ['-vf', `crop=${clip.footage!.width}:${clip.footage!.height}:${(frame.width - clip.footage!.width) / 2}:0`] : [];
      const source = path.join(sceneDir, sourceDir, path.basename(clip.file));
      run(['-ss', clip.clipStart.toFixed(3), '-i', raw, '-t', (clip.clipEnd - clip.clipStart).toFixed(3), ...crop, '-an', '-r', String(promoFps), '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', source]);
    }
    // The montage opens on the focus moments marked for it, at the middle of each zoom, and on the marked moments, in story order.
    const moments = [...marketing.montage.map(elapsedAt), ...zooms.filter((zoom) => zoom.montage).map((zoom) => (zoom.start + zoom.end) / 2)]
      .sort((a, b) => a - b)
      .slice(0, montageCuts);
    const timeline = timelineFor(scenes, 'Book Club Paradise promo', { footage: marketing.footage, montage: moments, flick: { pages, callout: flickCallout } });
    fs.writeFileSync(path.join(sceneDir, timelineFile), `${JSON.stringify(timeline, null, 2)}\n`);
    const xml = await writeTimeline(sceneDir, timeline);
    console.log(`Wrote ${recordings.length} scene clips, ${timelineFile} and ${xml}`);
    return;
  }
  run(['-i', raw, '-an', '-r', '25', '-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-pix_fmt', 'yuv420p', path.join(media, `${name}.webm`)]);
  run(['-i', raw, '-an', '-r', '25', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(media, `${name}.mp4`)]);
  console.log(`Encoded public/media/${name}.webm and .mp4 from ${files.length} frames.`);
}

async function main() {
  // A marketing recording replaces the clips and timeline.json in PromotionalVideo/, so an existing edit is kept unless asked.
  if (marketingPromo && fs.existsSync(path.join(promoDir, timelineFile)) && !process.argv.includes('--replace')) {
    throw new Error(`${path.relative(root, promoDir)} already holds a recording. Commit or copy any timeline.json edits, then rerun with --replace.`);
  }
  const uncached = snapshot.filter((item) => !fs.existsSync(path.join(coverDir, `${item.isbn}.jpg`)));
  if (uncached.length) throw new Error(`${uncached.length} covers are not cached. Run: node --import tsx scripts/about-screenshots/snapshot.ts`);
  if (!process.argv.includes('--skip-build')) buildExport();
  const server = await serve();
  if (serveOnly) {
    // Read-only: the fixture API rejects every write. Stop with Ctrl+C.
    console.log(`Serving the fixture app at ${base}${shareShowcase ? `/club-schedule?serviceId=${serviceId}&clubId=${shareShowcase.clubId}` : '/schedule'}`);
    if (showcase) console.log(`SHOWCASE ${JSON.stringify(showcase.showcase)}`);
    await new Promise<void>(() => undefined);
  }
  const profile = path.join(temp, 'profile');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(chromePath(), ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let client: Client | undefined;
  try {
    client = await connect();
    if (record) {
      if (record === 'share') await recordShare(client, shareShowcase!.clubId);
      else if (record === 'preferences') await recordPreferences(client, preferenceShowcase!);
      else if (record === 'promo' || marketingPromo) await recordPromo(client);
      else throw new Error(`Unknown recording: ${record}`);
    } else {
      const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7);
      for (const shot of shots.filter((item) => !only || item.name === only)) await capture(client, shot);
    }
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
