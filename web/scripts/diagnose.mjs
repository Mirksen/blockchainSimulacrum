import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { verifyPanorama } from './diagnose.panorama.mjs';
mkdirSync('/tmp/out', { recursive: true });
let t = performance.now(), x = 0; for (let i = 0; i < 3e8; i++) x += i % 7; console.log('cpu ms', Math.round(performance.now() - t));
for (let i = 0; i < 6; i++) for (const [tag, port] of i % 2 ? [['branch', 4392], ['master', 4391]] : [['master', 4391], ['branch', 4392]]) {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const r = await verifyPanorama(b, `http://127.0.0.1:${port}`, '/tmp/out');
    const gaps = r.times.map((v, k) => [v - (r.times[k - 1] ?? 0), v]).sort((a, c) => c[0] - a[0]).slice(0, 3).map(g => `${g[0]}@${g[1]}`);
    console.log(`RESULT ${tag} handoff=${r.pixelHandoff} frames=${r.times.length} inWindow=${r.pixelFrames.length} gaps=${gaps.join(' ')} marks=${JSON.stringify(r.marks)} errs=${r.errs}`);
    console.log('  LOAF', JSON.stringify(r.loaf.filter(l => l.at > r.t0 - 300 && l.dur > 150).map(l => ({ ...l, at: Math.round(l.at - r.t0) })).slice(0, 12)));
  } catch (e) { console.log(`RESULT ${tag} ERROR ${e.message.slice(0, 200)}`); }
  await b.close();
}
