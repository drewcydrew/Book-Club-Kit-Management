/// <reference types="node" />
// Publishes a DaVinci Resolve render of the marketing promo to the About page header: a muted 720p MP4 and WebM in
// public/media, and a poster from the opening title card. Afterwards, bump `?v=` in `promoVideo` in
// src/components/about/content.ts so browsers fetch the new files.
// Usage (from the repository root, with ffmpeg on PATH or FFMPEG set):
//   node --import tsx scripts/about-screenshots/publish-promo.ts [render.mp4, default the newest in PromotionalVideo/renders]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promoDir } from './scene-timeline';

const root = path.resolve(__dirname, '..', '..');
// The opening title card is fully in view at this point of the edit.
const posterSeconds = 3.4;
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';

function newestRender(): string {
  const dir = path.join(promoDir, 'renders');
  const renders = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => /\.(mp4|mov)$/i.test(name)) : [];
  if (!renders.length) throw new Error(`No render found in ${path.relative(root, dir)}. Render from Resolve into that folder, or pass the file.`);
  return path.join(dir, renders.sort((a, b) => fs.statSync(path.join(dir, b)).mtimeMs - fs.statSync(path.join(dir, a)).mtimeMs)[0]);
}

const render = path.resolve(process.argv[2] ?? newestRender());
const media = path.join(root, 'public', 'media');
const scale = 'scale=1280:720:flags=lanczos';
const run = (args: string[]) => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', render, ...args], { stdio: 'inherit' });
// Video only: the page always plays it muted, so audio and Resolve's timecode track would only add weight.
run(['-map', '0:v:0', '-map_metadata', '-1', '-vf', scale, '-r', '25', '-c:v', 'libx264', '-crf', '26', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(media, 'promo-hero.mp4')]);
run(['-map', '0:v:0', '-map_metadata', '-1', '-vf', scale, '-r', '25', '-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-row-mt', '1', '-pix_fmt', 'yuv420p', path.join(media, 'promo-hero.webm')]);
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', String(posterSeconds), '-i', render, '-frames:v', '1', '-vf', scale, '-c:v', 'libwebp', '-quality', '82', path.join(root, 'assets', 'about', 'promo-hero-poster.webp')], { stdio: 'inherit' });
console.log(`Published ${path.relative(root, render)} to public/media/promo-hero.mp4, promo-hero.webm and assets/about/promo-hero-poster.webp.`);
console.log('Bump ?v= in promoVideo in src/components/about/content.ts so browsers fetch the new files.');
