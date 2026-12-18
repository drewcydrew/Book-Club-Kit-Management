/// <reference types="node" />
// Records the footage for the promo in PromotionalVideo-demo/: the demo library a new visitor can open, on the real app and API.
//
//   node --import tsx scripts/about-screenshots/demo-story.ts --fresh [--skip-build] [--stills=<folder>]     every take
//   node --import tsx scripts/about-screenshots/demo-story.ts --take=clash --skip-build                       one take again
//
// Takes follow on from each other: the vote cast in one is there in the next. The library is saved after each, so one can be
// recorded again on its own, but only on the same day, because the demo is dated from the day it is made.
// Everything runs on this computer (see demo-services.ts). See story.ts for what a take writes.
import fs from 'node:fs';
import path from 'node:path';
import { answer, forward, requireDemoCovers, staffSession, startServices } from './demo-services';
import { base, buildExport, checkNetwork, connect, evaluate, launchChrome, rasterisePdfPng, reset, root, serve, sleep, temp, type Client } from './harness';
import { control, createStage, last, option, pointerScript, type Stage } from './stage';

const sourceDir = path.join(root, 'PromotionalVideo-demo', 'source');
const address = 'https://bookclubparadise.app';
const stillsDir = option('stills');
const downloads = path.join(temp, 'demo-downloads');

const says = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const labelled = (pattern: RegExp) => `[...document.querySelectorAll('[role=button]')].find((item) => ${pattern}.test(item.getAttribute('aria-label') || '') && item.getBoundingClientRect().width)`;
const gridReady = says('Harbour Readers');
// Links start with this server's address, so the recording shows the real one.
const showAddress = `(() => { const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walker.nextNode()) { const node = walker.currentNode; if (node.data.includes(${JSON.stringify(base)})) node.data = node.data.replace(${JSON.stringify(base)}, ${JSON.stringify(address)}); } return true; })()`;

type Services = Awaited<ReturnType<typeof startServices>>;
type Take = { name: string; signedIn: boolean; record: (stage: Stage, services: Services) => Promise<void> };

const takes: Take[] = [
  // A visitor opens the demo without an account.
  { name: 'welcome', signedIn: false,
    async record({ useView, go, start, stop, moveTo, mark, tap, shows }) {
      await useView('desk');
      await go('/', control('Explore a demo library'));
      await start('welcome');
      await mark('page');
      await moveTo(700, 330, 700);
      await tap('Explore a demo library', { as: 'open', wait: 0 });
      await shows(says('Things to try'), 'the demo');
      await mark('home');
      await sleep(900);
      await moveTo(760, 330, 700);
      await moveTo(1200, 330, 800);
      await moveTo(760, 460, 800);
      await mark('tour');
      await sleep(1500);
      await stop();
    } },
  // A member who hasn't voted yet: read about a book, add three, and put a favourite first.
  { name: 'choose', signedIn: true,
    async record({ useView, go, start, stop, moveTo, scrollBy, scrollTo, mark, tap, boxOf, shows }) {
      await useView('phone');
      await go('/', says('Things to try'));
      await start('choose');
      await mark('home');
      await tap(/^Viewing as/, { as: 'as', wait: 900 });
      const person = last(/^Jonas Voss/);
      await shows(person, 'the list of members');
      await moveTo(207, 560, 400);
      await scrollTo(person, 420, 1000);
      await tap('Jonas Voss', { finder: person, as: 'person', wait: 1500 });
      await mark('member');
      await tap('Preferences', { finder: last('Preferences'), as: 'preferences', wait: 1500 });
      await mark('browse');
      let count = 0;
      const add = async (title: string) => {
        await scrollTo(control(`Add ${title}`), 440, 700);
        await tap(`Add ${title}`, { as: `add${++count}`, wait: 300 });
        await shows(control(`Ranking (${count})`), `${title} in the ranking`);
        await sleep(500);
      };
      await add('The bookbinder of Jericho');
      await moveTo(207, 600, 400);
      await mark('browsing');
      await scrollBy(600, 1100);
      const near = 'The midnight estate';
      await scrollTo(control(`Show details for ${near}`), 420, 1200);
      await tap(`Show details for ${near}`, { as: 'details', wait: 1100 });
      await moveTo(207, 560, 300);
      const description = "[...document.querySelectorAll('h3')].find((item) => /^description$/i.test(item.innerText.trim()))";
      if (await boxOf(description)) await scrollTo(description, 420, 900);
      await mark('synopsis');
      await sleep(1500);
      await scrollBy(-900, 600);
      await tap('Close details', { as: 'closed', wait: 700 });
      await add('The Midnight Library');
      await add(near);
      await tap(/^Ranking \(/, { as: 'ranking', wait: 800 });
      await moveTo(207, 560, 300);
      await scrollTo(control(`Move ${near} earlier`), 620, 500);
      await tap(`Move ${near} earlier`, { as: 'up1', ms: 500, wait: 800 });
      await scrollTo(control(`Move ${near} earlier`), 440, 500);
      await tap(`Move ${near} earlier`, { as: 'up2', ms: 400, wait: 800 });
      await moveTo(370, 760, 400);
      await scrollBy(-400, 500);
      await mark('moved');
      await shows(says('Saved'), 'the vote to be saved');
      await mark('saved');
      await sleep(1600);
      await stop();
    } },
  // Staff see who has voted, what each club wants, and what several clubs want.
  { name: 'compare', signedIn: true,
    async record({ useView, go, start, stop, moveTo, scrollBy, mark, tap }) {
      await useView('desk');
      await go('/preferences', says('Title demand'));
      await start('compare');
      await mark('grid');
      await moveTo(900, 480, 800);
      await moveTo(1300, 560, 900);
      await scrollBy(400, 1100);
      await scrollBy(-400, 900);
      await tap('Harbour Readers. Club actions', { as: 'menu', wait: 600 });
      await tap(/^Sort titles by its ranking/, { as: 'sort', wait: 1500 });
      await mark('sorted');
      await sleep(900);
      await tap('Title demand', { as: 'demand', wait: 900 });
      await moveTo(1420, 560, 600);
      await mark('demandOpen');
      await sleep(1600);
      await tap(/^Progress/, { as: 'progress', wait: 1100 });
      await mark('voted');
      await moveTo(900, 480, 900);
      await sleep(2200);
      await stop();
    } },
  // Next year's empty plan fills from the votes, and each choice can be explained.
  { name: 'generate', signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap, shows, until }) {
      await useView('desk');
      await go('/schedule?plan=voting', gridReady);
      await start('generate');
      await mark('empty');
      await moveTo(1000, 500, 900);
      await sleep(500);
      await tap('Generate schedule', { as: 'open', wait: 1000 });
      await tap(/^Prioritise utilisation/, { as: 'kits', wait: 900 });
      await tap(/^Prioritise clubs/, { as: 'clubs', wait: 900 });
      await tap('Generate', { finder: last('Generate'), as: 'press', wait: 900 });
      await tap('Confirm regenerate', { as: 'confirm', wait: 0 });
      await shows(control(/^Activate plan$/), 'a generated schedule');
      await mark('filled');
      await until('[...document.images].every((image) => image.complete && image.naturalWidth)', 'covers');
      await mark('covers');
      await sleep(900);
      await tap(/^Close/, { finder: last(/^Close/), as: 'close', wait: 900 });
      await moveTo(700, 420, 700);
      await mark('tour');
      await moveTo(300, 400, 900);
      await mark('fairness');
      await sleep(2200);
      await tap('a meeting', { finder: labelled(/^Harbour Readers, (?!.*Not assigned)/), as: 'meeting', wait: 900 });
      await mark('details');
      await sleep(2800);
      await stop();
    } },
  // The current plan's clash: see it, understand it, choose another book.
  { name: 'clash', signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap }) {
      await useView('desk');
      await go('/schedule', gridReady);
      await start('clash');
      await mark('grid');
      await moveTo(900, 480, 600);
      await tap(/^Conflicts/, { as: 'open', wait: 1100 });
      await tap(/^Hear me roar: /, { as: 'conflict', wait: 1600 });
      await mark('why');
      await sleep(1600);
      await tap('flagged meeting', { finder: labelled(/^Harbour Readers, Hear me roar/), as: 'meeting', wait: 1300 });
      await mark('explained');
      await sleep(1500);
      await tap(/^Edit meeting/, { as: 'edit', wait: 1100 });
      await tap('Choose a title and kit', { as: 'pick', wait: 1300 });
      await mark('options');
      await sleep(1500);
      const better = 'Everyone on this train is a suspect';
      await tap(better, { finder: last(new RegExp(`^${better}`)), as: 'book', wait: 1200 });
      await mark('kits');
      await tap('its kit', { finder: last(/HBR-\d+/), as: 'kit', wait: 1100 });
      await tap('Save selection', { as: 'save', wait: 1300 });
      await mark('saved');
      await tap(/^Close/, { as: 'shut', finder: last(/^Close/), wait: 900 });
      await tap(/^Conflicts/, { as: 'none', wait: 1300 });
      await mark('clear');
      await sleep(1600);
      await stop();
    } },
  // Publish the fix, then send one club its code.
  { name: 'share', signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap, run, shows }) {
      await useView('desk');
      await go('/schedule', gridReady);
      await start('share');
      await mark('draft');
      await moveTo(1100, 360, 600);
      await tap('Publish changes', { as: 'publish', wait: 0 });
      await shows(says('Members now see'), 'published');
      await mark('published');
      await sleep(2300);
      await tap('Actions for Harbour Readers', { as: 'menu', wait: 800 });
      await tap(/^Share with members/, { as: 'choose', wait: 0 });
      await shows(says(`${base}/join`), 'the club’s link');
      await run(showAddress);
      await mark('panel');
      await sleep(1500);
      await tap(/^Copy link/, { as: 'copy', wait: 1800 });
      await stop();
    } },
  // A member follows the link on their own phone and sees their club's year.
  { name: 'join', signedIn: false,
    async record({ useView, go, start, stop, moveTo, scrollBy, mark, tap, shows }, { clubCode }) {
      await useView('phone');
      await go(`/join?code=${clubCode('Harbour Readers')}`, control('Priya Nair'));
      await start('join');
      await mark('names');
      await moveTo(207, 560, 500);
      await sleep(700);
      await tap('Priya Nair', { as: 'name', wait: 1800 });
      await mark('in');
      await tap('Schedule', { finder: last('Schedule'), as: 'schedule', wait: 1500 });
      await shows(says('Overview'), 'the schedule');
      await tap(/^Overview/, { as: 'overview', wait: 1300 });
      await moveTo(207, 620, 400);
      await scrollBy(900, 2400);
      await mark('year');
      await scrollBy(-900, 1000);
      await tap(/^Books/, { as: 'books', wait: 1500 });
      await moveTo(207, 620, 400);
      await scrollBy(500, 1400);
      await stop();
    } },
  // A printed page for every club.
  { name: 'handouts', signedIn: true,
    async record({ client, useView, go, start, stop, moveTo, mark, tap, shows }) {
      fs.rmSync(downloads, { recursive: true, force: true });
      fs.mkdirSync(downloads, { recursive: true });
      await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      await useView('desk');
      await go('/schedule', gridReady);
      await start('handouts');
      await mark('grid');
      await moveTo(1100, 420, 600);
      await tap('Schedule actions', { as: 'menu', wait: 800 });
      await tap(/^Export and handouts/, { as: 'export', wait: 1200 });
      await mark('panel');
      await tap('Compact layout', { as: 'compact', wait: 800 });
      await tap('Combined PDF', { as: 'make', wait: 0 });
      await shows(says('handouts prepared'), 'the handouts');
      await mark('made');
      await sleep(1500);
      await stop();
      await savePages('compact');
      await tap('Overview layout', { wait: 300 });
      await tap('Combined PDF', { wait: 0 });
      await savePages('overview');
    } },
  // Once it's running: every date, every kit.
  { name: 'calendar', signedIn: true,
    async record({ useView, go, start, stop, moveTo, scrollTo, mark, tap }) {
      await useView('desk');
      await go('/schedule', gridReady);
      await start('calendar');
      await mark('grid');
      await moveTo(800, 460, 500);
      await tap('Meetings', { as: 'meetings', wait: 1300 });
      await mark('months');
      await moveTo(800, 600, 600);
      await sleep(900);
      await tap('a day', { finder: labelled(/^January \d+, 2027, Meeting/), as: 'day', wait: 1800 });
      await mark('dayOpen');
      await sleep(900);
      await tap(/^Close/, { finder: last(/^Close/), as: 'shut', wait: 800 });
      await tap('Kits', { as: 'kits', wait: 1400 });
      await mark('list');
      await moveTo(800, 520, 600);
      const row = control(/^Everyone on this train is a suspect, HBR-007/);
      await scrollTo(row, 420, 900);
      await tap('a kit', { finder: row, as: 'kit', wait: 900 });
      await scrollTo(row, 200, 800);
      await mark('loans');
      await moveTo(900, 640, 700);
      await sleep(2600);
      await stop();
    } },
];

// The handouts download as one PDF with a page for each club. Each page is kept as a picture.
async function savePages(layout: 'compact' | 'overview') {
  const wanted = (name: string) => name.endsWith('.pdf') && name.includes('-compact') === (layout === 'compact');
  let file: string | undefined;
  for (let attempt = 0; attempt < 600 && !file; attempt++) { file = fs.readdirSync(downloads).find(wanted); if (!file) await sleep(100); }
  if (!file) throw new Error(`The ${layout} handouts did not download.`);
  const folder = path.join(sourceDir, 'pages');
  fs.mkdirSync(folder, { recursive: true });
  for (let page = 1; page <= 5; page++) fs.writeFileSync(path.join(folder, `${layout}-${page}.png`), await rasterisePdfPng(path.join(downloads, file), 2, page));
}

async function main() {
  requireDemoCovers();
  const wanted = option('take')?.split(',') ?? takes.map((take) => take.name);
  const unknown = wanted.filter((name) => !takes.some((take) => take.name === name));
  if (unknown.length) throw new Error(`There is no take called ${unknown.join(', ')}. Choose from: ${takes.map((take) => take.name).join(', ')}.`);
  if (!process.argv.includes('--skip-build')) buildExport();
  fs.mkdirSync(sourceDir, { recursive: true });
  const frameRoot = path.join(temp, 'demo-story-frames');
  const services = await startServices({ fresh: process.argv.includes('--fresh') });
  // The printed schedules carry a real library's logo, which isn't this library's. The app prints without a logo it can't load.
  const server = await serve(forward, /Hume Libraries Logo/);
  try {
    for (const take of takes.filter(({ name }) => wanted.includes(name))) {
      const before = takes[takes.indexOf(take) - 1];
      await services.restore(before ? `after_${before.name}` : 'start');
      // The graphics card keeps frames coming quickly at twice the app's size.
      const chrome = launchChrome('demo-story-profile', ['--use-angle=d3d11', '--enable-gpu-rasterization']);
      let client: Client | undefined;
      try {
        client = await connect(answer);
        await reset(client, false);
        const session = staffSession();
        await evaluate(client, take.signedIn
          ? `localStorage.setItem(${JSON.stringify(session.key)}, ${JSON.stringify(session.value)}); localStorage.setItem('selected-library-service', ${JSON.stringify(services.libraryId())}); true`
          : "localStorage.removeItem('selected-library-service'); true");
        await client.send('Page.addScriptToEvaluateOnNewDocument', { source: pointerScript });
        await take.record(createStage(client, { frameRoot, sourceDir, stillsDir }), services);
        checkNetwork(client);
      } catch (error) {
        // What was on screen, to see why a step could not go on.
        if (client) {
          console.error(await evaluate<string[]>(client, "[...document.querySelectorAll('[role=button],[role=menuitem],[role=tab],[role=radio],[role=link]')].filter((item) => item.getBoundingClientRect().width).map((item) => item.getAttribute('aria-label') || item.innerText.trim())").then((names) => names.join(' | ').slice(0, 5000), () => ''));
          const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }).catch(() => null) as { data: string } | null;
          if (shot && stillsDir) { fs.mkdirSync(stillsDir, { recursive: true }); fs.writeFileSync(path.join(stillsDir, `${take.name}-failed.jpg`), Buffer.from(shot.data, 'base64')); }
        }
        throw error;
      } finally {
        client?.close();
        const gone = new Promise((resolve) => chrome.once('exit', resolve));
        chrome.kill();
        await gone;
        await sleep(500);
      }
      await services.save(`after_${take.name}`);
    }
  } finally {
    server.closeAllConnections();
    server.close();
    await services.stop();
    fs.rmSync(frameRoot, { recursive: true, force: true });
  }
}

main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
