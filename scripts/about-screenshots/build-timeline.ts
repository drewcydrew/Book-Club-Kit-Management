/// <reference types="node" />
// Rebuilds the DaVinci Resolve timeline for the marketing promo from its timeline.json, without recording again.
// Edit card and callout text, timings, montage cuts or the PDF flick in timeline.json, then run (from the repository root):
//   node --import tsx scripts/about-screenshots/build-timeline.ts [scene folder]
import fs from 'node:fs';
import path from 'node:path';
import { timelineFile, writeTimeline, type Timeline } from './scene-timeline';

const root = path.resolve(__dirname, '..', '..');
const dir = path.resolve(process.argv[2] ?? path.join(root, '.expo', 'about-screenshots', 'share-recording', 'promo-marketing-scenes'));
const timeline = JSON.parse(fs.readFileSync(path.join(dir, timelineFile), 'utf8')) as Timeline;
writeTimeline(dir, timeline)
  .then((xml) => console.log(`Wrote ${xml}`))
  .catch((error) => { console.error(error); process.exitCode = 1; });
