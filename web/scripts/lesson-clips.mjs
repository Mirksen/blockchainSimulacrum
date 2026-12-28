// Silent, locally recorded step-throughs. Run after npm run build, with ffmpeg
// available. No live URL, edits to the document, network submissions or input data.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { eventually, openPage } from './workbench.helpers.mjs';
import { catalog, languages, url } from '../src/lessons/catalog.js';
import { answer } from '../src/lessons/models.js';

const output = process.argv[2];
assert.ok(output, 'Pass an output directory for the four clips');
await mkdir(output, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 4193, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await openPage(browser, 'first', { viewport: { width: 960, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.method() !== 'GET' || new URL(request.url()).hostname !== '127.0.0.1') errors.push(request.url());
  });
  for (const lang of languages) for (const topic of ['fees', 'fork']) {
    await page.goto(`http://127.0.0.1:4193${url(lang, topic)}`);
    await page.getByRole('radio').nth(answer(topic)).check();
    await page.locator('.prediction button').click();
    const lab = page.locator('.experiment');
    const previous = lab.locator('.actions button').first();
    while (await previous.isEnabled()) await previous.click();
    const steps = catalog[lang][topic].steps;
    const frames = [];
    for (let i = 0; i <= steps.length; i++) {
      if (i) {
        await lab.locator('.btn-emphasized').click();
        await lab.getByText(steps[i - 1], { exact: true }).waitFor();
      }
      await page.mouse.move(0, 0);
      await eventually(async () => {
        const area = await lab.boundingBox();
        assert.ok(area.height <= 480);
      });
      // Compose each frame from the actual lab, with a constant area below the
      // cards so a shorter waiting list never pulls the next section into shot.
      const image = await lab.screenshot();
      const frame = await page.evaluate(async png => {
        const canvas = document.createElement('canvas');
        canvas.width = 920; canvas.height = 500;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = getComputedStyle(document.querySelector('main')).backgroundColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        ctx.drawImage(img, (canvas.width - img.width) / 2, 10);
        return canvas.toDataURL().split(',')[1];
      }, image.toString('base64'));
      frames.push(Buffer.from(frame, 'base64'));
    }
    assert.deepEqual(errors, []);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-n', '-f', 'image2pipe', '-framerate', '1/3', '-i', '-',
      '-vf', 'fps=24', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      join(output, `${topic}-${lang}.mp4`)], { input: Buffer.concat(frames) });
  }
} finally { await browser?.close(); await server.close(); }
