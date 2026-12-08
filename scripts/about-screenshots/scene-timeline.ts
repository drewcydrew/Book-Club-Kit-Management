import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  badgePng, bottomPlacement, calloutFont, calloutLines, calloutPng, flashPng, flickPng, gradientPng, logoPng, phoneFramePng, phoneLayout,
  sidePlacement, windowFramePng, windowLayout, type BadgeIcon, type CalloutPlacement, type Size,
} from './timeline-images';
import { promoFps, zoomGraph, type Zoom } from './marketing-post';

// The marketing promo is edited in DaVinci Resolve. The recorder writes one unzoomed clip per recorded scene into
// source/, a render of each club's PDF, and a timeline.json describing the cut; writeTimeline (also run by
// build-timeline.ts) turns those into zoomed clips, images and an FCPXML timeline.

// The editable package lives in PromotionalVideo/ at the repository root. Only README.md and timeline.json there are
// tracked in git; clips and images are regenerated, and Resolve renders go in renders/.
export const promoDir = path.resolve(__dirname, '..', '..', 'PromotionalVideo');
export const timelineFile = 'timeline.json';
export const fcpxmlFile = 'book-club-paradise-promo.fcpxml';
export const pdfDir = 'pdfs';
export const sourceDir = 'source';
const backgroundFile = 'background-gradient.png';
const frameFile = 'window-frame.png';
const phoneFile = 'phone-frame.png';
const flashFile = 'flash.png';
const calloutDir = 'callouts';
const flickDir = 'flick';
// Remembers the zooms each clip was last rendered with, so an unchanged clip is not encoded again.
const renderedFile = path.join(sourceDir, 'rendered.json');

// The timeline is 1080p. Desktop scenes arrive as 1920x1200 footage; a phone scene is a tall clip about 554x1200.
export const timelineSize: Size = { width: 1920, height: 1080 };

// Each clip carries this much extra footage on both sides, so trims and transitions in Resolve have frames to use.
export const sceneHandleSeconds = 0.5;
// A cut with less recording than this after its card becomes a card on its own, with no clip. That includes the
// moment of page left after the closing card when the screencast stops, which is too short to dissolve.
const minRecordingSeconds = 1.5;
// A callout with less screen time than this, after trimming to its clip, is left out.
const minCalloutFrames = 12;
// Each montage cut starts this long before its marked moment, so the moment lands inside the cut.
// About a second each, starting half a second before the moment, so each shows a settled, zoomed-in frame.
const montageLeadSeconds = 0.5;
const montageFrames = 24;
// The white flash between montage cuts.
const flashFrames = 2;

// Look of the generated timeline.
const transitionFrames = 22;
// The montage's cuts blend with a short dissolve rather than cutting hard.
const montageTransitionFrames = 8;
const edgeFrames = 20;
const titleFont = calloutFont;
const buttonFontSize = 46;

export type Device = 'desktop' | 'phone';
// A card's badge: the app logo, or one of the About page's icons with the chapter's number.
export type Badge = 'logo' | BadgeIcon;
// A card is the title and text shown full-screen before a scene. It is added in Resolve, not baked into the footage.
// A `button` is shown on a pill under the heading, as a call to action.
export type Card = { title: string; text: string; ms: number; badge?: Badge; button?: string };
export type Shot = { start: number; card?: Card };
// A callout is the caption shown over a recording, as a pill and a title on their own tracks in Resolve.
export type Callout = { text: string; start: number; end: number };
// A zoom in seconds of the raw recording, with its point in the clip's own pixels.
export type RecordingZoom = { start: number; end: number; x: number; y: number; scale: number };
// Times are seconds in the raw recording. The recording runs from start to end; the clip file adds handles around it.
export type Recording = {
  file: string; start: number; end: number; clipStart: number; clipEnd: number; callouts: Callout[];
  device?: Device; footage?: Size; zooms?: RecordingZoom[];
};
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
    const file = path.join(dir, `${String(clips).padStart(2, '0')}-${slugOf(title)}.mp4`);
    const own = callouts
      .filter((callout) => callout.end > start && callout.start < end)
      .map((callout) => ({ text: callout.text, start: Math.max(start, callout.start), end: Math.min(end, callout.end) }));
    return { title, card: shot.card, recording: { file, start, end, clipStart: Math.max(0, start - sceneHandleSeconds), clipEnd: Math.min(total, end + sceneHandleSeconds), callouts: own } };
  });
}

// The editable description of the cut. All times are whole frames at `fps`.
// - A clip's `length` is the clip file's length; `in`/`out` mark the recording inside it, and the frames outside are
//   handles. Callout and zoom `in`/`out` use the same clip-local frames, so they stay with their moment when the clip
//   is trimmed. A zoom's `x`/`y` are in the clip's pixels (`footage`), and `scale` is its magnification.
// - `device` says whether the clip stands in the browser window or the phone.
// - The montage opens the video with quick cuts from the clips, each `frames` long from `in`, with a white flash
//   between them only if `montageFlash` is true; otherwise each cut dissolves briefly into the next.
// - A stills scene flicks through PDF page renders (paths relative to the scene folder), piling them up.
export type TimelineCard = { heading: string; text: string; frames: number; badge?: Badge; button?: string; logo?: boolean };
export type TimelineCallout = { text: string; in: number; out: number };
export type TimelineClip = { file: string; length: number; in: number; out: number; device?: Device; footage?: Size; zooms?: Zoom[]; callouts: TimelineCallout[] };
export type TimelineStills = { pages: string[]; frames: number; holdFrames: number; callout?: string };
export type TimelineScene = { title: string; card?: TimelineCard; clip?: TimelineClip; stills?: TimelineStills };
export type MontageCut = { file: string; in: number; frames: number };
export type Timeline = { name: string; fps: number; width: number; height: number; footage: Size; montage: MontageCut[]; montageFlash?: boolean; scenes: TimelineScene[] };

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
  const timelineScenes: TimelineScene[] = scenes.map(({ title, card, recording }) => {
    const local = (seconds: number) => frames(seconds) - frames(recording!.clipStart);
    return {
      title,
      ...(card && {
        card: { heading: card.title, text: card.text, frames: frames(card.ms / 1000), ...(card.badge && { badge: card.badge }), ...(card.button && { button: card.button }) },
      }),
      ...(recording && {
        clip: {
          file: path.basename(recording.file),
          length: frames(recording.clipEnd) - frames(recording.clipStart),
          in: local(recording.start),
          out: local(recording.end),
          device: recording.device ?? 'desktop',
          footage: recording.footage ?? extras.footage,
          zooms: (recording.zooms ?? []).map((zoom) => ({ in: local(zoom.start), out: local(zoom.end), x: Math.round(zoom.x), y: Math.round(zoom.y), scale: Number(zoom.scale.toFixed(2)) })),
          callouts: recording.callouts.map((callout) => ({ text: callout.text, in: local(callout.start), out: local(callout.end) })),
        },
      }),
    };
  });
  if (extras.flick?.pages.length) {
    const flick: TimelineScene = { title: 'Every club', stills: { pages: extras.flick.pages, frames: 11, holdFrames: 55, callout: extras.flick.callout } };
    const last = timelineScenes[timelineScenes.length - 1];
    timelineScenes.splice(last && !last.clip ? timelineScenes.length - 1 : timelineScenes.length, 0, flick);
  }
  return { name, fps: promoFps, ...timelineSize, footage: extras.footage, montage, montageFlash: false, scenes: timelineScenes };
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const slugOf = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Where a clip stands on the timeline, and where its callouts go. Older timelines have no per-clip footage or device,
// so they fall back to the timeline's footage in the browser window.
type ClipView = { footage: Size; device: Device; scale: number; centre: { x: number; y: number }; callouts: CalloutPlacement };
function clipView(timeline: Timeline, clip: TimelineClip): ClipView {
  const size = { width: timeline.width, height: timeline.height };
  const footage = clip.footage ?? timeline.footage ?? size;
  if (clip.device === 'phone') {
    const phone = phoneLayout(size, footage);
    const centre = { x: phone.screen.x + phone.screen.width / 2, y: phone.screen.y + phone.screen.height / 2 };
    return { footage, device: 'phone', scale: phone.scale, centre, callouts: sidePlacement(size, phone) };
  }
  const layout = windowLayout(size, footage);
  return { footage, device: 'desktop', scale: layout.scale, centre: { x: layout.x + layout.width / 2, y: layout.top + layout.recordingHeight / 2 }, callouts: bottomPlacement(size, layout) };
}

// The badge on each card, numbered by chapter. The logo has no number.
function cardBadges(timeline: Timeline): Map<TimelineScene, { badge: Badge; image: string }> {
  const badges = new Map<TimelineScene, { badge: Badge; image: string }>();
  let chapter = 0;
  for (const scene of timeline.scenes) {
    const badge = scene.card?.badge ?? (scene.card?.logo ? 'logo' : undefined);
    if (!badge) continue;
    if (badge === 'logo') badges.set(scene, { badge, image: 'logo.png' });
    else badges.set(scene, { badge, image: `badge-${String(++chapter).padStart(2, '0')}-${badge}.png` });
  }
  return badges;
}

// The call to action under a card's heading sits below the middle of the frame.
const buttonPlacement = (timeline: Timeline): CalloutPlacement => ({ x: timeline.width / 2, y: timeline.height / 2 + 130, fontSize: buttonFontSize, maxWidth: timeline.width - 200 });
const buttonImage = (scene: TimelineScene) => `${calloutDir}/${slugOf(scene.title)}-button.png`;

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

// Items of the main storyline. Neighbours in the same group (montage cuts and flashes, flick stills) cut hard; all others dissolve.
type Item = { frames: number; group?: string } & (
  | { kind: 'edge' }
  | { kind: 'card'; scene: TimelineScene; card: TimelineCard; id: number }
  | { kind: 'clip'; title: string; asset: string; start: number; clip: TimelineClip; callouts: ShownCallout[] }
  | { kind: 'still'; asset: string; name: string; callout?: { text: string; image: string; frames: number } }
);

// Track layout after import:
//   V1  the background gradient, the whole length of the timeline
//   V2  the app window under each desktop recording, and the logo or chapter badge on each card
//   V3  the storyline: montage, cards, recordings and the PDF flick, with a cross dissolve between sections
//   V4  callout pills (and the closing card's button), attached to their item so they move with it
//   V5  callout text, as editable titles over the pills
//   V6  the phone, over its recording so the opening rounds the recording's corners
// The frames and badges span the dissolves either side of their item, so they are in place while it fades.
// The timeline opens and closes on a moment of bare gradient. Each recording ends half a transition early, so the
// dissolve's tail plays recorded frames rather than the next page.
export function buildFcpxml(timeline: Timeline, dir: string): string {
  const { fps } = timeline;
  const at = (frames: number) => `${frames}/${fps}s`;
  const half = transitionFrames / 2;
  // Positions are a percentage of the frame height, measured from the centre, with y up.
  const percent = (value: number) => Number(((value / timeline.height) * 100).toFixed(3));
  const position = (x: number, y: number) => `${percent(x - timeline.width / 2)} ${percent(timeline.height / 2 - y)}`;
  const src = (file: string) => escapeXml(pathToFileURL(path.join(dir, file)).href);
  const assets: string[] = [];
  const still = (id: string, file: string) => assets.push(`    <asset id="${id}" name="${escapeXml(path.basename(file))}" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(file)}"/></asset>`);
  // Each footage size gets a format; the timeline's own footage is r1.
  const footageFormats = new Map<string, string>();
  const formats: string[] = [];
  const formatFor = (size: Size) => {
    const key = `${size.width}x${size.height}`;
    if (!footageFormats.has(key)) {
      const id = footageFormats.size ? `f${footageFormats.size + 1}` : 'r1';
      footageFormats.set(key, id);
      formats.push(`    <format id="${id}" name="FFVideoFormat${key}p${fps}" frameDuration="1/${fps}s" width="${size.width}" height="${size.height}"/>`);
    }
    return footageFormats.get(key)!;
  };
  formatFor(timeline.footage ?? timelineSize);
  const clips = new Map(timeline.scenes.flatMap((scene) => (scene.clip ? [[scene.clip.file, scene.clip] as const] : [])));
  const clipAssets = new Map<string, string>();
  const clipAsset = (clip: TimelineClip) => {
    if (!clipAssets.has(clip.file)) {
      const id = `a${clipAssets.size + 1}`;
      clipAssets.set(clip.file, id);
      if (!fs.existsSync(path.join(dir, clip.file))) console.warn(`Timeline clip ${clip.file} is missing from ${dir}.`);
      const format = formatFor(clipView(timeline, clip).footage);
      assets.push(`    <asset id="${id}" name="${escapeXml(clip.file)}" start="0s" duration="${at(clip.length)}" hasVideo="1" format="${format}"><media-rep kind="original-media" src="${src(clip.file)}"/></asset>`);
    }
    return clipAssets.get(clip.file)!;
  };
  const badges = cardBadges(timeline);
  const badgeAssets = new Map<string, string>();
  const badgeAsset = (image: string) => {
    if (!badgeAssets.has(image)) {
      badgeAssets.set(image, `b${badgeAssets.size + 1}`);
      still(badgeAssets.get(image)!, image);
    }
    return badgeAssets.get(image)!;
  };

  const items: Item[] = [{ kind: 'edge', frames: edgeFrames }];
  (timeline.montage ?? []).forEach((cut, index) => {
    const clip = clips.get(cut.file);
    if (!clip) throw new Error(`Montage clip ${cut.file} is not one of the timeline's clips.`);
    if (index > 0 && timeline.montageFlash) items.push({ kind: 'still', group: 'montage', frames: flashFrames, asset: 'flash', name: 'Flash' });
    items.push({ kind: 'clip', group: 'montage', frames: cut.frames, title: 'Montage', asset: clipAsset(clip), start: cut.in, clip, callouts: [] });
  });
  timeline.scenes.forEach((scene, index) => {
    if (scene.card) {
      if (scene.card.frames < transitionFrames) throw new Error(`The "${scene.title}" card is shorter than a transition (${transitionFrames} frames).`);
      if (scene.card.button) still(`k${index + 1}p`, buttonImage(scene));
      items.push({ kind: 'card', frames: scene.card.frames, scene, card: scene.card, id: index + 1 });
    }
    if (scene.clip) {
      const { file, in: start, out } = scene.clip;
      const end = out - half;
      if (end - start < transitionFrames) throw new Error(`${file} needs a recording longer than a transition.`);
      const asset = clipAsset(scene.clip);
      const callouts = shownCallouts(scene.clip);
      callouts.forEach((callout, number) => still(`${asset}p${number + 1}`, callout.image));
      items.push({ kind: 'clip', frames: end - start, title: scene.title, asset, start, clip: scene.clip, callouts });
    }
    if (scene.stills) {
      const { pages, frames, holdFrames, callout } = scene.stills;
      const total = frames * (pages.length - 1) + holdFrames;
      pages.forEach((_, page) => {
        const asset = `s${index + 1}-${page + 1}`;
        still(asset, flickImage(scene, page + 1));
        const shown = page === 0 && callout ? { text: callout, image: stillsCalloutImage(scene), frames: total } : undefined;
        if (shown) still(`${asset}p`, shown.image);
        items.push({ kind: 'still', group: `stills${index}`, frames: page === pages.length - 1 ? holdFrames : frames, asset, name: 'PDF', callout: shown });
      });
    }
  });
  items.push({ kind: 'edge', frames: edgeFrames });
  const total = items.reduce((sum, item) => sum + item.frames, 0);
  // The dissolve between two neighbours, in frames: a short one inside the montage, none between flick stills or
  // into and out of a montage flash, and the full length everywhere else.
  const dissolves = (left: Item | undefined, right: Item | undefined) => {
    if (!left || !right) return 0;
    if (left.group && left.group === right.group) {
      const flash = (item: Item) => item.kind === 'still' && item.asset === 'flash';
      return left.group === 'montage' && !flash(left) && !flash(right) ? montageTransitionFrames : 0;
    }
    return transitionFrames;
  };

  // A full-frame image under a storyline item (lane -1), stretched over the dissolves either side so it is in place
  // while its item fades in and out. `base` is the item's own start time, which anchored offsets are measured in.
  // It carries no opacity keyframes: Resolve imports FCPXML `adjust-blend` keyframes as a fixed 0% opacity, which
  // hid every frame and logo. Fades on these clips are added in Resolve with their fade handles.
  const underlay = (ref: string, name: string, base: number, frames: number, before: number, after: number, lane = -1) => {
    const lead = before / 2;
    const length = frames + lead + after / 2;
    return [`              <video ref="${ref}" lane="${lane}" name="${name}" offset="${at(base - lead)}" start="0s" duration="${at(length)}"/>`];
  };
  // A pill (lane 1) and its text (lane 2), placed together. Lines match the pill's own wrapping.
  const overlay = (id: string, name: string, text: string, pill: string, offset: number, frames: number, placement: CalloutPlacement) => [
    `              <video ref="${pill}" lane="1" name="${name} pill" offset="${at(offset)}" start="0s" duration="${at(frames)}"/>`,
    `              <title ref="r3" lane="2" name="${escapeXml(text)}" offset="${at(offset)}" start="3600s" duration="${at(frames)}">`,
    `                <text><text-style ref="${id}">${escapeXml(calloutLines(text, placement).join('\n'))}</text-style></text>`,
    `                <text-style-def id="${id}"><text-style font="${calloutFont}" fontSize="${placement.fontSize}" fontFace="Bold" fontColor="1 1 1 1" alignment="center"/></text-style-def>`,
    `                <adjust-transform position="${position(placement.x, placement.y)}"/>`,
    '              </title>',
  ];

  const spine: string[] = [];
  let offset = 0;
  items.forEach((item, index) => {
    const before = dissolves(items[index - 1], item);
    const after = dissolves(item, items[index + 1]);
    if (before) spine.push(`            <transition name="Cross Dissolve" offset="${at(offset - before / 2)}" duration="${at(before)}"><filter-video ref="r4" name="Cross Dissolve"/></transition>`);
    if (item.kind === 'edge') {
      // The background hangs off the opening gap, at the bottom of the stack, and runs to the end.
      const background = index === 0 ? `\n              <video ref="bg" lane="-2" name="Background gradient" offset="3600s" start="0s" duration="${at(total)}"/>\n            ` : '';
      spine.push(`            <gap name="Gap" offset="${at(offset)}" start="3600s" duration="${at(item.frames)}">${background}</gap>`);
    } else if (item.kind === 'card') {
      const { heading, text, frames, button } = item.card;
      const headingStyle = `ts${item.id}a`;
      const bodyStyle = `ts${item.id}b`;
      const badge = badges.get(item.scene);
      const base = 3600 * fps;
      spine.push([
        `            <title ref="r3" name="${escapeXml(heading)}" offset="${at(offset)}" start="3600s" duration="${at(frames)}">`,
        `              <text><text-style ref="${headingStyle}">${escapeXml(heading)}</text-style>${text ? `<text-style ref="${bodyStyle}">\n${escapeXml(text)}</text-style>` : ''}</text>`,
        `              <text-style-def id="${headingStyle}"><text-style font="${titleFont}" fontSize="96" fontFace="Bold" fontColor="1 1 1 1" alignment="center"/></text-style-def>`,
        ...(text ? [`              <text-style-def id="${bodyStyle}"><text-style font="${titleFont}" fontSize="48" fontFace="Regular" fontColor="1 1 1 0.9" alignment="center"/></text-style-def>`] : []),
        ...(badge ? underlay(badgeAsset(badge.image), badge.badge === 'logo' ? 'Logo' : 'Chapter badge', base, frames, before, after) : []),
        ...(button ? overlay(`ts${item.id}c`, 'Button', button, `k${item.id}p`, base, frames, buttonPlacement(timeline)) : []),
        `              <marker start="3600s" duration="${at(1)}" value="${escapeXml(heading)}"/>`,
        '            </title>',
      ].join('\n'));
    } else if (item.kind === 'clip') {
      const view = clipView(timeline, item.clip);
      if (item.start < before / 2 || item.start + item.frames + after / 2 > item.clip.length) {
        throw new Error(`${item.clip.file} needs ${Math.max(before, after) / 2} frames of handle around ${item.title} for its dissolves.`);
      }
      // Resolve fits mismatched footage to the timeline first; the transform then scales from that fitted size.
      const fitted = Math.min(timeline.width / view.footage.width, timeline.height / view.footage.height);
      const scale = Number((view.scale / fitted).toFixed(4));
      const format = formatFor(view.footage);
      // Resolve moves a clip sideways by the offset times the clip's fitted width over the timeline's width, so a clip
      // narrower than the frame (the phone) would land well short of its place; the offset is divided by that share.
      // Vertical offsets come through as written. Measured on an import into Resolve.
      const widthShare = (view.footage.width * fitted) / timeline.width;
      const clipPosition = `${percent((view.centre.x - timeline.width / 2) / widthShare)} ${percent(timeline.height / 2 - view.centre.y)}`;
      // Callouts are anchored in the clip's own time, which counts frames from the start of the clip file.
      spine.push([
        `            <asset-clip ref="${item.asset}" name="${escapeXml(item.title)}" offset="${at(offset)}" start="${at(item.start)}" duration="${at(item.frames)}" format="${format}" tcFormat="NDF">`,
        `              <adjust-transform position="${clipPosition}" scale="${scale} ${scale}"/>`,
        // The window sits under its recording. The phone sits above it (lane 3, over the callouts beside it), so its
        // rounded screen opening covers the recording's square corners.
        ...(view.device === 'phone'
          ? underlay('phone', 'Phone', item.start, item.frames, before, after, 3)
          : underlay('frame', 'Window frame', item.start, item.frames, before, after)),
        ...item.callouts.flatMap((shown, number) => overlay(`${item.asset}c${number + 1}`, 'Callout', shown.text, `${item.asset}p${number + 1}`, shown.in, shown.out - shown.in, view.callouts)),
        '            </asset-clip>',
      ].join('\n'));
    } else {
      // The flick's callout starts once the dissolve in is done and ends as the dissolve out begins.
      const placement = bottomPlacement(timeline, windowLayout(timeline, timeline.footage ?? timelineSize));
      const shown = item.callout ? overlay(`${item.asset}c`, 'Callout', item.callout.text, `${item.asset}p`, half, item.callout.frames - transitionFrames, placement) : [];
      spine.push(shown.length
        ? [`            <video ref="${item.asset}" name="${item.name}" offset="${at(offset)}" start="0s" duration="${at(item.frames)}">`, ...shown, '            </video>'].join('\n')
        : `            <video ref="${item.asset}" name="${item.name}" offset="${at(offset)}" start="0s" duration="${at(item.frames)}"/>`);
    }
    offset += item.frames;
  });

  // Only images the timeline uses are listed, so Resolve reports no missing media.
  const usesPhone = items.some((item) => item.kind === 'clip' && item.clip.device === 'phone');
  const usesFlash = items.some((item) => item.kind === 'still' && item.asset === 'flash');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE fcpxml>',
    '<fcpxml version="1.9">',
    '  <resources>',
    `    <format id="r0" name="FFVideoFormat${timeline.width}x${timeline.height}p${fps}" frameDuration="1/${fps}s" width="${timeline.width}" height="${timeline.height}"/>`,
    ...formats,
    `    <format id="r2" name="FFVideoFormatRateUndefined" width="${timeline.width}" height="${timeline.height}"/>`,
    '    <effect id="r3" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>',
    '    <effect id="r4" name="Cross Dissolve" uid="FxPlug:4731E73A-8DAC-4113-9A30-AE85B1761265"/>',
    `    <asset id="bg" name="Background gradient" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(backgroundFile)}"/></asset>`,
    `    <asset id="frame" name="Window frame" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(frameFile)}"/></asset>`,
    ...(usesPhone ? [`    <asset id="phone" name="Phone" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(phoneFile)}"/></asset>`] : []),
    ...(usesFlash ? [`    <asset id="flash" name="Flash" start="0s" duration="0s" hasVideo="1" format="r2"><media-rep kind="original-media" src="${src(flashFile)}"/></asset>`] : []),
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
  const generated = new Set([timelineFile, fcpxmlFile, backgroundFile, frameFile, phoneFile, flashFile, 'logo.png', 'review.mp4', pdfDir, calloutDir, flickDir, sourceDir]);
  for (const name of fs.readdirSync(dir)) {
    if (generated.has(name) || /^\d{2}-[a-z0-9-]+\.mp4$/.test(name) || /^badge-[a-z0-9-]+\.png$/.test(name)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  }
}

// Renders each clip from its unzoomed source with the zooms in timeline.json. A clip whose source and zooms are
// unchanged since its last render is kept; a clip with no zooms is a copy of its source.
function renderClips(dir: string, timeline: Timeline) {
  const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
  const recordFile = path.join(dir, renderedFile);
  const rendered: Record<string, string> = fs.existsSync(recordFile) ? JSON.parse(fs.readFileSync(recordFile, 'utf8')) : {};
  for (const scene of timeline.scenes) {
    const clip = scene.clip;
    if (!clip) continue;
    const source = path.join(dir, sourceDir, clip.file);
    const output = path.join(dir, clip.file);
    if (!fs.existsSync(source)) {
      if (clip.zooms?.length) console.warn(`${path.join(sourceDir, clip.file)} is missing, so ${clip.file} keeps its current zooms.`);
      continue;
    }
    const key = JSON.stringify({ zooms: clip.zooms ?? [], source: fs.statSync(source).mtimeMs });
    if (rendered[clip.file] === key && fs.existsSync(output)) continue;
    const footage = clipView(timeline, clip).footage;
    const graph = zoomGraph(clip.zooms ?? [], footage.width, footage.height);
    if (!graph) fs.copyFileSync(source, output);
    else {
      execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', source, '-vf', graph, '-an', '-r', String(promoFps), '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output], { stdio: 'inherit' });
    }
    rendered[clip.file] = key;
    console.log(`Rendered ${clip.file}${graph ? ` with ${clip.zooms!.length} zoom${clip.zooms!.length === 1 ? '' : 's'}` : ''}.`);
  }
  fs.writeFileSync(recordFile, `${JSON.stringify(rendered, null, 2)}\n`);
}

// Renders the clips, writes every image the timeline uses, then the FCPXML. timeline.json itself is written only by the recorder.
export async function writeTimeline(dir: string, timeline: Timeline): Promise<string> {
  const size = { width: timeline.width, height: timeline.height };
  if (fs.existsSync(path.join(dir, sourceDir))) renderClips(dir, timeline);
  fs.writeFileSync(path.join(dir, backgroundFile), gradientPng(size));
  fs.writeFileSync(path.join(dir, frameFile), windowFramePng(size, windowLayout(size, timeline.footage ?? size)));
  const phoneClip = timeline.scenes.find((scene) => scene.clip?.device === 'phone')?.clip;
  if (phoneClip) fs.writeFileSync(path.join(dir, phoneFile), phoneFramePng(size, phoneLayout(size, clipView(timeline, phoneClip).footage)));
  fs.writeFileSync(path.join(dir, flashFile), flashPng(size));
  for (const name of fs.readdirSync(dir)) if (/^badge-[a-z0-9-]+\.png$/.test(name)) fs.rmSync(path.join(dir, name));
  for (const [, { badge, image }] of cardBadges(timeline)) {
    const number = Number(/^badge-(\d+)/.exec(image)?.[1] ?? 0);
    fs.writeFileSync(path.join(dir, image), badge === 'logo' ? await logoPng(size) : badgePng(size, badge, number));
  }
  for (const folder of [calloutDir, flickDir]) {
    fs.rmSync(path.join(dir, folder), { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
  }
  const flickPlacement = bottomPlacement(size, windowLayout(size, timeline.footage ?? size));
  for (const scene of timeline.scenes) {
    if (scene.card?.button) fs.writeFileSync(path.join(dir, buttonImage(scene)), calloutPng(scene.card.button, size, buttonPlacement(timeline)));
    if (scene.clip) {
      const placement = clipView(timeline, scene.clip).callouts;
      for (const callout of shownCallouts(scene.clip)) fs.writeFileSync(path.join(dir, callout.image), calloutPng(callout.text, size, placement));
    }
    if (scene.stills) {
      const pages = scene.stills.pages.map((page) => path.join(dir, page));
      for (let count = 1; count <= pages.length; count++) fs.writeFileSync(path.join(dir, flickImage(scene, count)), await flickPng(size, pages, count));
      if (scene.stills.callout) fs.writeFileSync(path.join(dir, stillsCalloutImage(scene)), calloutPng(scene.stills.callout, size, flickPlacement));
    }
  }
  const xml = path.join(dir, fcpxmlFile);
  fs.writeFileSync(xml, buildFcpxml(timeline, dir));
  return xml;
}
