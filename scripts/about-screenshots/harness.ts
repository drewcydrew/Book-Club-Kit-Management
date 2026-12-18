/// <reference types="node" />
// What every recording of the app shares: the fixture server, Chrome, a signed-in session, and a visible mouse.
// capture.ts takes the About page's media with it, and story.ts records the promo's footage.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Ballot } from '../../src/domain/model';
import { admin, clubSchedule, discussionNotesFor, serviceId, services, snapshot, viewFor, type Built } from './fixtures';

export const root = path.resolve(__dirname, '..', '..');
export const work = path.join(root, '.expo', 'about-screenshots');
// Builds, browser profiles and recording frames are created and deleted in bulk, so they stay outside the project:
// a running Expo server watches the project folder and falls far behind on the deletions.
export const temp = path.join(os.tmpdir(), 'book-club-about-screenshots');
export const dist = path.join(temp, 'dist');
export const port = 8098;
export const debugPort = 9333;
export const base = `http://127.0.0.1:${port}`;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const firebase = { apiKey: 'fixture-api-key', appName: 'book-club' };
export const coverDir = path.join(work, 'covers');
export const coverHost = 'covers.harbour.example';
export const unhandled = new Set<string>();
export const missingCovers = new Set<string>();
export const mutations: string[] = [];

export function buildExport() {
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

export const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.png': 'image/png',
  '.ttf': 'font/ttf', '.json': 'application/json', '.webp': 'image/webp', '.pdf': 'application/pdf',
};

export function json(response: http.ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
}

// A member's edits need to show in the app, so a recording that makes some keeps them in memory.
// Nothing is sent anywhere.
export function saveDemoBallot(built: Built, request: http.IncomingMessage, response: http.ServerResponse, [cycleId, clubId, personId]: string[]) {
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

// Answers a write and returns true, or returns false to have it rejected.
export type WriteHandler = (request: http.IncomingMessage, response: http.ServerResponse, pathname: string) => boolean;

// The app's API over fixture data. Every write is rejected unless `write` takes it; `draft` is the plan's working draft.
export function createApi(built: Built, { write, draft }: { write?: WriteHandler; draft?: () => unknown } = {}) {
  return function handleApi(request: http.IncomingMessage, response: http.ServerResponse, pathname: string) {
    if (request.method !== 'GET' && write?.(request, response, pathname)) return undefined;
    if (request.method === 'POST' && /^\/api\/clubs\/[^/]+\/access-code$/.test(pathname)) return json(response, 200, { code: 'READ5-B00KS' });
    if (request.method !== 'GET') {
      mutations.push(`${request.method} ${pathname}`);
      return json(response, 405, { error: 'Read-only fixture server.' });
    }
    const parts = pathname.split('/').filter(Boolean);
    if (pathname === '/api/library-services') return json(response, 200, services);
    if (pathname === '/api/session') return json(response, 200, admin);
    if (pathname === '/api/users') return json(response, 200, built.shared.people);
    if (parts[1] === 'users' && parts[3] === 'views') return json(response, 200, viewFor(built, decodeURIComponent(parts[2])));
    if (pathname === '/api/club-schedules') return json(response, 200, built.shared.clubs.map((club) => ({ id: club.id, name: club.name, branch: club.branch })));
    if (parts[1] === 'club-schedules' && parts[2]) {
      const schedule = clubSchedule(built, decodeURIComponent(parts[2]));
      return schedule ? json(response, 200, schedule) : json(response, 404, { error: 'Club not found.' });
    }
    if (parts[1] === 'covers') return json(response, 200, { imageUrl: null });
    // Without a working draft, staff see the published schedule.
    if (parts[1] === 'cycles' && parts[3] === 'draft' && parts.length === 4) return json(response, 200, draft?.() ?? null);
    if (parts[1] === 'titles' && parts[3] === 'discussion-notes') {
      const notes = discussionNotesFor(decodeURIComponent(parts[2]));
      return notes === null ? json(response, 404, { error: 'Title not found.' }) : json(response, 200, { notes, revision: 1 });
    }
    unhandled.add(`GET ${request.url}`);
    return json(response, 404, { error: 'Not available in the fixture server.' });
  }
}

// `missing` names files to answer with a 404, as if the app couldn't load them.
export function serve(handleApi: ReturnType<typeof createApi>, missing?: RegExp): Promise<http.Server> {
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
    if (missing?.test(pathname)) { response.writeHead(404).end(); return; }
    let file = path.resolve(dist, `.${pathname}`);
    if (file !== dist && !file.startsWith(dist + path.sep)) { response.writeHead(403).end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(dist, 'index.html');
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

export function chromePath(): string {
  const found = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Chrome or Edge is required to capture screenshots.');
  return found;
}

export type Pending = { resolve: (value: Record<string, unknown>) => void; reject: (reason: Error) => void };
export type ScreencastFrame = { data: string; metadata: { timestamp?: number }; sessionId: number };

// A recording's own answer to a request for another host, or null to have it handled as usual.
export type Answer = (url: URL, request: { method: string; headers: Record<string, string>; postData?: string }) => Promise<{ status: number; type: string; body: Buffer } | null>;

export async function connect(answer?: Answer) {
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
  socket.addEventListener('message', async (event) => {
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
    const { requestId, request } = message.params as { requestId: string; request: { url: string; method: string; headers: Record<string, string>; postData?: string } };
    const url = new URL(request.url);
    if (url.origin === base || url.protocol === 'data:') { send('Fetch.continueRequest', { requestId }).catch(() => undefined); return; }
    const headers = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }];
    const own = request.method === 'OPTIONS' ? null : await answer?.(url, request).catch(() => null);
    if (own) {
      send('Fetch.fulfillRequest', { requestId, responseCode: own.status, responseHeaders: [...headers, { name: 'Content-Type', value: own.type }], body: own.body.toString('base64') }).catch(() => undefined);
      return;
    }
    if (answer && request.method === 'OPTIONS') { send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: headers }).catch(() => undefined); return; }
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

export type Client = Awaited<ReturnType<typeof connect>>;

export async function evaluate<T>(client: Client, expression: string): Promise<T> {
  const result = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }) as { result: { value: T }; exceptionDetails?: { exception?: { description?: string } } };
  if (result.exceptionDetails) throw new Error(`${expression}: ${result.exceptionDetails.exception?.description}`);
  return result.result.value;
}

export async function waitFor(client: Client, expression: string, label: string) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await evaluate<boolean>(client, expression).catch(() => false)) return;
    await sleep(100);
  }
  const text = await evaluate<string>(client, 'document.body.innerText').catch(() => '');
  throw new Error(`Timed out waiting for ${label}. Page text: ${text.slice(0, 400)}`);
}

// `serviceId` and `personId` in an address name who to open it as. The app itself only knows members by a session from
// a club code, so one is made up here and the two are dropped. It is ignored while an administrator is signed in.
export async function open(client: Client, url: string) {
  const target = new URL(url);
  const personId = target.searchParams.get('personId');
  target.searchParams.delete('serviceId');
  target.searchParams.delete('personId');
  if (personId) {
    const session = JSON.stringify({ token: 'fixture-member', service: services[0], person: { id: personId, name: 'Member', role: 'member', revision: 1 } });
    await evaluate(client, `localStorage.setItem('member-session', ${JSON.stringify(session)})`);
  }
  await client.send('Page.navigate', { url: target.href });
  await waitFor(client, "document.readyState === 'complete'", 'page load');
}

export function fakeJwt() {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: 'fixture-admin', exp: Math.floor(Date.now() / 1000) + 315360000 })}.fixture`;
}

// A fabricated persisted Firebase session lets the app treat the capture browser as a signed-in administrator.
export async function signInAsAdmin(client: Client) {
  const user = {
    uid: 'fixture-admin', email: 'admin@harbour.example', emailVerified: true, displayName: admin.name, isAnonymous: false, photoURL: null, phoneNumber: null, tenantId: null,
    providerData: [{ providerId: 'password', uid: 'admin@harbour.example', displayName: admin.name, email: 'admin@harbour.example', phoneNumber: null, photoURL: null }],
    stsTokenManager: { refreshToken: 'fixture-refresh', accessToken: fakeJwt(), expirationTime: Date.now() + 315360000000 },
    createdAt: '1700000000000', lastLoginAt: '1700000000000', apiKey: firebase.apiKey, appName: firebase.appName,
  };
  await evaluate(client, `localStorage.setItem('firebase:authUser:${firebase.apiKey}:${firebase.appName}', ${JSON.stringify(JSON.stringify(user))})`);
}

// Forgets the session and everything else the app stored, without leaving the page.
export async function signOut(client: Client) {
  await evaluate(client, 'localStorage.clear(); sessionStorage.clear(); true');
  // Firebase moves a persisted session into IndexedDB, so that must be cleared too or it leaks into later shots.
  await evaluate(client, "new Promise((resolve) => { const request = indexedDB.deleteDatabase('firebaseLocalStorageDb'); request.onsuccess = request.onerror = request.onblocked = () => resolve(true); })");
}

export async function reset(client: Client, signedIn: boolean) {
  await open(client, `${base}/about`);
  await signOut(client);
  await evaluate(client, `localStorage.setItem('selected-library-service', '${serviceId}')`);
  if (signedIn) await signInAsAdmin(client);
}

export type Box = { top: number; left: number; width: number; height: number };
export const buttonNamed = (text: string) => `[...document.querySelectorAll('[role=button]')].find((button) => button.innerText.trim() === ${JSON.stringify(text)})`;
// Web labels carry a trailing state hint such as ", activate for ascending", which is not part of the name.
export const buttonLabelled = (label: string) => `[...document.querySelectorAll('[role=button]')].find((button) => (button.getAttribute('aria-label') || button.innerText.trim()).replace(/, activate for \\w+$/, '') === ${JSON.stringify(label)})`;

// Cursor, click, scroll and caption helpers shared by the recordings. The real app runs under real mouse input;
// only the cursor and captions are drawn on top.
// With onCaption, captions are not drawn: each one is reported with its wall-clock time, to become a callout in the edit.
export function createRecorder(client: Client, onClick?: (x: number, y: number) => void, onCaption?: (at: number, text: string) => void) {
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

export function requireFfmpeg() {
  const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
  try { execFileSync(ffmpeg, ['-version'], { stdio: 'ignore' }); }
  catch { throw new Error('ffmpeg is required to encode the video. Install it, or set FFMPEG to its path.'); }
  return ffmpeg;
}

// Frames arrive only when the page changes, so each one is kept with its timestamp for encodeVideo to hold it for the right time.
export function captureFrames(client: Client, frameDir: string) {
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
export async function waitForCompactPdf(downloadDir: string, seen = new Set<string>()) {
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

export async function rasterisePdfPng(pdfPath: string, scale: number, pageNumber = 1): Promise<Buffer> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = await import('@napi-rs/canvas');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), useSystemFonts: true, isEvalSupported: false }).promise;
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvasContext: canvas.getContext('2d') as never, viewport }).promise;
  return canvas.toBuffer('image/png');
}

// Real covers come from the local cache, so every one must be there before a recording starts.
export function requireCovers() {
  const uncached = snapshot.filter((item) => !fs.existsSync(path.join(coverDir, `${item.isbn}.jpg`)));
  if (uncached.length) throw new Error(`${uncached.length} covers are not cached. Run: node --import tsx scripts/about-screenshots/snapshot.ts`);
}

export function launchChrome(profileName: string, args: string[] = ['--disable-gpu']) {
  const profile = path.join(temp, profileName);
  fs.rmSync(profile, { recursive: true, force: true });
  return spawn(chromePath(), ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', ...args, '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
}

// Fails the run if the page wrote, missed a cover or reached another host.
export function checkNetwork(client: Client) {
  if (mutations.length) throw new Error(`The app attempted to change data: ${mutations.join(', ')}`);
  if (missingCovers.size) throw new Error(`Covers were requested but not cached: ${[...missingCovers].join(', ')}`);
  // Real covers must come from the local cache, so any request to another host means something is wrong.
  if (client.blocked.size) throw new Error(`The page tried to reach external hosts: ${[...client.blocked].join(', ')}`);
  if (unhandled.size) console.warn(`Unhandled fixture requests: ${[...unhandled].join(', ')}`);
}
