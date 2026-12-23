import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { verifyPanorama } from './diagnose.panorama.mjs';
mkdirSync('/tmp/out', { recursive: true });
let t = performance.now(), x = 0; for (let i = 0; i < 3e8; i++) x += i % 7; console.log('cpu ms', Math.round(performance.now() - t));
const notice = h => `.usage-consent{height:${h}px!important;min-height:0!important;box-sizing:border-box;overflow:hidden}`;
const variants = [['master', 4391], ['branch', 4392], ['branch+notice123', 4392, notice(123)], ['master+notice48', 4391, notice(48)],
  ['branch-floor', 4392, '.floor-light{display:none!important}'], ['branch-floorblend', 4392, '.floor-light{mix-blend-mode:normal!important}'],
  ['branch-mask', 4392, '.chain-band *{-webkit-mask-image:none!important;mask-image:none!important}'], ['branch-flight', 4392, '.nova-flight{display:none!important}'], ['branch-u', 4392, '.is-panorama .chain-band{--u:1px!important}']];
const stat = {};
for (let i = 0; i < 4; i++) for (const [tag, port, css] of variants.map((_, k) => variants[(k * 2 + i * 5) % variants.length])) {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const r = await verifyPanorama(b, `http://127.0.0.1:${port}`, '/tmp/out', css);
    const late = r.times.map((v, k) => [v - (r.times[k - 1] ?? 0), v]).filter(g => g[1] > 1150 && g[1] < 2700).map(g => g[0]);
    (stat[tag] ??= []).push({ worst: Math.max(...late), mean: Math.round(late.reduce((a, c) => a + c, 0) / late.length), ok: r.pixelHandoff });
  } catch (e) { console.log(`RESULT ${tag} ERROR ${e.message.slice(0, 200)}`); }
  await b.close();
}
for (const [tag, list] of Object.entries(stat)) console.log('STAT', JSON.stringify({ tag, list }));
