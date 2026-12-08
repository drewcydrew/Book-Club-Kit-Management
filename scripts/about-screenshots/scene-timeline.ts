import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { calloutFont, calloutFontSize, calloutInset, calloutPng, flickPng, gradientPng, logoPng, windowFramePng, windowLayout, type Size } from './timeline-images';
import { promoFps } from './marketing-post';

// The marketing promo is edited in DaVinci Resolve. The recorder writes one clip per recorded scene, a render of each
// club's PDF, and a timeline.json describing the cut; build-timeline.ts turns those into images and an FCPXML timeline.

// The editable package lives in PromotionalVideo/ at the repository root. Only README.md and timeline.json there are
// tracked in git; clips and images are regenerated, and Resolve renders go in renders/.
export const promoDir = path.resolve(__dirname, '..', '..', 'PromotionalVideo');
export const timelineFile = 'timeline.json';
export const fcpxmlFile = 'book-club-paradise-promo.fcpxml';
export const pdfDir = 'pdfs';
const backgroundFile = 'background-gradient.png';
const frameFile = 'window-frame.png';
const logoFile = 'logo.png';
const calloutDir = 'callouts';
const flickDir = 'flick';

// The timeline is 1080p; the app is recorded at 1.5x density, so its 1280x800 layout arrives as 1920x1200 footage.
export const timelineSize: Size = { width: 1920, height: 1080 };

// Each clip carries this much extra footage on both sides, so trims and transitions in Resolve have frames to use.
export const sceneHandleSeconds = 0.5;
// A cut with less recording than this after its card becomes a card on its own, with no clip.
const minRecordingSeconds = 0.5;
// A callout with less screen time than this, after trimming to its clip, is left out.
const minCalloutFrames = 12;
// Each montage cut starts this long before its marked moment, so the moment lands inside the cut.
const montageLeadSeconds = 0.2;
const montageFrames = 10;

// Look of the generated timeline.
const transitionFrames = 16;
const edgeFrames = 12;
const titleFont = calloutFont;

// A card is the title and text shown full-screen before a scene. It is added in Resolve, not baked into the footage.
export type Card = { title: string; text: string; ms: number; logo?: boolean };
export type Shot = { start: number; card?: Card };
// A callout is the caption shown over a recording, as a pill and a title on their own tracks in Resolve.
export type Callout = { text: string; start: number; end: number };
// Times are seconds in the raw recording. The recording runs from start to end; the clip file adds handles around it.
export type Recording = { file: string; start: number; end: number; clipStart: number; clipEnd: number; callouts: Callout[] };
export type Scene = { title: string; card?: Card; recording?: Recording };

// Shots are sorted by start. Two cuts on the same frame keep the later card, since the earlier shot would be empty.
// Each cut holds a still of the page for its card's length, so the recording proper starts after that hold.
export function planScenes(shots: Shot[], total: number, dir: string, callouts: Callout[] = []): Scene[] {
  const sorted: Shot[] = [];
  for (const shot of [...shots].sort((a, b) => a.start - b.start)) {
    const last = sorted[sorted.length - 1];
    if (last && shot.start - last.start < 1 / promoFps) last.card = shot.card;
    else sorted.push({ ...shot });
  }
  // A lead-in under a second is folded into the first scene, so no near-empty clip is made before it.
  if (sorted[0] && sorted[0].start < 1) sorted[0].start = 0;
  const ordered = sorted[0] && sorted[0].start > 0 ? [{ start: 0 }, ...sorted] : sorted;
  let clips = 0;
  return ordered.map((shot, position) => {
    const end = position + 1 < ordered.length ? ordered[position + 1].start : total;
    const title = shot.card?.title ?? 'Intro';
    const start = Math.min(end, shot.start + (shot.card ? shot.card.ms / 1000 : 0));
    if (end - start < minRecordingSeconds) return { title, card: shot.card };
    clips += 1;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const file = path.join(dir, `${String(clips).padStart(2, '0')}-${slug}.mp4`);
    const own = callouts
      .filter((callout) => callout.end > start && callout.start < end)
      .map((callout) => ({ text: callout.text, start: Math.max(start, callout.start), end: Math.min(end, callout.end) }));
    return { title, card: shot.card, recording: { file, start, end, clipStart: Math.max(0, start - sceneHandleSeconds), clipEnd: Math.min(total, end + sceneHandleSeconds), callouts: own } };
  });
}

// The editable description of the cut. All times are whole frames at `fps`.
// - A clip's `length` is the clip file's length; `in`/`out` mark the recording inside it, and the frames outside are
//   handles. Callout `in`/`out` use the same clip-local frames, so they stay with their moment when the clip is trimmed.
// - The montage opens the video with quick cuts from the clips, each `frames` long from `in`.
// - A stills scene flicks through PDF page renders (paths relative to the scene folder), piling them up.
export type TimelineCard = { heading: string; text: string; frames: number; logo?: boolean };
export type TimelineCallout = { text: string; in: number; out: number };
export type TimelineClip = { file: string; length: number; in: number; out: number; callouts: TimelineCallout[] };
export type TimelineStills = { pages: string[]; frames: number; holdFrames: number; callout?: string };
export type TimelineScene = { title: string; card?: TimelineCard; clip?: TimelineClip; stills?: TimelineStills };
export type MontageCut = { file: string; in: number; frames: number };
export type Timeline = { name: string; fps: number; width: number; height: number; footage: Size; montage: MontageCut[]; scenes: TimelineScene[] };

// `montage` holds moments in seconds of the raw recording. The flick goes before the closing card.
export function timelineFor(scenes: Scene[], name: string, extras: { footage: Size; montage: number[]; flick?: { pages: string[]; callout: string } }): Timeline {
  const frames = (seconds: number) => Math.round(seconds * promoFps);
  const montage = extras.montage.flatMap((moment) => {
    const recording = scenes.find((scene) => scene.recording && moment >= scene.recording.start && moment < scene.recording.end)?.recording;
    if (!recording) {
      const ranges = scenes.flatMap((scene) => (scene.recording ? [`${scene.recording.start.toFixed(2)}-${scene.recording.end.toFixed(2)}`] : []));
      console.warn(`Montage moment at ${moment.toFixed(2)}s is outside every recording (${ranges.join(', ')}), so it is left out.`);
      return [];
    }
    const first = frames(recording.start) - frames(recording.clipStart);
    const last = frames(recording.end) - frames(recording.clipStart) - montageFrames;
    const start = Math.min(last, Math.max(first, frames(moment - montageLeadSeconds) - frames(recording.clipStart)));
    return [{ file: path.basename(recording.file), in: start, frames: montageFrames }];
  });
  const timelineScenes: TimelineScene[] = scenes.map(({ title, card, recording }) => ({
    title,
    ...(card && { card: { heading: card.title, text: card.text, frames: frames(card.ms / 1000), ...(card.logo && { logo: true }) } }),
    ...(recording && {
      clip: {
        file: path.basename(recording.file),
        length: frames(recording.clipEnd) - frames(recording.clipStart),
        in: frames(recording.start) - frames(recording.clipStart),
        out: frames(recording.end) - frames(recording.clipStart),
        callouts: recording.callouts.map((callout) => ({
          text: callout.text,
          in: frames(callout.start) - frames(recording.clipStart),
          out: frames(callout.end) - frames(recording.clipStart),
        })),
      },
    }),
  }));
  if (extras.flick?.pages.length) {
    const flick: TimelineScene = { title: 'Every club', stills: { pages: extras.flick.pages, frames: 7, holdFrames: 30, callout: extras.flick.callout } };
    const last = timelineScenes[timelineScenes.length - 1];
    timelineScenes.splice(last && !last.clip ? timelineScenes.length - 1 : timelineScenes.length, 0, flick);
  }
  return { name, fps: promoFps, ...timelineSize, footage: extras.footage, montage, scenes: timelineScenes };
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const slugOf = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The callouts a clip shows: those inside its visible range (in to out minus half a transition), trimmed to it.
// Each has its own pill image, named after the clip.
type ShownCallout = TimelineCallout & { image: string };
function shownCallouts(clip: TimelineClip): ShownCallout[] {
  const last = clip.out - transitionFrames / 2;
  return (clip.callouts ?? [])
    .map((callout) => ({ text: callout.text, in: Math.max(clip.in, callout.in), out: Math.min(last, callout.out) }))
    .filter((callout) => callout.text.trim() && callout.out - callout.in >= minCalloutFrames)
    .map((callout, index) => ({ ...callout, image: `${calloutDir}/${path.parse(clip.file).name}-${index + 1}.png` }));
}

const stillsCalloutImage = (scene: TimelineScene) => `${calloutDir}/${slugOf(scene.title)}.png`;
const flickImage = (scene: TimelineScene, count: number) => `${flickDir}/${slugOf(scene.title)}-${String(count).padStart(2, '0')}.png`;

// Items of the main storyline. Neighbours in the same group (montage cuts, flick stills) cut hard; all others dissolve.
type Item = { frames: number; group?: string } & (
  | { kind: 'edge' }
  | { kind: 'card'; card: TimelineCard; id: number }
  | { kind: 'clip'; title: string; asset: string; start: number; callouts: ShownCallout[] }
  | { kind: 'still'; asset: string; callout?: { text: string; image: string; frames: number } }
);

// Track layout after import:
//   V1  the background gradient, the whole length of the timeline
//   V2  the app window frame under each recording, and the logo on the opening and closing cards
//   V3  the storyline: montage, cards, recordings and the PDF flick, with a cross dissolve between sections
//   V4  callout pills, attached to their recording so they move with it
//   V5  callout text, as editable titles over the pills
// The frame and logo span the dissolves either side of their clip and fade with them.
// The timeline opens and closes on a moment of bare gradient. Each recording ends half a transition early, so the
// dissolve's tail plays recorded frames rather than the next page.
export function buildFcpxml(timeline: Timeline, dir: string): string {
  const { fps } = timeline;
  const at = (frames: number) => `${frames}/${fps}s`;
  const half = transitionFrames / 2;
  const footage = timeline.footage ?? { width: timeline.width, height: timeline.height };
  const layout = windowLayout(timeline, footage);
  // Resolve fits mismatched footage to the timeline first; the transform then scales from that fitted size.
  const fitted = Math.min(timeline.width / footage.width, timeline.height / footage.height);
  const recordingScale = Number((layout.scale / fitted).toFixed(4));
  const percentY = (y: number) => Number((((timeline.height / 2 - y) / timeline.height) * 100).toFixed(3));
  const recordingY = percentY(layout.top + layout.recordingHeight / 2);
  const calloutY = layout.top + layout.recordingHeight - calloutInset;
  const src = (file: string) => escapeXml(pathToFileURL(path.join(dir, file)).href);
  const assets: string[] = [];
  const still = (id: string, file: string) => assets.push(`    <asset id="${id}" name="${escapeXml(path.basename(file))}" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(file)}"/></asset>`);
  const clipAssets = new Map<string, string>();
  const clipAsset = (file: string, length: number) => {
    if (!clipAssets.has(file)) {
      const id = `a${clipAssets.size + 1}`;
      clipAssets.set(file, id);
      if (!fs.existsSync(path.join(dir, file))) console.warn(`Timeline clip ${file} is missing from ${dir}.`);
      assets.push(`    <asset id="${id}" name="${escapeXml(file)}" start="0s" duration="${at(length)}" hasVideo="1" format="r1"><media-rep kind="original-media" src="${src(file)}"/></asset>`);
    }
    return clipAssets.get(file)!;
  };
  const lengths = new Map(timeline.scenes.flatMap((scene) => (scene.clip ? [[scene.clip.file, scene.clip.length] as const] : [])));

  const items: Item[] = [{ kind: 'edge', frames: edgeFrames }];
  for (const cut of timeline.montage ?? []) {
    const length = lengths.get(cut.file);
    if (length === undefined) throw new Error(`Montage clip ${cut.file} is not one of the timeline's clips.`);
    items.push({ kind: 'clip', group: 'montage', frames: cut.frames, title: 'Montage', asset: clipAsset(cut.file, length), start: cut.in, callouts: [] });
  }
  timeline.scenes.forEach((scene, position) => {
    if (scene.card) {
      if (scene.card.frames < transitionFrames) throw new Error(`The "${scene.title}" card is shorter than a transition (${transitionFrames} frames).`);
      items.push({ kind: 'card', frames: scene.card.frames, card: scene.card, id: position + 1 });
    }
    if (scene.clip) {
      const { file, length, in: start, out } = scene.clip;
      const end = out - half;
      if (end - start < transitionFrames) throw new Error(`${file} needs a recording longer than a transition.`);
      const asset = clipAsset(file, length);
      const callouts = shownCallouts(scene.clip);
      callouts.forEach((callout, index) => still(`${asset}p${index + 1}`, callout.image));
      items.push({ kind: 'clip', frames: end - start, title: scene.title, asset, start, callouts });
    }
    if (scene.stills) {
      const { pages, frames, holdFrames, callout } = scene.stills;
      const total = frames * (pages.length - 1) + holdFrames;
      pages.forEach((_, index) => {
        const asset = `s${position + 1}-${index + 1}`;
        still(asset, flickImage(scene, index + 1));
        const shown = index === 0 && callout ? { text: callout, image: stillsCalloutImage(scene), frames: total } : undefined;
        if (shown) still(`${asset}p`, shown.image);
        items.push({ kind: 'still', group: `stills${position}`, frames: index === pages.length - 1 ? holdFrames : frames, asset, callout: shown });
      });
    }
  });
  items.push({ kind: 'edge', frames: edgeFrames });
  const total = items.reduce((sum, item) => sum + item.frames, 0);
  const dissolves = (left: Item | undefined, right: Item | undefined) => !!left && !!right && !(left.group && left.group === right.group);

  // A full-frame image under a storyline item (lane -1), stretched over the dissolves either side so it is in place
  // while its clip fades in and out. `base` is the item's own start time, which anchored offsets are measured in.
  // It carries no opacity keyframes: Resolve imports FCPXML `adjust-blend` keyframes as a fixed 0% opacity, which
  // hid every frame and logo. Fades on these clips are added in Resolve with their fade handles.
  const underlay = (ref: string, name: string, base: number, frames: number, before: boolean, after: boolean) => {
    const lead = before ? half : 0;
    const length = frames + lead + (after ? half : 0);
    return [`              <video ref="${ref}" lane="-1" name="${name}" offset="${at(base - lead)}" start="0s" duration="${at(length)}"/>`];
  };
  const callout = (id: string, text: string, pill: string, offset: number, frames: number) => [
    `              <video ref="${pill}" lane="1" name="Callout pill" offset="${at(offset)}" start="0s" duration="${at(frames)}"/>`,
    `              <title ref="r3" lane="2" name="${escapeXml(text)}" offset="${at(offset)}" start="3600s" duration="${at(frames)}">`,
    `                <text><text-style ref="${id}">${escapeXml(text)}</text-style></text>`,
    `                <text-style-def id="${id}"><text-style font="${calloutFont}" fontSize="${calloutFontSize}" fontFace="Bold" fontColor="1 1 1 1" alignment="center"/></text-style-def>`,
    `                <adjust-transform position="0 ${percentY(calloutY)}"/>`,
    '              </title>',
  ];

  const spine: string[] = [];
  let offset = 0;
  items.forEach((item, position) => {
    const before = dissolves(items[position - 1], item);
    const after = dissolves(item, items[position + 1]);
    if (before) spine.push(`            <transition name="Cross Dissolve" offset="${at(offset - half)}" duration="${at(transitionFrames)}"><filter-video ref="r4" name="Cross Dissolve"/></transition>`);
    if (item.kind === 'edge') {
      // The background hangs off the opening gap, at the bottom of the stack, and runs to the end.
      const background = position === 0 ? `\n              <video ref="bg" lane="-2" name="Background gradient" offset="3600s" start="0s" duration="${at(total)}"/>\n            ` : '';
      spine.push(`            <gap name="Gap" offset="${at(offset)}" start="3600s" duration="${at(item.frames)}">${background}</gap>`);
    } else if (item.kind === 'card') {
      const { heading, text, frames, logo } = item.card;
      const headingStyle = `ts${item.id}a`;
      const bodyStyle = `ts${item.id}b`;
      spine.push([
        `            <title ref="r3" name="${escapeXml(heading)}" offset="${at(offset)}" start="3600s" duration="${at(frames)}">`,
        `              <text><text-style ref="${headingStyle}">${escapeXml(heading)}</text-style><text-style ref="${bodyStyle}">\n${escapeXml(text)}</text-style></text>`,
        `              <text-style-def id="${headingStyle}"><text-style font="${titleFont}" fontSize="96" fontFace="Bold" fontColor="1 1 1 1" alignment="center"/></text-style-def>`,
        `              <text-style-def id="${bodyStyle}"><text-style font="${titleFont}" fontSize="48" fontFace="Regular" fontColor="1 1 1 0.9" alignment="center"/></text-style-def>`,
        ...(logo ? underlay('logo', 'Logo', 3600 * fps, frames, before, after) : []),
        `              <marker start="3600s" duration="${at(1)}" value="${escapeXml(heading)}"/>`,
        '            </title>',
      ].join('\n'));
    } else if (item.kind === 'clip') {
      const file = [...clipAssets].find(([, id]) => id === item.asset)![0];
      if ((before && item.start < half) || (after && item.start + item.frames + half > lengths.get(file)!)) {
        throw new Error(`${file} needs ${half} frames of handle around ${item.title} for its dissolves.`);
      }
      // Callouts are anchored in the clip's own time, which counts frames from the start of the clip file.
      spine.push([
        `            <asset-clip ref="${item.asset}" name="${escapeXml(item.title)}" offset="${at(offset)}" start="${at(item.start)}" duration="${at(item.frames)}" format="r1" tcFormat="NDF">`,
        `              <adjust-transform position="0 ${recordingY}" scale="${recordingScale} ${recordingScale}"/>`,
        ...underlay('frame', 'Window frame', item.start, item.frames, before, after),
        ...item.callouts.flatMap((shown, index) => callout(`${item.asset}c${index + 1}`, shown.text, `${item.asset}p${index + 1}`, shown.in, shown.out - shown.in)),
        '            </asset-clip>',
      ].join('\n'));
    } else {
      // The flick's callout starts once the dissolve in is done and ends as the dissolve out begins.
      const shown = item.callout ? callout(`${item.asset}c`, item.callout.text, `${item.asset}p`, half, item.callout.frames - transitionFrames) : [];
      spine.push(shown.length
        ? [`            <video ref="${item.asset}" name="PDF" offset="${at(offset)}" start="0s" duration="${at(item.frames)}">`, ...shown, '            </video>'].join('\n')
        : `            <video ref="${item.asset}" name="PDF" offset="${at(offset)}" start="0s" duration="${at(item.frames)}"/>`);
    }
    offset += item.frames;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE fcpxml>',
    '<fcpxml version="1.9">',
    '  <resources>',
    `    <format id="r0" name="FFVideoFormat${timeline.width}x${timeline.height}p${fps}" frameDuration="1/${fps}s" width="${timeline.width}" height="${timeline.height}"/>`,
    `    <format id="r1" name="FFVideoFormat${footage.width}x${footage.height}p${fps}" frameDuration="1/${fps}s" width="${footage.width}" height="${footage.height}"/>`,
    `    <format id="r2" name="FFVideoFormatRateUndefined" width="${timeline.width}" height="${timeline.height}"/>`,
    '    <effect id="r3" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>',
    '    <effect id="r4" name="Cross Dissolve" uid="FxPlug:4731E73A-8DAC-4113-9A30-AE85B1761265"/>',
    `    <asset id="bg" name="Background gradient" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(backgroundFile)}"/></asset>`,
    `    <asset id="frame" name="Window frame" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(frameFile)}"/></asset>`,
    `    <asset id="logo" name="Logo" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(logoFile)}"/></asset>`,
    ...assets,
    '  </resources>',
    '  <library>',
    '    <event name="Book Club Paradise">',
    `      <project name="${escapeXml(timeline.name)}">`,
    `        <sequence format="r0" duration="${at(total)}" tcStart="0s" tcFormat="NDF">`,
    '          <spine>',
    ...spine,
    '          </spine>',
    '        </sequence>',
    '      </project>',
    '    </event>',
    '  </library>',
    '</fcpxml>',
    '',
  ].join('\n');
}

// Removes what a recording writes, keeping anything else in the folder (README.md, renders/, notes).
export function clearRecording(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const generated = new Set([timelineFile, fcpxmlFile, backgroundFile, frameFile, logoFile, 'review.mp4', pdfDir, calloutDir, flickDir]);
  for (const name of fs.readdirSync(dir)) {
    if (generated.has(name) || /^\d{2}-[a-z0-9-]+\.mp4$/.test(name)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  }
}

// Writes every image the timeline uses, then the FCPXML. timeline.json itself is written only by the recorder.
export async function writeTimeline(dir: string, timeline: Timeline): Promise<string> {
  const size = { width: timeline.width, height: timeline.height };
  const layout = windowLayout(size, timeline.footage ?? size);
  const calloutY = layout.top + layout.recordingHeight - calloutInset;
  fs.writeFileSync(path.join(dir, backgroundFile), gradientPng(size));
  fs.writeFileSync(path.join(dir, frameFile), windowFramePng(size, layout));
  fs.writeFileSync(path.join(dir, logoFile), await logoPng(size));
  for (const folder of [calloutDir, flickDir]) {
    fs.rmSync(path.join(dir, folder), { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
  }
  for (const scene of timeline.scenes) {
    for (const callout of scene.clip ? shownCallouts(scene.clip) : []) {
      fs.writeFileSync(path.join(dir, callout.image), calloutPng(callout.text, size, calloutY));
    }
    if (scene.stills) {
      const pages = scene.stills.pages.map((page) => path.join(dir, page));
      for (let count = 1; count <= pages.length; count++) fs.writeFileSync(path.join(dir, flickImage(scene, count)), await flickPng(size, pages, count));
      if (scene.stills.callout) fs.writeFileSync(path.join(dir, stillsCalloutImage(scene)), calloutPng(scene.stills.callout, size, calloutY));
    }
  }
  const xml = path.join(dir, fcpxmlFile);
  fs.writeFileSync(xml, buildFcpxml(timeline, dir));
  return xml;
}
