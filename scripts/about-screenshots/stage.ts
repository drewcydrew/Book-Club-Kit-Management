/// <reference types="node" />
// A filmed session of the app, shared by the promo recordings (story.ts and demo-story.ts): a visible pointer, taps, scrolls and
// named moments, saved as one video per take.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { base, evaluate, open, requireFfmpeg, sleep, waitFor, type Box, type Client } from './harness';

const density = 2;
const fps = 50;
const views = {
  phone: { width: 414, height: 896 },
  slate: { width: 1194, height: 834 }, // a tablet held sideways
  broad: { width: 1376, height: 1032 }, // a large tablet held sideways: wide enough for the two-column member pages
  tablet: { width: 1032, height: 1376 }, // a 13-inch iPad held upright, the size of the App Store screenshots
  desk: { width: 1600, height: 1000 }, // a desktop monitor
};
export type View = keyof typeof views;

// A pointer, or a fingertip on a touch screen, with a gold ripple on each press. Runs before each page's own scripts.
export const pointerScript = `(() => {
  const install = () => {
    const style = document.createElement('style');
    style.textContent = '*{caret-color:transparent!important;cursor:none!important}'
      + '#demo-cursor{position:fixed;left:0;top:0;width:34px;height:34px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 3px 5px rgba(0,0,0,.35))}'
      + '#demo-cursor.touch{width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(255,255,255,.55);border:2px solid rgba(17,24,39,.45);box-sizing:border-box}#demo-cursor.touch svg{display:none}'
      + '#demo-cursor.touch::after{content:"";position:absolute;inset:0;border-radius:50%;background:rgba(13,128,128,.5);opacity:0;transition:opacity .12s}#demo-cursor.touch.down::after{opacity:1}'
      + '.demo-ripple{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:4px solid #fdc516;pointer-events:none;z-index:2147483646;animation:demo-ripple .7s ease-out forwards}'
      + '@keyframes demo-ripple{from{transform:scale(.3);opacity:1}to{transform:scale(1.8);opacity:0}}';
    document.head.append(style);
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24"><path d="M5 3l14 8-6 2-3 6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    cursor.classList.toggle('touch', innerWidth < 1250);
    cursor.style.transform = 'translate(' + innerWidth * .6 + 'px,' + innerHeight * .7 + 'px)';
    document.body.append(cursor);
    addEventListener('mousemove', (event) => { cursor.style.transform = 'translate(' + event.clientX + 'px,' + event.clientY + 'px)'; }, true);
    addEventListener('mouseup', () => cursor.classList.remove('down'), true);
    addEventListener('mousedown', (event) => {
      cursor.classList.add('down');
      const ripple = document.createElement('div');
      ripple.className = 'demo-ripple';
      Object.assign(ripple.style, { left: event.clientX + 'px', top: event.clientY + 'px' });
      document.body.append(ripple);
      setTimeout(() => ripple.remove(), 800);
    }, true);
  };
  if (document.body) install(); else addEventListener('DOMContentLoaded', install);
})()`;

// The first visible control whose label or text matches. A label's trailing state (", activate for…") is ignored.
export const control = (match: string | RegExp) => `[...document.querySelectorAll('[role=button],[role=menuitem],[role=tab],[role=radio],[role=link],[role=switch],[role=checkbox],a,button,input')].find((item) => {
  const box = item.getBoundingClientRect();
  if (!box.width || !box.height || getComputedStyle(item).visibility === 'hidden') return false;
  const names = [(item.getAttribute('aria-label') || '').replace(/, activate for \\w+$/, ''), (item.innerText || '').trim()];
  return names.some((name) => ${match instanceof RegExp ? `${match}.test(name)` : `name === ${JSON.stringify(match)}`});
})`;
// The innermost element showing this text, for things that are not controls.
export const words = (match: RegExp) => `[...document.querySelectorAll('body *')].filter((item) => ${match}.test((item.innerText || '').trim()) && item.getBoundingClientRect().width).at(-1)`;

export type Stage = ReturnType<typeof createStage>;

// `sourceDir` is where takes are written. `stillsDir`, if given, gets a picture at every mark.
export function createStage(client: Client, { frameRoot, sourceDir, stillsDir }: { frameRoot: string; sourceDir: string; stillsDir?: string }) {
  let view: View = 'desk';
  let pointer = { x: 0, y: 0 };
  let take: { name: string; dir: string; times: number[]; marks: Record<string, number>; view: View } | null = null;
  const send = (params: Record<string, unknown>) => client.send('Input.dispatchMouseEvent', params);
  client.onScreencastFrame((frame) => {
    void client.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
    if (!take) return;
    fs.writeFileSync(path.join(take.dir, `${String(take.times.length).padStart(6, '0')}.jpg`), Buffer.from(frame.data, 'base64'));
    take.times.push(frame.metadata.timestamp ?? Date.now() / 1000);
  });

  const run = <T,>(script: string) => evaluate<T>(client, script);
  const until = (script: string, label: string) => waitFor(client, script, label);
  const shows = (finder: string, label = finder) => until(`!!(${finder})`, label);
  const boxOf = (finder: string) => run<Box | null>(`(() => { const item = ${finder}; if (!item) return null; const { top, left, width, height } = item.getBoundingClientRect(); return { top, left, width, height }; })()`);

  async function useView(next: View) {
    view = next;
    await client.send('Emulation.setDeviceMetricsOverride', { ...views[next], deviceScaleFactor: density, mobile: next === 'phone' });
    pointer = { x: views[next].width * 0.6, y: views[next].height * 0.7 };
  }
  async function go(url: string, ready: string) {
    await open(client, `${base}${url}`);
    await shows(ready, url);
    await until('[...document.images].every((image) => image.complete)', 'images');
    await run('document.fonts.ready.then(() => true)');
    await sleep(1200);
  }
  // Eased and driven by the clock, so a move keeps its pace when a step is late.
  async function moveTo(x: number, y: number, ms = 600, buttons = 0) {
    const from = pointer;
    const begun = performance.now();
    for (;;) {
      const t = Math.min(1, (performance.now() - begun) / ms);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      await send({ type: 'mouseMoved', x: from.x + (x - from.x) * eased, y: from.y + (y - from.y) * eased, ...(buttons ? { button: 'left', buttons } : {}) });
      if (t === 1) break;
      await sleep(8);
    }
    pointer = { x, y };
  }
  async function press() {
    await send({ type: 'mousePressed', ...pointer, button: 'left', clickCount: 1 });
    await sleep(70);
    await send({ type: 'mouseReleased', ...pointer, button: 'left', clickCount: 1 });
  }
  async function over(finder: string, ms = 600) {
    const box = await boxOf(finder);
    if (!box) throw new Error(`Not on screen: ${finder}`);
    await moveTo(box.left + box.width / 2, box.top + box.height / 2, ms);
    return box;
  }
  // Holds the mouse down on one thing and lets go over another. `as` names the moment it is picked up.
  async function drag(from: string, to: string, { as, ms = 1100, wait = 900 }: { as?: string; ms?: number; wait?: number } = {}) {
    await over(from, 650);
    await sleep(160);
    if (as) await mark(as);
    await send({ type: 'mousePressed', ...pointer, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(160);
    const box = await boxOf(to);
    if (!box) throw new Error(`Not on screen: ${to}`);
    await moveTo(box.left + box.width * 0.35, box.top + box.height / 2, ms, 1);
    await sleep(350);
    if (as) await mark(`${as}Drop`);
    await send({ type: 'mouseReleased', ...pointer, button: 'left', clickCount: 1 });
    await sleep(wait);
  }
  async function mark(name: string) {
    if (!take) return;
    take.marks[name] = Date.now() / 1000;
  }
  // Moves to a control and presses it. `as` names the moment of the press.
  async function tap(match: string | RegExp, { as, ms = 650, wait = 900, finder = control(match) }: { as?: string; ms?: number; wait?: number; finder?: string } = {}) {
    await shows(finder, String(match));
    const box = await over(finder, ms);
    await sleep(140);
    if (as) await mark(as);
    await press();
    await sleep(wait);
    return box;
  }
  async function scrollBy(dy: number, ms = 800, dx = 0) {
    const begun = performance.now();
    let done = 0;
    for (;;) {
      const t = Math.min(1, (performance.now() - begun) / ms);
      const eased = t * t * (3 - 2 * t);
      const step = Math.round((dy || dx) * eased) - done;
      if (step) { await send({ type: 'mouseWheel', ...pointer, deltaX: dx ? step : 0, deltaY: dy ? step : 0 }); done += step; }
      if (t === 1) break;
      await sleep(10);
    }
    await sleep(250);
  }
  async function scrollTo(finder: string, top: number, ms = 900) {
    const box = await boxOf(finder);
    if (!box) throw new Error(`Not on the page: ${finder}`);
    if (Math.abs(box.top - top) > 8) await scrollBy(box.top - top, ms);
  }
  async function start(name: string) {
    const dir = path.join(frameRoot, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const { width, height } = views[view];
    // Anything opened by script rather than the mouse would show a keyboard focus ring.
    await run('document.activeElement && document.activeElement.blur(); true');
    take = { name, dir, times: [], marks: {}, view };
    await client.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: width * density, maxHeight: height * density, everyNthFrame: 1 });
    await sleep(500);
  }
  async function stop() {
    if (!take) return;
    const done = take;
    const ended = Date.now() / 1000;
    await sleep(200);
    take = null;
    await client.send('Page.stopScreencast');
    const { name, dir, times, marks } = done;
    const width = views[done.view].width * density;
    const height = views[done.view].height * density;
    const file = (index: number) => `${String(index).padStart(6, '0')}.jpg`;
    const lines = times.flatMap((time, index) => [`file '${file(index)}'`, `duration ${Math.max(0.001, (times[index + 1] ?? ended) - time).toFixed(4)}`]);
    fs.writeFileSync(path.join(dir, 'list.txt'), [...lines, `file '${file(times.length - 1)}'`].join('\n'));
    const out = path.join(sourceDir, `${name}.mp4`);
    execFileSync(requireFfmpeg(), ['-y', '-loglevel', 'error', '-f', 'concat', '-i', path.join(dir, 'list.txt'),
      '-vf', `fps=${fps},scale=${width}:${height}:out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-crf', '19', '-preset', 'fast', '-g', '25',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', out], { stdio: 'inherit' });
    const seconds = Number((ended - times[0]).toFixed(2));
    const info = { view: done.view, width, height, fps, seconds, marks: Object.fromEntries(Object.entries(marks).map(([key, time]) => [key, Number((time - times[0]).toFixed(2))])) };
    fs.writeFileSync(out.replace(/mp4$/, 'json'), `${JSON.stringify(info, null, 2)}\n`);
    const gaps = times.slice(1).map((time, index) => time - times[index]).filter((gap) => gap < 0.15).sort((a, b) => a - b);
    console.log(`${name}: ${seconds} s, ${times.length} frames, while moving ${Math.round(1000 * (gaps[gaps.length >> 1] ?? 0))} ms a frame (slowest tenth ${Math.round(1000 * (gaps[Math.floor(gaps.length * 0.9)] ?? 0))} ms), ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
    console.log(`  ${JSON.stringify(info.marks)}`);
    if (stillsDir) {
      fs.mkdirSync(stillsDir, { recursive: true });
      for (const [key, time] of Object.entries(info.marks)) {
        execFileSync(requireFfmpeg(), ['-y', '-loglevel', 'error', '-ss', String(Math.min(seconds - 0.1, time + 0.05)), '-i', out, '-frames:v', '1', '-vf', 'scale=iw/2:-1', path.join(stillsDir, `${name}-${String(Math.round(time * 100)).padStart(5, '0')}-${key}.jpg`)], { stdio: 'inherit' });
      }
    }
  }
  return { client, run, until, shows, boxOf, useView, go, moveTo, over, mark, tap, drag, scrollBy, scrollTo, start, stop };
}

export const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
// Every control that matches, and the last of them.
export const all = (match: string | RegExp) => control(match).replace('].find((item)', '].filter((item)');
export const last = (match: string | RegExp) => `${all(match)}.at(-1)`;
