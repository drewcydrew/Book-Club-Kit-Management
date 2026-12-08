import path from 'node:path';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';

// Images for the Resolve timeline: the background gradient, the app window frame, the logo, the callout pills and
// the PDF flick. Every image is full-frame and transparent where it is not drawn, so none needs positioning in Resolve.

const root = path.resolve(__dirname, '..', '..');
const fontDir = path.join(root, 'node_modules', '@expo-google-fonts', 'dm-sans');
export const calloutFont = 'DM Sans';
GlobalFonts.registerFromPath(path.join(fontDir, '700Bold', 'DMSans_700Bold.ttf'), calloutFont);
GlobalFonts.registerFromPath(path.join(fontDir, '400Regular', 'DMSans_400Regular.ttf'), calloutFont);
const logoFile = path.join(root, 'assets', 'icon.png');

export type Size = { width: number; height: number };

// The recording sits in a browser-style window: a title bar above it and a drop shadow around both.
// `scale` is the recording's size relative to the footage, and `top` is the recording's top edge in the timeline.
export type WindowLayout = { x: number; y: number; width: number; titleBar: number; top: number; recordingHeight: number; scale: number };
const recordingScale = 0.8;
const titleBarHeight = 44;
const windowRadius = 14;

export function windowLayout(timeline: Size, footage: Size): WindowLayout {
  const width = Math.round(footage.width * recordingScale);
  const recordingHeight = Math.round(footage.height * recordingScale);
  const y = Math.round((timeline.height - recordingHeight - titleBarHeight) / 2);
  return { x: Math.round((timeline.width - width) / 2), y, width, titleBar: titleBarHeight, top: y + titleBarHeight, recordingHeight, scale: recordingScale };
}

// Callout look. The row sits across the bottom of the recording, where the baked-in pill used to be.
export const calloutFontSize = 42;
export const calloutInset = 62;
const pillPadding = { x: 32, y: 16 };
const pillColor = 'rgba(17, 24, 39, 0.88)';

// The About hero's teal-to-purple gradient with its yellow and red glows (see src/components/about/theme.ts).
const angleDegrees = 115;
const stops: [number, string][] = [[0, '#0a4d52'], [0.32, '#0e8080'], [0.72, '#5f2a86'], [1, '#a0248c']];
// Painted bottom to top. Each glow fades from its alpha at the centre to clear at `reach` of the distance to the farthest corner.
const glows = [
  { x: 0.7, y: 1, rgb: '252, 0, 0', alpha: 0.18, reach: 0.45 },
  { x: 0.88, y: 0.12, rgb: '253, 197, 22', alpha: 0.28, reach: 0.42 },
];

export function gradientPng({ width, height }: Size): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  const radians = (angleDegrees * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const linear = context.createLinearGradient(width / 2 - dx * half, height / 2 - dy * half, width / 2 + dx * half, height / 2 + dy * half);
  for (const [at, color] of stops) linear.addColorStop(at, color);
  context.fillStyle = linear;
  context.fillRect(0, 0, width, height);
  for (const glow of glows) {
    const cx = glow.x * width;
    const cy = glow.y * height;
    const farthest = Math.max(Math.hypot(cx, cy), Math.hypot(width - cx, cy), Math.hypot(cx, height - cy), Math.hypot(width - cx, height - cy));
    const radial = context.createRadialGradient(cx, cy, 0, cx, cy, glow.reach * farthest);
    radial.addColorStop(0, `rgba(${glow.rgb}, ${glow.alpha})`);
    radial.addColorStop(1, `rgba(${glow.rgb}, 0)`);
    context.fillStyle = radial;
    context.fillRect(0, 0, width, height);
  }
  return canvas.toBuffer('image/png');
}

// The window sits under the recording: a light title bar with three dots and the site address, a body the recording
// covers exactly, and a soft shadow. The body is drawn so a recording that is slightly off still has a clean edge.
export function windowFramePng(size: Size, layout: WindowLayout): Buffer {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  const height = layout.titleBar + layout.recordingHeight;
  context.save();
  context.shadowColor = 'rgba(8, 12, 20, 0.45)';
  context.shadowBlur = 60;
  context.shadowOffsetY = 24;
  context.fillStyle = '#f3f5f4';
  context.beginPath();
  context.roundRect(layout.x, layout.y, layout.width, height, [windowRadius, windowRadius, 4, 4]);
  context.fill();
  context.restore();
  context.fillStyle = '#dfe5e1';
  context.fillRect(layout.x, layout.top - 1, layout.width, 1);
  const middle = layout.y + layout.titleBar / 2;
  ['#ef6a5f', '#f5bf4f', '#61c454'].forEach((color, index) => {
    context.fillStyle = color;
    context.beginPath();
    context.arc(layout.x + 24 + index * 22, middle, 7, 0, Math.PI * 2);
    context.fill();
  });
  const pillWidth = Math.round(layout.width * 0.36);
  context.fillStyle = '#e3e8e5';
  context.beginPath();
  context.roundRect(layout.x + (layout.width - pillWidth) / 2, middle - 14, pillWidth, 28, 14);
  context.fill();
  context.fillStyle = '#4b5651';
  context.font = `400 17px "${calloutFont}"`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('bookclubparadise.app', layout.x + layout.width / 2, middle + 1);
  return canvas.toBuffer('image/png');
}

// The app logo, above the heading of a full-screen card.
export const logoSize = 200;
export async function logoPng(size: Size): Promise<Buffer> {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  const logo = await loadImage(logoFile);
  context.drawImage(logo, (size.width - logoSize) / 2, size.height / 2 - 150 - logoSize, logoSize, logoSize);
  return canvas.toBuffer('image/png');
}

// A rounded pill sized to the text, centred on the callout row. The text is a Resolve title on the track above.
export function calloutPng(text: string, size: Size, centreY: number): Buffer {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  context.font = `bold ${calloutFontSize}px "${calloutFont}"`;
  const pillWidth = Math.min(size.width - 40, Math.ceil(context.measureText(text).width) + pillPadding.x * 2);
  const pillHeight = Math.round(calloutFontSize * 1.3) + pillPadding.y * 2;
  context.shadowColor = 'rgba(0, 0, 0, 0.3)';
  context.shadowBlur = 24;
  context.shadowOffsetY = 8;
  context.fillStyle = pillColor;
  context.beginPath();
  context.roundRect((size.width - pillWidth) / 2, centreY - pillHeight / 2, pillWidth, pillHeight, pillHeight / 2);
  context.fill();
  return canvas.toBuffer('image/png');
}

// One frame of the PDF flick: the first `count` pages piled up, each a little turned and offset, the newest on top.
// The placement is seeded by position, so rebuilding gives the same pile.
const pageHeightShare = 0.8;
export async function flickPng(size: Size, pages: string[], count: number): Promise<Buffer> {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  for (let index = 0; index < count; index++) {
    const page = await loadImage(pages[index]);
    const height = size.height * pageHeightShare;
    const width = (page.width / page.height) * height;
    const turn = ((index * 7919) % 9) - 4;
    const shift = { x: (((index * 104729) % 13) - 6) * 14, y: (((index * 1299709) % 7) - 3) * 8 };
    context.save();
    context.translate(size.width / 2 + shift.x, size.height / 2 + shift.y);
    context.rotate((turn * Math.PI) / 180);
    context.shadowColor = 'rgba(8, 12, 20, 0.4)';
    context.shadowBlur = 40;
    context.shadowOffsetY = 16;
    context.fillStyle = '#ffffff';
    context.fillRect(-width / 2, -height / 2, width, height);
    context.shadowColor = 'transparent';
    context.drawImage(page, -width / 2, -height / 2, width, height);
    context.restore();
  }
  return canvas.toBuffer('image/png');
}
