/// <reference types="node" />
// Builds the App Store images from the captures in captures/.
//
//   node --import tsx AppStoreAssets/source/build.ts [scene] [iphone|ipad]
//
// Writes html/<device>-<scene>.html and ../final/<folder>/<nn>-<scene>.png. Then run contact-sheets.py to check them.
// Capture the app screens first with scripts/about-screenshots/store-capture.ts.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { base, connect, evaluate, launchChrome, mime, port, sleep } from '../../scripts/about-screenshots/harness';
import { scenes, type Device, type Scene } from './scenes';

const here = __dirname;
// Output folder -> size accepted by App Store Connect. `design` is the layout width the page is drawn at before scaling.
const OUTPUTS: Record<string, { device: Device; size: [number, number]; design: number }> = {
  iphone: { device: 'iphone', size: [1242, 2688], design: 1242 }, // iPhone 6.5"
  'iphone-6.3': { device: 'iphone', size: [1206, 2622], design: 1242 }, // iPhone 6.1" / 6.3"
  ipad: { device: 'ipad', size: [2064, 2752], design: 2064 }, // iPad 13"
};
const [onlyScene, onlyDevice] = process.argv.slice(2);

const headline = (device: Device, scene: Scene) => (Array.isArray(scene.headline) ? scene.headline : scene.headline[device]);

const page = (device: Device, scene: Scene) => `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="../store.css"></head>
<body class="${device}">
  <div class="glow yellow"></div><div class="glow teal"></div><div class="glow pink"></div><div class="dots"></div>
  <div class="ring" style="width:1500px;height:1500px;left:-700px;top:-650px"></div>
  <div class="ring" style="width:900px;height:900px;right:-420px;top:780px"></div>
  <div class="copy">
    <div class="brand"><img src="../logo.png" alt="">Book Club Paradise</div>
    <div class="eyebrow">${scene.icon}${scene.label}</div>
    <h1>${headline(device, scene)[0]}<br><span class="hl">${headline(device, scene)[1]}</span></h1>
    <p>${scene.sub[device]}</p>
  </div>
  ${scene[device]}
</body></html>`;

// The pages are served from this folder only, so Chrome loads nothing from anywhere else.
function serveHere(): Promise<http.Server> {
  const server = http.createServer((request, response) => {
    const file = path.resolve(here, `.${decodeURIComponent(new URL(request.url ?? '/', base).pathname)}`);
    if (!file.startsWith(here + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function main() {
  fs.mkdirSync(path.join(here, 'html'), { recursive: true });
  const server = await serveHere();
  const chrome = launchChrome('store-build-profile');
  try {
    const client = await connect();
    for (const [index, scene] of scenes.entries()) {
      for (const [folder, { device, size: [width, height], design }] of Object.entries(OUTPUTS)) {
        if ((onlyScene && onlyScene !== scene.name) || (onlyDevice && onlyDevice !== device)) continue;
        const html = path.join(here, 'html', `${device}-${scene.name}.html`);
        const out = path.join(here, '..', 'final', folder, `${String(index + 1).padStart(2, '0')}-${scene.name}.png`);
        fs.writeFileSync(html, page(device, scene));
        fs.mkdirSync(path.dirname(out), { recursive: true });
        await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await client.send('Page.navigate', { url: `${base}/html/${device}-${scene.name}.html` });
        await sleep(300);
        await evaluate(client, `new Promise((resolve) => { const done = () => resolve(true); document.readyState === 'complete' ? done() : addEventListener('load', done); })`);
        const broken = await evaluate<string[]>(client, `(async () => {
          document.documentElement.style.zoom = ${width / design};
          document.body.style.height = '${Math.ceil(height / (width / design))}px';
          await document.fonts.ready;
          await Promise.all([...document.images].map((image) => image.decode().catch(() => null)));
          const fonts = ['DM Sans', 'Source Serif 4', 'Inter'].filter((family) => ![...document.fonts].some((font) => font.family.replace(/"/g, '') === family && font.status === 'loaded'));
          return [...document.images].filter((image) => !image.naturalWidth).map((image) => image.src).concat(fonts.map((family) => 'font ' + family));
        })()`);
        if (broken.length) throw new Error(`${scene.name} on ${folder} is missing: ${broken.join(', ')}`);
        const shot = await client.send('Page.captureScreenshot', { format: 'png' }) as { data: string };
        fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
        console.log('wrote', path.relative(path.join(here, '..'), out));
      }
    }
    client.close();
  } finally {
    const gone = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await gone;
    server.close();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
