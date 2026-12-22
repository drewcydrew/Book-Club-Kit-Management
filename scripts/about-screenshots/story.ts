/// <reference types="node" />
// Records the footage for the promo in PromotionalVideo-story/: one clean take per chapter, with no zooms or captions.
//
//   node --import tsx scripts/about-screenshots/story.ts --take=rank,compare [--skip-build] [--stills=<folder>]
//   node --import tsx scripts/about-screenshots/story.ts --take=all
//
// Each take writes source/<take>.mp4 (50 fps, twice the app's size) and source/<take>.json: its size, length and the named
// moments in it, in seconds, which timeline.json refers to. `--stills` also saves a picture at every moment, for checking.
// The app runs against fictional data; what a take changes is kept in memory and forgotten afterwards.
import fs from 'node:fs';
import path from 'node:path';
import { build, buildAdjustShowcase, buildCirculationShowcase, buildGatherShowcase, buildHighlightShowcase, buildPreferenceDemoShowcase, buildUnscheduledShowcase, featuredKit, serviceId, type Built } from './fixtures';
import {
  base, buildExport, checkNetwork, connect, coverHost, evaluate, launchChrome, rasterisePdfPng, requireCovers, reset, root, serve, sleep, temp,
  waitForCompactPdf, type Client,
} from './harness';
import { createLiveApi } from './live-fixtures';
import { all, control, createStage, last, option, pointerScript, words, type Stage as BaseStage } from './stage';

// `--out=<folder>` writes the takes somewhere else, to try a change without replacing the promo's footage.
const sourceDir = option('out') ?? path.join(root, 'PromotionalVideo-story', 'source');
const address = 'https://bookclubparadise.app';
const stillsDir = option('stills');

type Stage = BaseStage & { built: Built };

const gridReady = "document.body.innerText.includes('Harbour Readers')";
const featuredClub = 'Harbour Readers';

type Chapter = { data: () => Built; signedIn: boolean; record: (stage: Stage) => Promise<void> };
// An ordinary member of the club stands in for everyone in it.
const memberOf = (built: Built, clubId: string) => {
  const own = built.shared.memberships.filter((item) => item.clubId === clubId);
  return built.members.find((person) => person.id === (own.find((item) => !item.leader) ?? own[0]).personId)!;
};
const memberSchedule = (built: Built, clubId: string) => `/schedule?serviceId=${serviceId}&personId=${memberOf(built, clubId).id}&clubId=${clubId}`;

let adjusting: ReturnType<typeof buildAdjustShowcase> | null = null;
const chapters: Record<string, Chapter> = {
  // A member on their phone: browse, read about a book, add one, and move it up.
  rank: {
    data: () => buildPreferenceDemoShowcase(build(true)).built, signedIn: false,
    async record({ useView, go, start, stop, moveTo, scrollBy, scrollTo, mark, tap, boxOf }) {
      await useView('phone');
      await go(`/preferences?serviceId=${serviceId}&personId=m1-2`, "document.body.innerText.includes('Ranking (')");
      await start('rank');
      await mark('browse');
      await moveTo(207, 600, 400);
      await scrollBy(700, 1300);
      const near = 'The bookbinder of Jericho';
      await scrollTo(control(`Show details for ${near}`), 560, 1300);
      await tap(`Show details for ${near}`, { as: 'details', wait: 1100 });
      await moveTo(207, 560, 300);
      const description = "[...document.querySelectorAll('h3')].find((item) => /^description$/i.test(item.innerText.trim()))";
      if (await boxOf(description)) await scrollTo(description, 420, 900);
      await mark('synopsis');
      await sleep(1500);
      await scrollBy(-900, 700);
      await tap('Close details', { as: 'closed', wait: 700 });
      await tap(`Add ${near}`, { as: 'add', wait: 1100 });
      await tap(/^Ranking \(/, { as: 'ranking', wait: 900 });
      await moveTo(207, 600, 300);
      const earlier = control(`Move ${near} earlier`);
      await scrollTo(earlier, 560, 1100);
      await mark('atBottom');
      for (let step = 1; step <= 5; step++) {
        await tap(`Move ${near} earlier`, { as: `up${step}`, ms: 350, wait: 450 });
        // The book climbs a row every second step, so the page follows it.
        if (step % 2) await scrollTo(earlier, 560, 450);
      }
      await moveTo(370, 760, 400);
      await mark('moved');
      await sleep(1500);
      await stop();
    },
  },
  // Staff compare every club's ranking, sort by one club, then see overall demand.
  compare: {
    data: buildUnscheduledShowcase, signedIn: true,
    async record({ useView, go, start, stop, moveTo, scrollBy, mark, tap }) {
      await useView('desk');
      await go('/preferences', "document.body.innerText.includes('Title demand')");
      await start('compare');
      await mark('grid');
      await moveTo(900, 420, 800);
      await moveTo(1350, 560, 900);
      await scrollBy(500, 1200);
      await scrollBy(-500, 900);
      await tap(`${featuredClub}. Club actions`, { as: 'menu', wait: 600 });
      await tap(/^Sort titles by its ranking/, { as: 'sort', wait: 1500 });
      await mark('sorted');
      await sleep(900);
      await tap('Title demand', { as: 'demand', wait: 900 });
      await moveTo(1420, 560, 600);
      await mark('demandOpen');
      await scrollBy(350, 1300);
      await sleep(500);
      await tap(/^Progress/, { as: 'progress', wait: 1100 });
      await mark('voted');
      await moveTo(900, 420, 900);
      await sleep(2200);
      await stop();
    },
  },
  // An empty year fills with books.
  generate: {
    data: buildUnscheduledShowcase, signedIn: true,
    async record({ useView, go, start, stop, moveTo, scrollBy, mark, tap, shows, until }) {
      await useView('desk');
      await go('/schedule', gridReady);
      await start('generate');
      await mark('empty');
      await moveTo(1000, 500, 900);
      await sleep(500);
      await tap('Generate schedule', { as: 'open', wait: 1000 });
      await tap(/^Prioritise utilisation/, { as: 'kits', wait: 900 });
      await tap(/^Prioritise clubs/, { as: 'clubs', wait: 900 });
      await tap('Generate', { finder: last('Generate'), as: 'press', wait: 900 });
      await tap('Confirm regenerate', { as: 'confirm', wait: 0 });
      await shows(control(/^Publish changes$/), 'a generated schedule');
      await mark('filled');
      await until('document.images.length > 60 && [...document.images].slice(0, 60).every((image) => image.complete && image.naturalWidth)', 'covers');
      await mark('covers');
      await sleep(900);
      await tap(/^Close/, { finder: last(/^Close/), as: 'close', wait: 900 });
      await moveTo(950, 600, 500);
      await mark('tour');
      await scrollBy(900, 2600);
      await mark('bottom');
      await scrollBy(-900, 1500);
      const meeting = "[...document.querySelectorAll('[role=button]')].find((item) => /^Harbour Readers, Butter/.test(item.getAttribute('aria-label') || ''))";
      await tap('a meeting', { finder: meeting, as: 'meeting', wait: 900 });
      await mark('details');
      await sleep(2600);
      await stop();
    },
  },
  // One kit is promised to two clubs too close together: see it, trace the book, swap the kit, then publish.
  clash: {
    data: () => buildHighlightShowcase().built, signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap, shows }) {
      await useView('desk');
      await go('/schedule', gridReady);
      await start('clash');
      await mark('grid');
      await moveTo(900, 480, 600);
      await tap(/^Conflicts/, { as: 'open', wait: 1100 });
      await tap(/^Inside out: /, { as: 'conflict', wait: 1600 });
      await mark('why');
      await sleep(1200);
      const cell = "[...document.querySelectorAll('[role=button]')].find((item) => { const { top } = item.getBoundingClientRect(); return top > 170 && top < 800 && /needs review/.test(item.getAttribute('aria-label') || ''); })";
      await tap('flagged meeting', { finder: cell, as: 'meeting', wait: 1300 });
      await tap(/^Highlight title/, { as: 'trace', wait: 1600 });
      await mark('traced');
      await sleep(1500);
      const other = "[...document.querySelectorAll('[role=button]')].find((item) => /^Evening Chapter, Inside out/.test(item.getAttribute('aria-label') || ''))";
      await tap('the other club', { finder: other, as: 'other', wait: 900 });
      await tap(/^Edit meeting/, { as: 'edit', wait: 1100 });
      await tap('Choose a title and kit', { as: 'pick', wait: 1200 });
      await mark('options');
      await sleep(600);
      await tap(/^Inside out/, { finder: last(/^Inside out/), as: 'book', wait: 1100 });
      await mark('kits');
      await tap(/HBR-013B/, { as: 'kit', wait: 1100 });
      await tap('Save selection', { as: 'save', wait: 1300 });
      await mark('saved');
      await tap(/^Close/, { as: 'shut', finder: last(/^Close/), wait: 900 });
      await tap('Clear highlight', { as: 'clear', wait: 1000 });
      await tap(/^Conflicts/, { as: 'none', wait: 1300 });
      await mark('clear0');
      await sleep(1200);
      await stop();
      // The same draft, reviewed and published.
      await moveTo(900, 560, 10);
      await start('publish');
      await mark('draft');
      await moveTo(1300, 420, 600);
      await tap(/^Changes/, { as: 'changes', wait: 1500 });
      await tap('Publish changes', { as: 'publish', wait: 0 });
      await shows("document.body.innerText.includes('Members now see') || null", 'published');
      await mark('published');
      await sleep(2300);
      await tap(/^Meetings/, { as: 'meetings', wait: 1200 });
      await mark('calendar');
      await moveTo(700, 560, 700);
      await sleep(2400);
      await stop();
    },
  },
  // When each kit is out, month by month.
  loans: {
    data: () => build(true), signedIn: true,
    async record({ built, useView, go, start, stop, moveTo, mark, tap, scrollTo }) {
      const kit = featuredKit(built);
      const row = control(`${kit.title}, ${kit.barcode}`);
      await useView('slate');
      await go('/schedule', gridReady);
      await start('loans');
      await mark('grid');
      await moveTo(600, 420, 500);
      await tap(/^Kits/, { as: 'kits', wait: 1300 });
      await moveTo(600, 520, 500);
      await scrollTo(row, 300, 1500);
      await tap('kit', { finder: row, as: 'open', wait: 900 });
      await scrollTo(row, 190, 700);
      await mark('calendar');
      await sleep(2200);
      await stop();
    },
  },
  // A kit goes out, comes back and is checked.
  desk: {
    data: buildCirculationShowcase, signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap }) {
      await useView('slate');
      await go('/circulation', "document.body.innerText.includes('HBR-')");
      await start('desk');
      await mark('list');
      await moveTo(500, 420, 600);
      await tap(/, Available$/, { as: 'open', wait: 1100 });
      await tap('Pick up', { as: 'pickup', wait: 1600 });
      await mark('out');
      await tap('Return', { as: 'return', wait: 1500 });
      await mark('back');
      await tap('Inspect returned kit', { as: 'inspect', wait: 1200 });
      await tap('Save inspection', { as: 'save', wait: 1600 });
      await mark('available');
      await sleep(1200);
      await stop();
    },
  },
  // At the counter: a kit is picked up, and the list shows it out with its due date.
  pickup: {
    data: buildCirculationShowcase, signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap }) {
      await useView('slate');
      await go('/circulation', "document.body.innerText.includes('HBR-')");
      await start('pickup');
      await mark('list');
      await moveTo(500, 420, 600);
      await tap(/, Available$/, { as: 'open', wait: 1100 });
      await tap('Pick up', { as: 'pickup', wait: 1500 });
      await mark('out');
      await tap(/^Close/, { finder: last(/^Close/), as: 'shut', wait: 900 });
      await moveTo(760, 520, 600);
      await mark('row');
      await sleep(2600);
      await stop();
    },
  },
  // Staff copy a member's link.
  link: {
    data: () => build(true), signedIn: true,
    async record({ built, useView, go, start, stop, moveTo, mark, tap, run, shows }) {
      await useView('desk');
      await go(`/schedule?serviceId=${serviceId}&personId=${memberOf(built, 'c1').id}`, control(/^Share /));
      await start('link');
      await mark('schedule');
      await moveTo(1000, 420, 700);
      await sleep(500);
      await tap(/^Share /, { as: 'share', wait: 1000 });
      await shows(control('Copy link'), 'share panel');
      // The link starts with this server's address, so the recording shows the real one.
      await run(`(() => { const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walker.nextNode()) { const node = walker.currentNode; if (node.data.includes(${JSON.stringify(base)})) node.data = node.data.replace(${JSON.stringify(base)}, ${JSON.stringify(address)}); } return true; })()`);
      await mark('panel');
      await sleep(700);
      await tap('Copy link', { as: 'copy', wait: 1800 });
      await stop();
    },
  },
  // What the member sees on their phone.
  member: {
    data: () => build(true), signedIn: false,
    async record({ built, useView, go, start, stop, moveTo, scrollBy, mark, tap }) {
      await useView('phone');
      await go(memberSchedule(built, 'c1'), "document.body.innerText.includes('Overview')");
      await start('member');
      await mark('start');
      await moveTo(207, 420, 300);
      await tap(/^Overview/, { as: 'overview', wait: 900 });
      await moveTo(207, 620, 400);
      await scrollBy(700, 1800);
      await scrollBy(-700, 1000);
      await tap(/^Books/, { as: 'books', wait: 1500 });
      await moveTo(207, 620, 300);
      await scrollBy(500, 1400);
      await stop();
    },
  },
  // The one-page PDF for six clubs, as pictures for the flick at the end.
  pages: {
    data: () => buildHighlightShowcase().built, signedIn: false,
    async record({ built, client, useView, go, run, shows }) {
      await useView('desk');
      const downloads = path.join(temp, 'story-downloads');
      fs.rmSync(downloads, { recursive: true, force: true });
      fs.mkdirSync(downloads, { recursive: true });
      await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      const seen = new Set<string>();
      fs.mkdirSync(path.join(sourceDir, 'pages'), { recursive: true });
      for (const id of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) {
        await go(memberSchedule(built, id), control('Schedule actions'));
        await run(`${control('Schedule actions')}.click()`);
        await shows(control(/^Export/), 'the Export menu item');
        await run(`${control(/^Export/)}.click()`);
        await shows(control('Export compact PDF'), 'the PDF export');
        await run(`${control('Export compact PDF')}.click()`);
        fs.writeFileSync(path.join(sourceDir, 'pages', `${id}.png`), await rasterisePdfPng(await waitForCompactPdf(downloads, seen), 2));
      }
    },
  },
  // Setting up: a plan for the year, a kit for the shelf, and a club's link for voting. Three takes from one session.
  define: {
    data: () => {
      const built = build(true);
      // Last year's plan is the only one so far, so the new plan follows on from it.
      built.shared.cycles = built.shared.cycles.map((cycle) => ({ ...cycle, id: 'cycle-2026', name: '2026 reading plan', startsOn: '2026-01-01', endsOn: '2026-12-31', deadline: null, votingOpen: false, slots: [] }));
      built.shared.assignments = [];
      built.shared.ballots = [];
      return built;
    },
    signedIn: true,
    async record({ built, client, useView, go, start, stop, moveTo, mark, tap, run, shows }) {
      const type = async (text: string) => { for (const letter of text) { await client.send('Input.insertText', { text: letter }); await sleep(55); } };
      await useView('desk');
      await go('/admin', control('New plan'));
      await start('plan');
      await mark('admin');
      await moveTo(900, 420, 600);
      await tap('New plan', { as: 'new', wait: 900 });
      await tap('Plan name', { as: 'name', wait: 300 });
      await type('2027 reading plan');
      await mark('typed');
      await sleep(600);
      await tap('Create plan', { as: 'create', wait: 0 });
      await shows("document.body.innerText.includes('2027 reading plan created') || null", 'the new plan');
      await mark('created');
      await moveTo(1000, 620, 700);
      await sleep(2000);
      await stop();

      // A second kit for a title that has one.
      const counts = new Map<string, number>();
      built.shared.kits.forEach((kit) => counts.set(kit.titleId, (counts.get(kit.titleId) ?? 0) + 1));
      const first = built.shared.kits.find((kit) => counts.get(kit.titleId) === 1 && /^[A-Za-z ]{6,22}$/.test(built.shared.titles.find((title) => title.id === kit.titleId)!.name))!;
      const title = built.shared.titles.find((item) => item.id === first.titleId)!;
      await go('/catalog', control('Add title'));
      await start('kit');
      await mark('catalog');
      await moveTo(1100, 420, 600);
      await tap('Catalog actions', { as: 'menu', wait: 600 });
      await tap(/^Add kit/, { as: 'add', wait: 900 });
      await tap('Title', { as: 'title', wait: 700 });
      await tap('Search titles', { as: 'search', wait: 300 });
      await type(title.name.slice(0, 8));
      await sleep(500);
      await tap(title.name, { finder: last(new RegExp(`^${title.name}`)), as: 'choose', wait: 800 });
      await tap('Kit barcode', { as: 'barcode', wait: 300 });
      await type(first.barcode.replace(/A$/, 'B'));
      // The form starts at one copy; a kit holds ten.
      await tap('Number of copies', { as: 'copies', wait: 300 });
      await type('0');
      await mark('typed');
      await sleep(500);
      await tap('Save kit', { as: 'save', wait: 0 });
      await shows(`document.body.innerText.includes(${JSON.stringify(first.barcode.replace(/A$/, 'B'))}) && !${control('Save kit')} || null`, 'the new kit');
      await mark('saved');
      await moveTo(900, 600, 700);
      await sleep(2000);
      await stop();

      // A club's own link, for its members to vote with.
      await go('/clubs', `document.body.innerText.includes(${JSON.stringify(featuredClub)})`);
      await start('invite');
      await mark('clubs');
      await moveTo(700, 420, 600);
      await tap(featuredClub, { finder: last(new RegExp(`^${featuredClub}`)), as: 'open', wait: 900 });
      await shows(control(`Copy link for ${featuredClub}`), 'the club code');
      await run(`(() => { const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walker.nextNode()) { const node = walker.currentNode; if (node.data.includes(${JSON.stringify(base)})) node.data = node.data.replace(${JSON.stringify(base)}, ${JSON.stringify(address)}); } return true; })()`);
      await mark('code');
      await sleep(700);
      await tap(`Copy link for ${featuredClub}`, { as: 'copy', wait: 2200 });
      await stop();
    },
  },
  // Staff export the published schedule as a PDF.
  export: {
    data: () => build(true), signedIn: true,
    async record({ client, useView, go, start, stop, moveTo, mark, tap, shows }) {
      await useView('desk');
      const downloads = path.join(temp, 'story-downloads');
      fs.rmSync(downloads, { recursive: true, force: true });
      fs.mkdirSync(downloads, { recursive: true });
      await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      await go('/schedule', gridReady);
      await start('export');
      await mark('grid');
      await moveTo(1100, 420, 600);
      await tap('Schedule actions', { as: 'menu', wait: 700 });
      await tap(/^Export and handouts/, { as: 'open', wait: 1500 });
      await mark('panel');
      await sleep(600);
      await tap('Compact layout', { as: 'compact', wait: 800 });
      await tap('Combined PDF', { as: 'pdf', wait: 0 });
      await shows("/handouts? (prepared|downloaded|ready|saved)|PDF (prepared|ready|downloaded)/i.test(document.body.innerText) || null", 'the handouts');
      await mark('ready');
      await sleep(2200);
      await stop();
      // The pages of that PDF, as pictures.
      let file: string | undefined;
      for (let attempt = 0; attempt < 300 && !file; attempt++) { file = fs.readdirSync(downloads).find((name) => /^book-club-handouts-compact-.+\.pdf$/.test(name)); if (!file) await sleep(100); }
      if (!file) throw new Error('The handouts did not download.');
      fs.mkdirSync(path.join(sourceDir, 'pages'), { recursive: true });
      for (let page = 1; page <= 6; page++) fs.writeFileSync(path.join(sourceDir, 'pages', `handout-${page}.png`), await rasterisePdfPng(path.join(downloads, file), 2, page));
    },
  },
  // A member on their phone: each title they add joins the ranking tray; then they open the ranking and drag a row to the top.
  gather: {
    data: buildGatherShowcase, signedIn: false,
    async record({ useView, go, start, stop, moveTo, mark, tap, drag, run, until }) {
      await useView('phone');
      await go(`/preferences?serviceId=${serviceId}&personId=m1-2`, "document.body.innerText.includes('Your ranking (2)')");
      const names = await run<string[]>(`${all(/^Add /)}.map((item) => item.getAttribute('aria-label').slice(4)).filter((name, index, list) => list.indexOf(name) === index).slice(0, 3)`);
      if (names.length < 3) throw new Error('Fewer than three titles to add are on screen.');
      await start('gather');
      await mark('browse');
      await moveTo(207, 520, 600);
      await sleep(500);
      for (let index = 0; index < 3; index++) {
        // The titles move up as each is added, so the next one is read from the page each time.
        const [name] = await run<string[]>(`${all(/^Add /)}.map((item) => item.getAttribute('aria-label').slice(4)).filter((name) => !name.startsWith('titles'))`);
        await tap(`Add ${name}`, { as: `add${index + 1}`, ms: 600, wait: 300 });
        await until(`document.body.innerText.includes('Your ranking (${index + 3})')`, `title ${index + 1} in the ranking`);
        await sleep(900);
      }
      await mark('added');
      await tap('Open your ranking', { as: 'open', wait: 1300 });
      await mark('list');
      const handle = (index: number) => `document.querySelectorAll('[title="Drag to reorder"]')[${index}]`;
      await drag(handle(4), handle(0), { as: 'lift', wait: 1300 });
      await mark('first');
      await sleep(900);
      await tap(/^Move .+ to top$/, { finder: last(/^Move .+ to top$/), as: 'top', wait: 1200 });
      await mark('topped');
      await sleep(1200);
      await stop();
    },
  },
  // A member on a tablet, with the titles on the left and their ranking on the right: add three, then drag one to first place.
  gatherTablet: {
    data: buildGatherShowcase, signedIn: false,
    async record({ useView, go, start, stop, moveTo, mark, tap, drag, run }) {
      await useView('broad');
      await go(`/preferences?serviceId=${serviceId}&personId=m1-2`, "document.body.innerText.includes('Your ranking (2)')");
      const names = await run<string[]>(`${all(/^Add /)}.map((item) => item.getAttribute('aria-label').slice(4)).filter((name, index, list) => list.indexOf(name) === index).slice(0, 3)`);
      if (names.length < 3) throw new Error('Fewer than three titles to add are on screen.');
      await start('gather-tablet');
      await mark('browse');
      await moveTo(420, 560, 700);
      await sleep(500);
      for (const [index, name] of names.entries()) await tap(`Add ${name}`, { as: `add${index + 1}`, ms: 600, wait: 1100 });
      await mark('added');
      await sleep(500);
      const cell = (index: number) => `document.querySelectorAll('[title="Drag to reorder, or click for details"]')[${index}]`;
      await drag(cell(4), cell(0), { as: 'lift', wait: 1300 });
      await mark('first');
      await moveTo(760, 700, 600);
      await sleep(1800);
      await stop();
    },
  },
  // Staff change one meeting's book: the picker warns which copy would clash and which is free, before anything is saved.
  adjust: {
    data: () => { adjusting = buildAdjustShowcase(); return adjusting.built; }, signedIn: true,
    async record({ useView, go, start, stop, moveTo, mark, tap }) {
      const { club, from, title } = adjusting!;
      await useView('desk');
      await go('/schedule', gridReady);
      await start('adjust');
      await mark('grid');
      await moveTo(900, 480, 600);
      const meeting = `[...document.querySelectorAll('[role=button]')].find((item) => (item.getAttribute('aria-label') || '').startsWith(${JSON.stringify(`${club}, ${from},`)}))`;
      await tap('the meeting', { finder: meeting, as: 'meeting', wait: 1100 });
      await tap(/^Edit meeting/, { as: 'edit', wait: 1100 });
      await tap('Choose a title and kit', { as: 'pick', wait: 1300 });
      await mark('options');
      await tap(title, { finder: last(new RegExp(`^${title}`)), as: 'book', wait: 1200 });
      await mark('kits');
      await sleep(2200);
      await tap('the free copy', { finder: words(/^Available: no conflicts$/), as: 'kit', wait: 1100 });
      await tap('Save selection', { as: 'save', wait: 1400 });
      await mark('saved');
      await tap(/^Close/, { as: 'shut', finder: last(/^Close/), wait: 1100 });
      await moveTo(1250, 520, 700);
      await mark('done');
      await sleep(1800);
      await stop();
    },
  },
  // Is Chrome quick enough at this size? Not part of the video.
  speed: {
    data: () => build(true), signedIn: true,
    async record({ useView, go, start, stop, moveTo, scrollBy, mark, tap }) {
      await useView('desk');
      await go('/schedule', gridReady);
      await start('speed');
      await mark('move');
      await moveTo(400, 300, 1200);
      await moveTo(1100, 700, 1200);
      await mark('scroll');
      await scrollBy(700, 1500);
      await scrollBy(-700, 1500);
      await tap('Kits', { as: 'kits' });
      await stop();
    },
  },
};

async function main() {
  requireCovers();
  const names = option('take') === 'all' ? Object.keys(chapters).filter((name) => name !== 'speed') : (option('take') ?? '').split(',').filter(Boolean);
  const unknown = names.filter((name) => !chapters[name]);
  if (!names.length || unknown.length) throw new Error(`Choose takes with --take=, from: ${Object.keys(chapters).join(', ')}, all.`);
  if (!process.argv.includes('--skip-build')) buildExport();
  fs.mkdirSync(sourceDir, { recursive: true });
  const frameRoot = path.join(temp, 'story-frames');
  for (const name of names) {
    const chapter = chapters[name];
    const built = chapter.data();
    // Covers must be https for the compact PDF, so they come from a placeholder host answered from the local cache.
    for (const title of built.shared.titles) title.coverUrl = `https://${coverHost}/${title.isbn}.jpg`;
    // The printed schedules carry a real library's logo. The library in the video is made up, and the app prints without a logo it can't load.
    const server = await serve(createLiveApi(built), /Hume Libraries Logo/);
    // The graphics card keeps frames coming quickly at twice the app's size.
    const chrome = launchChrome('story-profile', ['--use-angle=d3d11', '--enable-gpu-rasterization']);
    let client: Client | undefined;
    try {
      client = await connect();
      await reset(client, chapter.signedIn);
      await client.send('Page.addScriptToEvaluateOnNewDocument', { source: pointerScript });
      await chapter.record({ ...createStage(client, { frameRoot, sourceDir, stillsDir }), built });
      checkNetwork(client);
    } catch (error) {
      // What was on screen, to see why a step could not go on.
      if (client) {
        console.error(await evaluate<string[]>(client, "[...document.querySelectorAll('[role=button],[role=menuitem],[role=tab],[role=radio]')].map((item) => item.getAttribute('aria-label') || item.innerText.trim())").then((names) => names.join(' | ').slice(0, 5000), () => ''));
        const shot = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }).catch(() => null) as { data: string } | null;
        if (shot && stillsDir) { fs.mkdirSync(stillsDir, { recursive: true }); fs.writeFileSync(path.join(stillsDir, `${name}-failed.jpg`), Buffer.from(shot.data, 'base64')); }
      }
      throw error;
    } finally {
      client?.close();
      const gone = new Promise((resolve) => chrome.once('exit', resolve));
      chrome.kill();
      await gone;
      server.closeAllConnections();
      server.close();
      await sleep(500);
    }
  }
  fs.rmSync(frameRoot, { recursive: true, force: true });
}

main().catch((error) => { console.error(error); process.exit(1); });
