import path from 'node:path';
import { createCanvas, GlobalFonts, loadImage, Path2D } from '@napi-rs/canvas';
import { iconPaths } from '../../src/components/about/icon-paths';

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

// A phone recording stands in a phone body right of centre, leaving the left of the frame for its callouts.
// `x`/`y`/`width`/`height` are the phone body; `screen` is where the recording shows, and `scale` its size relative to the footage.
export type PhoneLayout = { x: number; y: number; width: number; height: number; bezel: number; screen: { x: number; y: number; width: number; height: number }; scale: number };
const phoneScreenHeight = 900;
const phoneCentreX = 1390;
const phoneBezel = 16;
const phoneRadius = 64;

export function phoneLayout(timeline: Size, footage: Size): PhoneLayout {
  const scale = phoneScreenHeight / footage.height;
  const width = Math.round(footage.width * scale);
  const screen = { x: Math.round(phoneCentreX - width / 2), y: Math.round((timeline.height - phoneScreenHeight) / 2), width, height: phoneScreenHeight };
  return { x: screen.x - phoneBezel, y: screen.y - phoneBezel, width: width + phoneBezel * 2, height: phoneScreenHeight + phoneBezel * 2, bezel: phoneBezel, screen, scale };
}

// Callout look. On a desktop recording the row sits across the bottom of the window; beside a phone it sits in the
// middle of the space to the phone's left, larger. `x`/`y` are the centre of the pill.
export type CalloutPlacement = { x: number; y: number; fontSize: number; maxWidth: number };
export const calloutFontSize = 42;
export const calloutInset = 62;
const sideCalloutFontSize = 50;
const pillPadding = { x: 32, y: 16 };
const pillColor = 'rgba(17, 24, 39, 0.88)';
const lineHeight = 1.3;

export function bottomPlacement(size: Size, layout: WindowLayout): CalloutPlacement {
  return { x: size.width / 2, y: layout.top + layout.recordingHeight - calloutInset, fontSize: calloutFontSize, maxWidth: size.width - 80 };
}

export function sidePlacement(size: Size, phone: PhoneLayout): CalloutPlacement {
  const margin = 90;
  return { x: Math.round((margin + phone.x - margin) / 2), y: size.height / 2, fontSize: sideCalloutFontSize, maxWidth: phone.x - margin * 2 };
}

// The callout's text broken into lines that fit its pill. The Resolve title uses the same lines, so the two match.
export function calloutLines(text: string, placement: CalloutPlacement): string[] {
  const context = createCanvas(8, 8).getContext('2d');
  context.font = `bold ${placement.fontSize}px "${calloutFont}"`;
  const room = placement.maxWidth - pillPadding.x * 2;
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && context.measureText(`${last} ${word}`).width <= room) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

// The About hero's teal-to-purple gradient with its yellow and red glows (see src/components/about/theme.ts).
const angleDegrees = 115;
const stops: [number, string][] = [[0, '#0a4d52'], [0.32, '#0e8080'], [0.72, '#5f2a86'], [1, '#a0248c']];
// Painted bottom to top. Each glow fades from its alpha at the centre to clear at `reach` of the distance to the farthest corner.
const glows = [
  { x: 0.7, y: 1, rgb: '252, 0, 0', alpha: 0.18, reach: 0.45 },
  { x: 0.88, y: 0.12, rgb: '253, 197, 22', alpha: 0.28, reach: 0.42 },
];

type Context = ReturnType<ReturnType<typeof createCanvas>['getContext']>;

export function gradientPng(size: Size): Buffer {
  const canvas = createCanvas(size.width, size.height);
  paintGradient(canvas.getContext('2d'), size);
  return canvas.toBuffer('image/png');
}

function paintGradient(context: Context, { width, height }: Size) {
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

// The app logo on a white tile, above the heading of a full-screen card. Without the tile, the logo's teal page is lost
// against the gradient.
export const logoSize = 200;
export async function logoPng(size: Size): Promise<Buffer> {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  const logo = await loadImage(logoFile);
  const left = (size.width - logoSize) / 2;
  const top = size.height / 2 - 150 - logoSize;
  context.save();
  context.shadowColor = 'rgba(8, 12, 20, 0.35)';
  context.shadowBlur = 30;
  context.shadowOffsetY = 12;
  context.fillStyle = '#ffffff';
  context.beginPath();
  context.roundRect(left, top, logoSize, logoSize, 44);
  context.fill();
  context.restore();
  // The icon file has its own margin, so it fills the tile.
  context.drawImage(logo, left, top, logoSize, logoSize);
  return canvas.toBuffer('image/png');
}

// A rounded pill sized to the text, centred on its placement, with the text inside it. The pill and its text are one
// image, so they fade together on the timeline.
export function calloutPng(text: string, size: Size, placement: CalloutPlacement): Buffer {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  context.font = `bold ${placement.fontSize}px "${calloutFont}"`;
  const lines = calloutLines(text, placement);
  const widest = Math.max(...lines.map((line) => context.measureText(line).width));
  const pillWidth = Math.min(placement.maxWidth, Math.ceil(widest) + pillPadding.x * 2);
  const pillHeight = Math.round(placement.fontSize * lineHeight * lines.length) + pillPadding.y * 2;
  // A one-line pill is fully round; a taller one keeps the same corner.
  const radius = Math.round(placement.fontSize * lineHeight) / 2 + pillPadding.y;
  context.shadowColor = 'rgba(0, 0, 0, 0.3)';
  context.shadowBlur = 24;
  context.shadowOffsetY = 8;
  context.fillStyle = pillColor;
  context.beginPath();
  context.roundRect(placement.x - pillWidth / 2, placement.y - pillHeight / 2, pillWidth, pillHeight, radius);
  context.fill();
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const lineStep = placement.fontSize * lineHeight;
  const firstLine = placement.y - ((lines.length - 1) * lineStep) / 2;
  lines.forEach((line, index) => context.fillText(line, placement.x, firstLine + index * lineStep));
  return canvas.toBuffer('image/png');
}

// The phone body: a dark rounded case with a thin rim and a shadow. The screen is cut out, and the phone goes on a
// track above its recording, so the recording shows through the opening with rounded corners.
export function phoneFramePng(size: Size, phone: PhoneLayout): Buffer {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  // The body's outer corners curve in further than its bezel is thick, so the recording's square corners (and a pixel
  // or two of scaling error along its edges) would show just outside the phone. The background is painted over that
  // margin, matching the gradient track exactly, so the recording ends at the phone's edge.
  context.save();
  const margin = 6;
  const cover = new Path2D();
  cover.rect(phone.screen.x - margin, phone.screen.y - margin, phone.screen.width + margin * 2, phone.screen.height + margin * 2);
  cover.roundRect(phone.x, phone.y, phone.width, phone.height, phoneRadius);
  context.clip(cover, 'evenodd');
  paintGradient(context, size);
  context.restore();
  context.save();
  context.shadowColor = 'rgba(8, 12, 20, 0.5)';
  context.shadowBlur = 70;
  context.shadowOffsetY = 30;
  context.fillStyle = '#111418';
  context.beginPath();
  context.roundRect(phone.x, phone.y, phone.width, phone.height, phoneRadius);
  context.fill();
  context.restore();
  context.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  context.lineWidth = 2;
  context.beginPath();
  context.roundRect(phone.x + 1, phone.y + 1, phone.width - 2, phone.height - 2, phoneRadius - 1);
  context.stroke();
  context.globalCompositeOperation = 'destination-out';
  context.beginPath();
  // The phone sits on a track above its recording, so this rounded opening also rounds off the recording's corners.
  context.roundRect(phone.screen.x, phone.screen.y, phone.screen.width, phone.screen.height, phoneRadius - phone.bezel);
  context.fill();
  return canvas.toBuffer('image/png');
}

// A chapter badge above a card's heading: the About page's icon for the chapter in a teal disc, with its number.
export type BadgeIcon = keyof typeof iconPaths;
const badgeSize = 168;
export function badgePng(size: Size, icon: BadgeIcon, number: number): Buffer {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  const cx = size.width / 2;
  const cy = size.height / 2 - 150 - logoSize / 2;
  context.save();
  context.shadowColor = 'rgba(8, 12, 20, 0.35)';
  context.shadowBlur = 30;
  context.shadowOffsetY = 12;
  const disc = context.createLinearGradient(cx - badgeSize / 2, cy - badgeSize / 2, cx + badgeSize / 2, cy + badgeSize / 2);
  disc.addColorStop(0, '#14b8a6');
  disc.addColorStop(1, '#0e6f73');
  context.fillStyle = disc;
  context.beginPath();
  context.arc(cx, cy, badgeSize / 2, 0, Math.PI * 2);
  context.fill();
  context.restore();
  const iconSize = badgeSize * 0.5;
  context.save();
  context.translate(cx - iconSize / 2, cy - iconSize / 2);
  context.scale(iconSize / 24, iconSize / 24);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.stroke(new Path2D(iconPaths[icon]));
  context.restore();
  // The number sits on a small chip at the disc's upper right.
  const chip = { x: cx + badgeSize * 0.36, y: cy - badgeSize * 0.36, r: 30 };
  context.fillStyle = '#fdc516';
  context.beginPath();
  context.arc(chip.x, chip.y, chip.r, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#1b2330';
  context.font = `bold 28px "${calloutFont}"`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(number).padStart(2, '0'), chip.x, chip.y + 1);
  return canvas.toBuffer('image/png');
}

// A plain white frame, flashed between the opening montage's cuts.
export function flashPng(size: Size): Buffer {
  const canvas = createCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size.width, size.height);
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
