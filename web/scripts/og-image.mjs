// Draws public/og-image.png, the 1200×630 picture a shared link shows, from a real
// workbench: a few blocks mined in a local preview, framed with the site's name.
// Mining against the live site would put the blocks on the leaderboard, so this runs
// against a local preview only.
//
//   npm run build && npx vite preview --port 4193 --strictPort
//   BASE_URL=http://localhost:4193 node scripts/og-image.mjs
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { asReturningVisitor, isolateNetwork, workbench } from './workbench.helpers.mjs';

const baseURL = process.env.BASE_URL || 'http://localhost:4193';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(baseURL)) throw new Error('og-image mines blocks: use a local preview, never the live site');
const BLOCKS = 4;
const output = fileURLToPath(new URL('../public/og-image.png', import.meta.url));

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'reduce' });
  await isolateNetwork(context);
  await asReturningVisitor(context);
  await context.addInitScript(() => {
    localStorage.setItem('proofofwork-tour-seen', 'true');
    localStorage.setItem('pow.analytics.enabled', 'false');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  await page.goto(baseURL);
  const bench = workbench(page);
  await page.getByRole('button', { name: 'Start demo', exact: true }).click();
  await bench.tile(1).waitFor();
  for (let index = 2; index <= BLOCKS; index += 1) {
    await bench.mine(index).click();
    await bench.tile(index).waitFor();
  }
  await page.mouse.move(0, 0);
  // A passing notice would cover the corner of the picture.
  await page.addStyleTag({ content: '.wb-announce { visibility: hidden !important; }' });
  const band = await page.locator('section.chain-band').screenshot({ animations: 'disabled' });

  // The card renders at its final size; the band was taken at twice the density and is scaled down.
  const cardContext = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await isolateNetwork(cardContext);
  const card = await cardContext.newPage();
  await card.setContent(`<!doctype html><html><head><style>
    body { margin: 0; width: 1200px; height: 630px; background: #0b1120; color: #e6ebf5;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; overflow: hidden; }
    .text { padding: 64px 72px 0; }
    .brand { font-size: 30px; font-weight: 600; color: #9fb3d9; letter-spacing: 0.01em; }
    h1 { margin: 18px 0 12px; font-size: 62px; line-height: 1.08; font-weight: 700; }
    p { margin: 0; font-size: 28px; color: #b9c4da; }
    .band { position: absolute; left: 72px; right: 0; bottom: 0; height: 318px; overflow: hidden;
      border-top-left-radius: 14px; border: 1px solid #22304d; border-right: 0; border-bottom: 0; }
    .band img { display: block; width: auto; height: 100%; }
  </style></head><body>
    <div class="text"><div class="brand">proofofwork.fyi</div>
      <h1>Mine a block in your browser</h1>
      <p>Break a chain, re-mine it and see which checks fail. Virtual coins.</p></div>
    <div class="band"><img src="data:image/png;base64,${band.toString('base64')}" alt=""></div>
  </body></html>`, { waitUntil: 'load' });
  await card.screenshot({ path: output, type: 'png' });
  console.log(`og-image: wrote ${output}`);
} finally {
  await browser.close();
}
