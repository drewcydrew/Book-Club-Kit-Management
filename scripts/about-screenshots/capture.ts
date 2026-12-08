/// <reference types="node" />
// Captures the About page screenshots from the real app, running against entirely fictional data.
// Usage (from the repository root): node --import tsx scripts/about-screenshots/capture.ts [--skip-build] [--discover]
//   or: node --import tsx scripts/about-screenshots/capture.ts --serve --scenario=highlight   (serve the highlight video's app)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=share   (record the club-schedule share video, needs FFMPEG)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=preferences   (record the preference video, needs FFMPEG)
//   or: node --import tsx scripts/about-screenshots/capture.ts --record=promo   (record the promotional video, needs FFMPEG)
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Ballot } from '../../src/domain/model';
import { build, buildClubShareShowcase, buildHighlightShowcase, buildPreferenceDemoShowcase, clubSchedule, featuredKit, serviceId, services, snapshot, viewFor, admin } from './fixtures';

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
const record = process.argv.find((arg) => arg.startsWith('--record='))?.slice(9);
const showcase = process.argv.includes('--scenario=highlight') ? buildHighlightShowcase() : null;
const shareShowcase = process.argv.includes('--scenario=share') || record === 'share' ? buildClubShareShowcase() : null;
const preferenceShowcase = record === 'preferences' ? buildPreferenceDemoShowcase() : null;
// The promo runs through every area in one session, so it uses the highlight showcase's data (published, with a flagged loan).
const promoShowcase = record === 'promo' ? buildHighlightShowcase() : null;
const built = showcase?.built ?? shareShowcase?.built ?? preferenceShowcase?.built ?? promoShowcase?.built ?? build();
const featured = featuredKit(built);
const coverDir = path.join(work, 'covers');
const coverHost = 'covers.harbour.example';
const recordDir = path.join(work, 'share-recording');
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
  if (request.method === 'PUT' && (record === 'preferences' || record === 'promo')) {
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

// The promo's captions are larger so they read at a glance on a phone.
const captionPx = record === 'promo' ? 34 : 18;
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
        + '#demo-pdf.on{opacity:1}#demo-pdf img{height:86%;border-radius:8px;box-shadow:0 12px 40px rgba(0,0,0,.45)}';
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
  document.body.append(card, pdf, cursor, caption);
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
function createRecorder(client: Client) {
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
  const caption = (text: string) => evaluate(client, `window.__demo.caption(${JSON.stringify(text)})`);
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
async function waitForCompactPdf(downloadDir: string) {
  // Chrome writes a .crdownload file and renames it on completion, so a .pdf name means the download is complete.
  let file: string | undefined;
  for (let attempt = 0; attempt < 600 && !file; attempt++) {
    file = fs.readdirSync(downloadDir).find((name) => name.endsWith('.pdf'));
    if (!file) await sleep(100);
  }
  if (!file) throw new Error('The compact PDF did not download.');
  const bytes = fs.readFileSync(path.join(downloadDir, file));
  if (bytes.length < 1000 || bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error(`${file} is not a valid PDF.`);
  if (!/-compact-overview-.+\.pdf$/.test(file)) throw new Error(`Unexpected download name ${file}.`);
  console.log(`Compact PDF downloaded: ${file} (${(bytes.length / 1024).toFixed(0)} KB)`);
  return path.join(downloadDir, file);
}

// Renders the first page of the compact PDF so the video can show what the club receives.
async function rasterisePdfPage(pdfPath: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = await import('@napi-rs/canvas');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), useSystemFonts: true, isEvalSupported: false }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 1.4 });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvasContext: canvas.getContext('2d') as never, viewport }).promise;
  return `data:image/png;base64,${canvas.toBuffer('image/png').toString('base64')}`;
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
  encodeVideo(ffmpeg, 'club-share', frameDir, timestamps);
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
  encodeVideo(ffmpeg, 'preference-demo', frameDir, timestamps);
}


// Records the general promo in one session: title card, then gather, compare, schedule and share with a chapter card before each.
// Product stops play at 1.2x through per-stop speed marks, so the video runs quicker without changing the recorded flow.
async function recordPromo(client: Client) {
  const ffmpeg = requireFfmpeg();
  fs.rmSync(recordDir, { recursive: true, force: true });
  const frameDir = path.join(recordDir, 'frames');
  const downloadDir = path.join(recordDir, 'downloads');
  fs.mkdirSync(downloadDir, { recursive: true });
  const timestamps = captureFrames(client, frameDir);
  const speeds: { from: number; speed: number }[] = [];
  const setSpeed = (speed: number) => speeds.push({ from: timestamps.length, speed });
  const { caption, clickButton, moveTo, scrollUntil, panAcross, panToward } = createRecorder(client);
  const { built, showcase } = promoShowcase!;
  // Covers must be https for the compact PDF export, so the promo points them at the placeholder host served from the cache.
  for (const title of built.shared.titles) title.coverUrl = `https://${coverHost}/${title.isbn}.jpg`;
  const { memberId, clubId } = buildPreferenceDemoShowcase(built);
  const ballot = built.shared.ballots.find((item) => item.personId === memberId && item.clubId === clubId)!;
  const added = built.shared.titles.find((title) => !ballot.ranking.includes(title.id))!.name;
  const topRanked = built.shared.titles.find((title) => title.id === ballot.ranking[0])!.name;
  const clubName = built.shared.clubs.find((club) => club.id === clubId)!.name;
  const flaggedCell = "[...document.querySelectorAll('[role=button]')].find((button) => (button.getAttribute('aria-label') || '').includes('needs review'))";
  const sortButton = buttonLabelled(`Sort titles by ${clubName} ranking`);
  // The table's scroll container is the nearest ancestor of the sort button that overflows horizontally.
  const tableScroller = `(() => { let element = ${sortButton}; while (element && !(element.scrollWidth > element.clientWidth + 4)) element = element.parentElement; return element; })()`;
  const highlightButton = "[...document.querySelectorAll('[role=button]')].find((button) => button.innerText.trim().startsWith('Highlight title'))";
  // Grid cells are labelled "<club>, <title>, <month>…", so a title's cell is found by its title between two commas.
  const cellFor = (title: string) => `[...document.querySelectorAll('[role=button]')].find((button) => (button.getAttribute('aria-label') || '').includes(${JSON.stringify(`, ${title}, `)}))`;
  const titleOfKit = (kitId: string) => built.shared.kits.find((kit) => kit.id === kitId)!.titleId;
  const clubsByTitle = new Map<string, Set<string>>();
  for (const assignment of built.shared.assignments) {
    const titleId = titleOfKit(assignment.kitId);
    clubsByTitle.set(titleId, (clubsByTitle.get(titleId) ?? new Set<string>()).add(assignment.clubId));
  }
  // Two more titles with the most club meetings, so the highlight loop shows three different titles.
  const otherTitles = [...clubsByTitle]
    .map(([titleId, clubs]) => ({ name: built.shared.titles.find((title) => title.id === titleId)!.name, clubs: clubs.size }))
    .filter((title) => title.name !== showcase.title)
    .sort((a, b) => b.clubs - a.clubs)
    .slice(0, 2)
    .map((title) => title.name);
  const featured = featuredKit(built);
  const showCard = (title: string | null, text = '') => evaluate(client, `window.__demo.card(${JSON.stringify(title)}, ${JSON.stringify(text)})`);
  // Chapters inside a page fade the card in and out; the fade-out finishes before the next action.
  async function chapter(title: string, text: string, ms: number) {
    setSpeed(1);
    await showCard(title, text);
    await sleep(ms);
    await showCard(null);
    await sleep(700);
  }
  // The veil fades to dark over the old page, the navigation happens under it, and the card and veil fade out together to reveal the new page.
  async function arrive(url: string, ready: string, card: { title: string; text: string; ms: number }) {
    setSpeed(1);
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

  await client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  await reset(client, false);
  // Registered after reset so its navigations are not veiled; every page the promo navigates to then starts dark, before its first paint.
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source: demoVeilScript });
  await open(client, `${base}/preferences?serviceId=${serviceId}&personId=${memberId}`);
  await waitFor(client, "document.body.innerText.includes('Your ranked choices')", 'member preferences');
  await waitFor(client, '[...document.images].every((image) => image.complete)', 'images');
  await evaluate(client, setVeil(false));
  await sleep(800);

  await client.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
  try {
    await evaluate(client, demoOverlay);
    await chapter('Book Club Paradise', 'Gather, compare, schedule and share your book club kits', 2200);

    await chapter('Gather', 'Members pick the titles they want to read', 2000);
    setSpeed(2.3);
    await caption('Add a title to a ranking in one click');
    await sleep(900);
    await clickButton(buttonLabelled(`Add ${added}`), 120, 600);
    await sleep(1800);
    // Scrolls at 1x so the ranking panel and its Details buttons are readable before the next steps.
    setSpeed(1);
    await moveTo(1000, 500);
    await scrollUntil(`[...document.querySelectorAll('*')].filter((element) => (element.innerText || '').trim().startsWith('Your ranked choices')).pop()`, 110, 150);
    await sleep(600);
    await caption('Details show the synopsis and title labels');
    await clickButton(buttonLabelled(`Show details for ${topRanked}`), 120, 600);
    await sleep(2500);
    await clickButton('document.querySelector(\'[aria-label="Close details"]\')', 120, 600);
    await sleep(800);
    setSpeed(2.3);
    await caption('Reorder with ← and → to change priority');
    await sleep(600);
    await clickButton(buttonLabelled(`Move ${topRanked} later`), 120, 600);
    await sleep(1500);
    await caption('Changes save automatically');
    await sleep(1200);
    await caption('');

    await signInAsAdmin(client);
    await arrive(`${base}/preferences`, "document.body.innerText.includes('Export preferences')", { title: 'Compare', text: 'Staff see every club’s ranking side by side', ms: 2000 });
    setSpeed(1);
    await moveTo(1000, 500);
    await scrollUntil(sortButton, 230, 280);
    await sleep(600);
    await caption('Scan each club’s column for its ranking');
    await sleep(600);
    await panAcross(tableScroller, 'end');
    await sleep(1000);
    await panAcross(tableScroller, 'start');
    await sleep(600);
    await caption('Sort the titles by one club’s ranking');
    await sleep(1000);
    await panToward(tableScroller, sortButton);
    await sleep(500);
    await clickButton(sortButton, 120, 600);
    await sleep(2500);
    await caption('');
    await sleep(400);

    await arrive(`${base}/schedule?serviceId=${serviceId}`, `${flaggedCell} !== undefined`, { title: 'Schedule', text: `Trace ${showcase.title} through every club’s meetings`, ms: 2000 });
    setSpeed(2.3);
    await caption('Spot the clash flagged for review');
    await sleep(900);
    await clickButton(flaggedCell, 120, 600);
    await sleep(900);
    await caption(`Highlight every meeting that uses ${showcase.title}`);
    await clickButton(highlightButton, 120, 600);
    setSpeed(1);
    await sleep(3000);
    for (const name of otherTitles) {
      await caption(`Trace ${name} the same way`);
      await sleep(1500);
      setSpeed(2.3);
      await clickButton(cellFor(name), 120, 600);
      await sleep(900);
      await clickButton(highlightButton, 120, 600);
      setSpeed(1);
      await sleep(3000);
    }
    await caption('Switch to Kits to see when each kit is out');
    await sleep(1500);
    await clickButton(buttonNamed('Kits'), 120, 600);
    await sleep(1200);
    const featuredRow = buttonLabelled(`${featured.title}, ${featured.barcode}`);
    await clickButton(featuredRow, 120, 600);
    await sleep(600);
    await scrollUntil(featuredRow, 110, 170);
    await sleep(400);
    await caption('Bars run from pickup to return, with each meeting marked');
    await sleep(5000);
    await caption('');
    await sleep(400);

    await arrive(`${base}/club-schedule?serviceId=${serviceId}&clubId=${clubId}`, "document.body.innerText.includes('Share with club members') && document.body.innerText.includes('Export compact PDF')", { title: 'Share', text: 'Send each club its schedule, or a compact PDF', ms: 2000 });
    setSpeed(2.3);
    await caption('Staff share a link with the club’s members');
    await sleep(600);
    await clickButton(buttonNamed('Copy link'), 60, 500);
    await sleep(1200);
    await caption('Export a compact PDF to send to the club');
    await clickButton(buttonNamed('Export compact PDF'), 120, 700);
    const pdfPath = await waitForCompactPdf(downloadDir);
    const pdfPage = await rasterisePdfPage(pdfPath);
    await sleep(900);
    setSpeed(1);
    await evaluate(client, `window.__demo.pdf(${JSON.stringify(pdfPage)})`);
    await caption('One page with covers, dates and a calendar');
    await sleep(3000);
    await evaluate(client, 'window.__demo.pdf(null)');
    await sleep(900);
    setSpeed(2.3);
    await caption('');
    await sleep(400);

    setSpeed(1);
    await showCard('Try it yourself', 'bookclubparadise.app');
    await sleep(2000);
  } finally {
    await client.send('Page.stopScreencast').catch(() => undefined);
    await sleep(300);
  }
  encodeVideo(ffmpeg, 'promo', frameDir, timestamps, speeds);
}

// Frames arrive only when the page changes, so each frame is held for the time until the next one.
// Speed marks apply from a frame index onward, so a stop can play faster while the recording stays one continuous capture.
function encodeVideo(ffmpeg: string, name: string, frameDir: string, timestamps: number[], speeds: { from: number; speed: number }[] = []) {
  const files = fs.readdirSync(frameDir).sort();
  if (files.length < 2) throw new Error('The recording captured too few frames.');
  const lines = files.map((file, index) => {
    const speed = speeds.reduce((current, mark) => (mark.from <= index ? mark.speed : current), 1);
    const duration = index + 1 < files.length ? Math.max(0.02, (timestamps[index + 1] - timestamps[index]) / speed) : 1;
    return `file '${path.join(frameDir, file).replace(/\\/g, '/')}'\nduration ${duration.toFixed(3)}`;
  });
  lines.push(`file '${path.join(frameDir, files[files.length - 1]).replace(/\\/g, '/')}'`);
  const list = path.join(recordDir, 'frames.txt');
  fs.writeFileSync(list, `${lines.join('\n')}\n`);
  const raw = path.join(recordDir, 'raw.mp4');
  const run = (args: string[]) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  run(['-f', 'concat', '-safe', '0', '-i', list, '-r', '25', '-c:v', 'libx264', '-crf', '12', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', raw]);
  const media = path.join(root, 'public', 'media');
  fs.mkdirSync(media, { recursive: true });
  run(['-i', raw, '-an', '-r', '25', '-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-pix_fmt', 'yuv420p', path.join(media, `${name}.webm`)]);
  run(['-i', raw, '-an', '-r', '25', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(media, `${name}.mp4`)]);
  console.log(`Encoded public/media/${name}.webm and .mp4 from ${files.length} frames.`);
}

async function main() {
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
  const profile = path.join(work, 'profile');
  fs.rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(chromePath(), ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let client: Client | undefined;
  try {
    client = await connect();
    if (record) {
      if (record === 'share') await recordShare(client, shareShowcase!.clubId);
      else if (record === 'preferences') await recordPreferences(client, preferenceShowcase!);
      else if (record === 'promo') await recordPromo(client);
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
