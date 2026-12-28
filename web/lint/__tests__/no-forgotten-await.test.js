import { testRule } from './testRule.js';

const helpers = "import { eventually, menu } from './workbench.helpers.mjs';";

testRule('no-forgotten-await', {
  good: [
    `${helpers} await menu(page, 'Settings'); await eventually(async () => assert.equal(await count(), 1));`,
    'const loaded = page.waitForResponse(isPool); await button.click(); await loaded;',
    'await Promise.all([receipt.waitFor(), button.press("Space")]);',
    'await page.evaluate(() => { document.querySelector("button").click(); });',
    "import { mkdirSync } from 'node:fs'; mkdirSync(output);",
    'const note = text => { lines.push(text); }; note("a");',
  ],
  bad: [
    `${helpers} eventually(async () => assert.equal(await count(), 1));`,
    `${helpers} menu(page, 'Settings');`,
    "phone.getByRole('button', { name: 'Done' }).click();",
    'const step = async () => { await button.click(); }; step();',
    'async function verify() { await page.goto(base); } verify();',
  ],
});
