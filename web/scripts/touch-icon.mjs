// Draws public/apple-touch-icon.png, the picture an iPhone puts on the home screen, from the logo
// as the dark top bar shows it. Run it again after a change of the logo or its colour.
//
//   node scripts/touch-icon.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openPage } from './workbench.helpers.mjs';

const file = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
// The first value of each token belongs to the dark theme.
const token = name => new RegExp(`^\\s*--${name}:\\s*([^;]+);`, 'm').exec(readFileSync(file('src/styles/tokens.css'), 'utf8'))[1];
const logo = readFileSync(file('public/pixel-bridge.svg')).toString('base64');

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const page = await openPage(browser, 'first', { viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
  // iOS rounds the corners itself and shows transparent parts in black.
  await page.setContent(`<body style="margin:0;height:180px;display:grid;place-items:center;background:${token('bg')}">
    <img width="140" height="140" style="filter:${token('brand-filter')}" src="data:image/svg+xml;base64,${logo}">`);
  await page.locator('img').evaluate((/** @type {HTMLImageElement} */ image) => image.decode());
  await page.screenshot({ path: file('public/apple-touch-icon.png') });
} finally { await browser.close(); }
