/// <reference types="node" />
// Captures the app screens for the App Store images in AppStoreAssets/, from the real app running against fictional data.
//
//   node --import tsx scripts/about-screenshots/store-capture.ts [--skip-build] [--flow=schedule,rank] [--device=iphone|ipad]
//
// Each flow runs once per device and saves lossless PNGs to AppStoreAssets/source/captures/<device>/<name>.png, plus
// <name>.txt with the controls on screen, for finding what to tap next. AppStoreAssets/source/build.ts lays them out.
// What a flow changes is kept in memory and forgotten afterwards; nothing leaves this computer.
import fs from 'node:fs';
import path from 'node:path';
import { build, buildCirculationShowcase, buildHighlightShowcase, buildPreferenceDemoShowcase, buildUnscheduledShowcase, featuredKit, serviceId, type Built } from './fixtures';
import { buildExport, checkNetwork, connect, coverHost, evaluate, launchChrome, rasterisePdfPng, requireCovers, reset, root, serve, sleep, temp, waitForCompactPdf, type Client } from './harness';
import { createLiveApi } from './live-fixtures';
import { control, createStage, last, option, type Stage } from './stage';

const captureDir = path.join(root, 'AppStoreAssets', 'source', 'captures');
// App points, as the images measure crops. The iPad is shown smaller than life in its frame, so 2x is enough there.
export const devices = {
  iphone: { width: 414, height: 896, scale: 3, mobile: true },
  ipad: { width: 1032, height: 1376, scale: 2, mobile: false },
};
type Device = keyof typeof devices;

const gridReady = "document.body.innerText.includes('Harbour Readers')";
const memberOf = (built: Built, clubId: string) => {
  const own = built.shared.memberships.filter((item) => item.clubId === clubId);
  return built.members.find((person) => person.id === (own.find((item) => !item.leader) ?? own[0]).personId)!;
};
const memberSchedule = (built: Built, clubId: string) => `/schedule?serviceId=${serviceId}&personId=${memberOf(built, clubId).id}&clubId=${clubId}`;

type Context = Stage & { built: Built; device: Device; snap: (name: string) => Promise<void>; reach: (finder: string, top: number) => Promise<void> };
type Flow = { data: () => Built; signedIn: boolean; devices?: Device[]; run: (context: Context) => Promise<void> };

const flows: Record<string, Flow> = {
  // The published year, then one meeting's details.
  schedule: {
    data: () => build(true), signedIn: true,
    async run({ go, snap, tap }) {
      await go('/schedule', gridReady);
      await snap('schedule');
      const meeting = "[...document.querySelectorAll('[role=button]')].find((item) => /^Harbour Readers, /.test(item.getAttribute('aria-label') || '') && item.getBoundingClientRect().width)";
      await tap('a meeting', { finder: meeting, ms: 50, wait: 1100 });
      await snap('schedule-meeting');
    },
  },
  // An empty year, the generate options, and the year filled in.
  generate: {
    data: buildUnscheduledShowcase, signedIn: true,
    async run({ go, snap, tap, shows, until }) {
      await go('/schedule', gridReady);
      await snap('generate-empty');
      await tap('Generate schedule', { ms: 50, wait: 1000 });
      await snap('generate-options');
      await tap('Generate', { finder: last('Generate'), ms: 50, wait: 900 });
      await tap('Confirm regenerate', { ms: 50, wait: 0 });
      await shows(control(/^Publish changes$/), 'a generated schedule');
      await until('[...document.images].every((image) => image.complete)', 'covers');
      await sleep(1200);
      await snap('generate-done');
      await tap(/^Close/, { finder: last(/^Close/), ms: 50, wait: 1200 });
      await snap('generate-filled');
    },
  },
  // A member ranks the books they want to read.
  rank: {
    data: () => buildPreferenceDemoShowcase(build(true)).built, signedIn: false,
    async run({ go, snap, tap, reach }) {
      await go(`/preferences?serviceId=${serviceId}&personId=m1-2`, "document.body.innerText.includes('Ranking (')");
      await snap('rank-browse');
      const near = 'The bookbinder of Jericho';
      await reach(control(`Show details for ${near}`), 400);
      await tap(`Show details for ${near}`, { ms: 50, wait: 1300 });
      await snap('rank-details');
      await tap('Close details', { ms: 50, wait: 700 });
      await tap(/^Ranking \(/, { ms: 50, wait: 1100 });
      await snap('rank-ranking');
    },
  },
  // Staff compare every club's ranking, then overall demand.
  compare: {
    data: buildUnscheduledShowcase, signedIn: true,
    async run({ go, snap, run }) {
      await go('/preferences', "document.body.innerText.includes('Title demand')");
      await snap('compare');
      // Past the edge of a phone's screen, like Conflicts.
      await run(`${control('Title demand')}.click()`);
      await sleep(1300);
      await snap('compare-demand');
    },
  },
  // A kit promised to two clubs too close together, and why.
  clash: {
    data: () => buildHighlightShowcase().built, signedIn: true,
    async run({ go, snap, run, shows }) {
      const { showcase } = buildHighlightShowcase();
      await go('/schedule', gridReady);
      await snap('clash-grid');
      // On a phone the Conflicts button is past the edge of the screen, so it is pressed from the page rather than tapped.
      await run(`${control(/^Conflicts/)}.click()`);
      const conflict = control(new RegExp(`^${showcase.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: `));
      await shows(conflict, 'the conflict');
      await sleep(900);
      await snap('clash-list');
      await run(`${conflict}.click()`);
      await sleep(1600);
      await snap('clash-why');
    },
  },
  // When each kit is out, month by month.
  kits: {
    data: () => build(true), signedIn: true,
    async run({ built, go, snap, tap, reach }) {
      const kit = featuredKit(built);
      const row = control(`${kit.title}, ${kit.barcode}`);
      await go('/schedule', gridReady);
      await tap(/^Kits/, { ms: 50, wait: 1300 });
      await snap('kits');
      await reach(row, 300);
      await tap('kit', { finder: row, ms: 50, wait: 1100 });
      await reach(row, 250);
      await snap('kits-calendar');
    },
  },
  // The desk: kits out, back, and set aside.
  desk: {
    data: buildCirculationShowcase, signedIn: true,
    async run({ go, snap, tap }) {
      await go('/circulation', "document.body.innerText.includes('HBR-')");
      await snap('desk');
      await tap(/, Available$/, { ms: 50, wait: 1100 });
      await snap('desk-kit');
    },
  },
  // What a member sees, and how staff share it.
  member: {
    data: () => build(true), signedIn: false,
    async run({ built, go, snap, tap }) {
      await go(memberSchedule(built, 'c1'), "document.body.innerText.includes('Overview')");
      await snap('member');
      await tap(/^Overview/, { ms: 50, wait: 1100 });
      await snap('member-overview');
      await tap(/^Books/, { ms: 50, wait: 1500 });
      await snap('member-books');
    },
  },
  // The printed one-page schedule, as a picture.
  pdf: {
    data: () => build(true), signedIn: false, devices: ['ipad'],
    async run({ built, client, go, run, shows }) {
      const downloads = path.join(temp, 'store-downloads');
      fs.rmSync(downloads, { recursive: true, force: true });
      fs.mkdirSync(downloads, { recursive: true });
      await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      await go(memberSchedule(built, 'c1'), control('Schedule actions'));
      await run(`${control('Schedule actions')}.click()`);
      await shows(control(/^Export/), 'the Export menu item');
      await run(`${control(/^Export/)}.click()`);
      await shows(control('Export compact PDF'), 'the PDF export');
      await run(`${control('Export compact PDF')}.click()`);
      fs.mkdirSync(path.join(captureDir, 'pdf'), { recursive: true });
      fs.writeFileSync(path.join(captureDir, 'pdf', 'c1.png'), await rasterisePdfPng(await waitForCompactPdf(downloads), 3));
    },
  },
};

async function snapper(client: Client, device: Device, name: string) {
  const { width, height } = devices[device];
  // Off the page, so no control is shown hovered.
  await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: width - 1, y: height - 1 });
  await evaluate(client, "Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => null))]).then(() => true)");
  await sleep(500);
  const shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }) as { data: string };
  const dir = path.join(captureDir, device);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(shot.data, 'base64'));
  const controls = await evaluate<string[]>(client, "[...document.querySelectorAll('[role=button],[role=menuitem],[role=tab],[role=radio],[role=link],[role=switch],[role=checkbox],a,button,input')].filter((item) => item.getBoundingClientRect().width).map((item) => { const box = item.getBoundingClientRect(); return `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}x${Math.round(box.height)}  ${(item.getAttribute('aria-label') || item.innerText.trim()).replace(/\\s+/g, ' ').slice(0, 120)}`; })");
  fs.writeFileSync(path.join(dir, `${name}.txt`), controls.join('\n'));
  console.log(`captured ${device}/${name}`);
}

async function main() {
  requireCovers();
  const chosen = (option('flow') ?? Object.keys(flows).join(',')).split(',').filter(Boolean);
  const unknown = chosen.filter((name) => !flows[name]);
  if (unknown.length) throw new Error(`Unknown flows ${unknown.join(', ')}; choose from ${Object.keys(flows).join(', ')}.`);
  const onlyDevice = option('device') as Device | undefined;
  if (!process.argv.includes('--skip-build')) buildExport();
  let api: ReturnType<typeof createLiveApi> = createLiveApi(build(true));
  // The printed schedules carry a real library's logo; the library here is made up, and the app prints without a logo it can't load.
  const server = await serve((request, response, pathname) => api(request, response, pathname), /Hume Libraries Logo/);
  const chrome = launchChrome('store-profile');
  const failures: string[] = [];
  try {
    for (const name of chosen) {
      const flow = flows[name];
      for (const device of (flow.devices ?? (['iphone', 'ipad'] as Device[])).filter((item) => !onlyDevice || item === onlyDevice)) {
        const built = flow.data();
        // Covers must be https for the compact PDF, so they come from a placeholder host answered from the local cache.
        for (const title of built.shared.titles) title.coverUrl = `https://${coverHost}/${title.isbn}.jpg`;
        api = createLiveApi(built);
        const client = await connect();
        try {
          const { width, height, scale, mobile } = devices[device];
          await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
          await reset(client, flow.signedIn);
          const stage = createStage(client, { frameRoot: path.join(temp, 'store-frames'), sourceDir: temp });
          // The wheel scrolls whatever is under the pointer, so it is moved over the page's content first.
          const reach = async (finder: string, top: number) => { await stage.moveTo(width / 2, height * 0.6, 50); await stage.scrollTo(finder, top, 400); };
          await flow.run({ ...stage, built, device, reach, snap: (shot) => snapper(client, device, shot) });
          checkNetwork(client);
        } catch (error) {
          failures.push(`${name} on ${device}: ${error instanceof Error ? error.message : String(error)}`);
          console.error(failures.at(-1));
          await snapper(client, device, `${name}-failed`).catch(() => undefined);
        } finally {
          await client.send('Page.close').catch(() => undefined);
          client.close();
        }
      }
    }
  } finally {
    const gone = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await gone;
    server.closeAllConnections();
    server.close();
  }
  if (failures.length) throw new Error(`${failures.length} flows failed:\n${failures.join('\n')}`);
}

main().catch((error) => { console.error(error); process.exit(1); });
