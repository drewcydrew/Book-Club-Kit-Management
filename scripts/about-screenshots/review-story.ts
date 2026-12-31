/// <reference types="node" />
// Records a rehearsal of the App Review screen recording: one take, at the size of an iPad, in the order Apple asks for.
//
//   node --import tsx scripts/about-screenshots/review-story.ts [--fresh] [--skip-build] [--short] [--stills=<folder>]
//
// `--short` leaves out the staff tour, to try the other steps more quickly.
// It writes AppReview/draft-recording.mp4, and draft-recording.json with the time of each step. Apple needs the real one filmed on
// a device: AppReview/recording-guide.md has the same steps. Everything runs on this computer with made-up people (see
// demo-services.ts), including the stand-in for Firebase below, which holds the one account the take signs up and deletes.
import fs from 'node:fs';
import path from 'node:path';
import { answer as demoAnswer, forward, requireDemoCovers, startServices } from './demo-services';
import { base, buildExport, checkNetwork, connect, evaluate, launchChrome, reset, root, serve, sleep, temp, type Answer, type Client } from './harness';
import { control, createStage, last, option, pointerScript, type Stage } from './stage';

const outDir = path.join(root, 'AppReview');
const stillsDir = option('stills');
const person = { uid: 'review-account', name: 'Alex Morgan', email: 'alex@harbour.example', password: 'reading-2027' };
const joiner = 'Test Member';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
// Firebase Authentication for one account: sign-up, sign-in, the password check before deleting, and deletion.
function createFirebase() {
  let exists = false;
  let name = '';
  let signedInAt = 0;
  const token = () => `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ iss: 'https://securetoken.google.com/demo-book-club', aud: 'demo-book-club', sub: person.uid, user_id: person.uid, auth_time: signedInAt,
    iat: now(), exp: now() + 3600, name, email: person.email, email_verified: false, firebase: { identities: {}, sign_in_provider: 'password' } })}.`;
  const session = () => ({ localId: person.uid, email: person.email, displayName: name, idToken: token(), refreshToken: 'review-refresh', expiresIn: '3600' });
  const reply = (body: unknown, status = 200) => ({ status, type: 'application/json', body: Buffer.from(JSON.stringify(body)) });
  const refuse = (message: string) => reply({ error: { code: 400, message, errors: [{ message, domain: 'global', reason: 'invalid' }] } }, 400);
  const respond: Answer = async (url, request) => {
    if (url.hostname === 'securetoken.googleapis.com') return exists ? reply({ access_token: token(), id_token: token(), refresh_token: 'review-refresh', expires_in: '3600', token_type: 'Bearer', user_id: person.uid }) : refuse('USER_NOT_FOUND');
    if (url.hostname !== 'identitytoolkit.googleapis.com') return demoAnswer(url, request);
    const sent = JSON.parse(request.postData || '{}') as { email?: string; password?: string; displayName?: string };
    const action = url.pathname.split(':').at(-1);
    if (action === 'signUp') { exists = true; signedInAt = now(); return reply(session()); }
    if (action === 'signInWithPassword') {
      if (!exists || sent.email !== person.email || sent.password !== person.password) return refuse('INVALID_LOGIN_CREDENTIALS');
      signedInAt = now();
      return reply({ ...session(), registered: true });
    }
    if (action === 'update') { name = sent.displayName ?? name; return reply({ ...session(), providerUserInfo: [] }); }
    if (action === 'lookup') return exists ? reply({ users: [{ localId: person.uid, email: person.email, displayName: name, emailVerified: false, validSince: '1700000000', lastLoginAt: String(Date.now()), createdAt: String(Date.now()),
      providerUserInfo: [{ providerId: 'password', rawId: person.email, email: person.email, federatedId: person.email }] }] }) : refuse('USER_NOT_FOUND');
    if (action === 'sendOobCode') return reply({ email: person.email });
    if (action === 'delete') { exists = false; return reply({ kind: 'identitytoolkit#DeleteAccountResponse' }); }
    return null;
  };
  return { respond, deleted: () => !exists };
}

const says = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const labelled = (pattern: RegExp) => `[...document.querySelectorAll('[role=button]')].find((item) => ${pattern}.test(item.getAttribute('aria-label') || '') && item.getBoundingClientRect().width)`;
// Links start with this server's address, so the recording shows the real one from the moment they appear.
const addressScript = `new MutationObserver(() => { const walker = document.createTreeWalker(document.body || document, NodeFilter.SHOW_TEXT); while (walker.nextNode()) { const node = walker.currentNode; if (node.data.includes(${JSON.stringify(base)})) node.data = node.data.replace(${JSON.stringify(base)}, 'https://bookclubparadise.app'); } }).observe(document, { childList: true, subtree: true, characterData: true })`;

async function record({ client, useView, go, start, stop, moveTo, scrollBy, mark, tap, shows, run, boxOf }: Stage) {
  // Brings something into the middle of whatever scrolls it, as a finger would, then taps it.
  const reach = async (match: string | RegExp, options: { finder?: string; as?: string; wait?: number } = {}) => {
    const finder = options.finder ?? control(match);
    await shows(finder, String(match));
    const box = (await boxOf(finder))!;
    if (box.top < 90 || box.top + box.height > 1290) {
      await scrollBy(box.top - 640, 800);
      const after = (await boxOf(finder))!;
      if (after.top < 0 || after.top > 1340) await run(`(${finder}).scrollIntoView({ block: 'center', behavior: 'smooth' }); true`).then(() => sleep(700));
    }
    await tap(match, { ...options, finder });
  };
  const type = async (field: string, text: string) => {
    await reach(field, { finder: last(field), wait: 250 });
    for (const letter of text) { await client.send('Input.insertText', { text: letter }); await sleep(45); }
    await sleep(250);
  };
  const page = (name: string) => tap(name, { finder: `[...document.querySelectorAll('[role=menuitem],[role=link],a')].find((item) => item.innerText.trim() === ${JSON.stringify(name)} && item.getBoundingClientRect().left < 180)`, wait: 1500 });
  const account = async () => { await tap('Account settings', { wait: 1100 }); await moveTo(850, 700, 400); };
  // The cross, not the dimmed page behind the panel, which is also a button called Close and would leave the tap on the panel.
  const closePanel = () => tap('Close', { finder: `[...document.querySelectorAll('[role=button]')].filter((item) => /^Close/.test(item.getAttribute('aria-label') || '') && item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().width < 80).at(-1)`, wait: 900 });

  // 3. Staff: votes, a clash, publishing, lending.
  async function staffTour() {
    await page('Preferences');
    await shows(says('Title demand'), 'the votes');
    await mark('compareVotes');
    await moveTo(650, 700, 600);
    await scrollBy(400, 1200);
    await scrollBy(-400, 900);
    await sleep(700);
    await page('Schedule');
    await shows(says('Harbour Readers'), 'the schedule');
    await mark('schedule');
    await sleep(1500);
    await tap(/^Conflicts/, { as: 'conflicts', wait: 1400 });
    await tap(/^Hear me roar: /, { as: 'conflict', wait: 1800 });
    // The panel covers the grid at this width, so it is closed before going on.
    await closePanel();
    await moveTo(650, 520, 400);
    await scrollBy(0, 700, 260);
    await tap('flagged meeting', { finder: labelled(/^Harbour Readers, Hear me roar/), as: 'meeting', wait: 1600 });
    await tap(/^Edit meeting/, { wait: 1200 });
    await tap('Choose a title and kit', { as: 'chooseBook', wait: 1500 });
    const better = 'Everyone on this train is a suspect';
    await reach(better, { finder: last(new RegExp(`^${better}`)), wait: 1300 });
    await reach('its kit', { finder: last(/HBR-\d+/), wait: 1200 });
    await reach('Save selection', { as: 'clashFixed', wait: 1500 });
    // The meeting editor, then the meeting's details beneath it.
    await closePanel();
    await closePanel();
    // Publishing waits for the draft to be saved.
    await shows(says('Draft · saved'), 'the draft to be saved');
    await sleep(900);
    await tap('Publish changes', { as: 'publish', wait: 0 });
    await shows(says('Members now see'), 'published');
    await mark('published');
    await sleep(1800);
    await page('Circulation');
    await shows(says('HBR-'), 'the kits');
    await mark('circulation');
    await sleep(900);
    await reach(/, Available$/, { as: 'openKit', wait: 1300 });
    await reach('Pick up', { as: 'pickUp', wait: 1800 });
    await closePanel();
  }

  await useView('tablet');
  await go('/', control('Explore a demo library'));
  await start(process.argv.includes('--short') ? 'draft-short' : 'draft-recording');
  await mark('launch');
  await sleep(1800);

  // 1. Create an account.
  await reach('Create an account', { as: 'createAccount', wait: 800 });
  await type('Your name', person.name);
  await type('Email', person.email);
  await type('Password', person.password);
  await reach('Create account', { as: 'accountSubmitted', wait: 0 });
  await shows(says('Set up your library'), 'the new account');
  await mark('accountCreated');
  await sleep(1800);

  // 2. The demo library.
  await reach('Explore a demo library', { as: 'openDemo', wait: 0 });
  await shows(says('Things to try'), 'the demo');
  await mark('demoHome');
  await sleep(2200);

  if (!process.argv.includes('--short')) await staffTour();

  // 4. A club's code, then joining with it as a member.
  await page('Clubs');
  await reach('Harbour Readers', { finder: last(/^Harbour Readers/), as: 'openClub', wait: 1200 });
  await shows(control('Copy code for Harbour Readers'), 'the club code');
  const code = await run<string>("document.body.innerText.match(/\\b[A-Z0-9]{5}-[A-Z0-9]{5}\\b/)[0]");
  await mark('clubCode');
  await sleep(2200);
  await closePanel();
  await account();
  await reach('Sign out', { as: 'signOut', wait: 0 });
  await shows(says('I have a code'), 'the welcome page');
  await sleep(1300);
  await type('Code', code);
  await reach('Continue', { as: 'useCode', wait: 0 });
  await shows(says('Is your name here?'), 'the club');
  await mark('joinPage');
  await sleep(1500);
  await type('If not, add your name', joiner);
  // The report option, where members first see each other's names.
  await moveTo(650, 900, 500);
  await mark('reportOnJoin');
  await sleep(1800);
  await reach('Join Harbour Readers', { as: 'join', wait: 0 });

  // 5. Member: Home, rank books, then the schedule.
  await shows(says(`Welcome, ${joiner}`), 'the member home page');
  await mark('memberHome');
  await sleep(1800);
  await page('Preferences');
  await shows(control(/^Add /), 'the books to rank');
  await mark('memberVoting');
  await sleep(1300);
  // Titles are shuffled for each member, so take whichever comes first.
  for (let count = 1; count <= 3; count++) {
    await reach(/^Add (?!titles)/, { wait: 300 });
    await shows(says(`Your ranking (${count})`), 'the book in the ranking');
    await sleep(600);
  }
  await shows(says('Saved'), 'the vote to be saved');
  await mark('voted');
  await sleep(1500);
  await page('Schedule');
  await mark('memberSchedule');
  await moveTo(650, 800, 500);
  await sleep(1500);
  await scrollBy(500, 1300);
  await sleep(800);

  // 6. Reporting.
  await account();
  await run(`(${last('Report a concern')}).scrollIntoView({ block: 'center', behavior: 'smooth' }); true`);
  await sleep(900);
  await mark('report');
  const reportButton = (await boxOf(last('Report a concern')))!;
  await moveTo(reportButton.left + reportButton.width / 2, reportButton.top + reportButton.height / 2, 700);
  await sleep(2600);
  await run(`(${control('Sign out')}).scrollIntoView({ block: 'center', behavior: 'smooth' }); true`);
  await sleep(800);
  await reach('Sign out', { wait: 0 });

  // 7. Staff sign in again and block that member.
  await shows(says('I have a code'), 'the welcome page');
  await sleep(1000);
  await type('Email', person.email);
  await type('Password', person.password);
  await reach('Sign in', { finder: last('Sign in'), as: 'signIn', wait: 0 });
  await shows(says('Things to try'), 'the demo');
  await mark('signedIn');
  await sleep(1200);
  await page('Admin');
  await reach(/^Person/, { wait: 900 });
  await type(await run<string>("[...document.querySelectorAll('input')].find((item) => /search/i.test((item.getAttribute('aria-label') || '') + item.placeholder)).getAttribute('aria-label')"), joiner);
  await tap(joiner, { finder: last(new RegExp(`^${joiner}`)), wait: 1000 });
  await reach('Remove and block', { as: 'block', wait: 1000 });
  await mark('blockConfirm');
  await sleep(2600);
  await reach('Confirm remove and block', { wait: 0 });
  await shows(says('was removed and blocked'), 'the block');
  await run(`[...document.querySelectorAll('body *')].filter((item) => /was removed and blocked/.test(item.innerText || '')).at(-1).scrollIntoView({ block: 'center', behavior: 'smooth' }); true`);
  await mark('blocked');
  await sleep(2600);

  // 8. Delete the account.
  await account();
  await reach('Delete account', { as: 'deleteAccount', wait: 0 });
  await shows(says('Will be deleted'), 'what goes');
  await mark('deleteReview');
  await sleep(2200);
  await type('Your password', person.password);
  await type('Type DELETE to confirm', 'DELETE');
  await reach('Permanently delete account', { as: 'deleteConfirm', wait: 0 });
  await shows(says('Your account has been deleted.'), 'the account to go');
  await mark('deleted');
  await sleep(3000);
  await stop();
}

async function main() {
  requireDemoCovers();
  if (!process.argv.includes('--skip-build')) buildExport();
  fs.mkdirSync(outDir, { recursive: true });
  const frameRoot = path.join(temp, 'review-frames');
  const services = await startServices({ fresh: process.argv.includes('--fresh') });
  const server = await serve(forward);
  const chrome = launchChrome('review-profile', ['--use-angle=d3d11', '--enable-gpu-rasterization']);
  let client: Client | undefined;
  try {
    await services.restore('start');
    const firebase = createFirebase();
    client = await connect(firebase.respond);
    await reset(client, false);
    await evaluate(client, "localStorage.removeItem('selected-library-service'); true");
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: `${pointerScript};${addressScript}` });
    await record(createStage(client, { frameRoot, sourceDir: outDir, stillsDir }));
    checkNetwork(client);
    if (!firebase.deleted()) throw new Error('The sign-in was not deleted.');
  } catch (error) {
    // What was on screen, to see why a step could not go on.
    if (client) {
      console.error(await evaluate<string[]>(client, "[...document.querySelectorAll('[role=button],[role=menuitem],[role=tab],[role=radio],[role=link],input')].filter((item) => item.getBoundingClientRect().width).map((item) => item.getAttribute('aria-label') || item.innerText.trim())").then((names) => names.join(' | ').slice(0, 3000), () => ''));
      const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }).catch(() => null) as { data: string } | null;
      if (shot && stillsDir) { fs.mkdirSync(stillsDir, { recursive: true }); fs.writeFileSync(path.join(stillsDir, 'failed.jpg'), Buffer.from(shot.data, 'base64')); }
    }
    throw error;
  } finally {
    client?.close();
    chrome.kill();
    server.closeAllConnections();
    server.close();
    await services.stop();
    fs.rmSync(frameRoot, { recursive: true, force: true });
  }
}

main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
