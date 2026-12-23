import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { verifyPanorama } from './diagnose.panorama.mjs';
mkdirSync('/tmp/out', { recursive: true });
let t = performance.now(), x = 0; for (let i = 0; i < 3e8; i++) x += i % 7; console.log('cpu ms', Math.round(performance.now() - t));
const notice = h => `.usage-consent{height:${h}px!important;min-height:0!important;box-sizing:border-box;overflow:hidden}`;
const variants = [['before', 4392], ['fixed', 4391], ['before-notice', 4392, notice(123)]];
const stat = {};
for (let i = 0; i < 8; i++) for (const [tag, port, css] of variants.map((_, k) => variants[(k + i) % variants.length])) {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const r = await verifyPanorama(b, `http://127.0.0.1:${port}`, '/tmp/out', css);
    const late = r.times.map((v, k) => [v - (r.times[k - 1] ?? 0), v]).filter(g => g[1] > 1150 && g[1] < 2700).map(g => g[0]);
    (stat[tag] ??= []).push({ worst: Math.max(...late), mean: Math.round(late.reduce((a, c) => a + c, 0) / late.length), ok: r.pixelHandoff });
  } catch (e) { console.log(`RESULT ${tag} ERROR ${e.message.slice(0, 200)}`); }
  await b.close();
}
for (const [tag, list] of Object.entries(stat)) console.log('STAT', JSON.stringify({ tag, list }));
