import assert from 'node:assert/strict';
import { atOnce, eventually, expect, menu, openPage, settle, workbench } from './workbench.helpers.mjs';

// The notes about a changed rule are in the window while they are new, and leave Mine block free however many
// there are (web/DESIGN.md, "The moment explains itself"). All of them count: an earlier check looked at the newest
// alone, and in a common laptop window the older ones below it hid the whole button.
/** Windows, and whether the race stands across the page there, so that the notes need a place of their own at the top. */
const WINDOWS = /** @type {const} */ ([
  [1024, 698, true], [1180, 750, true], // tablets on their side
  [1280, 657, false], [1366, 657, false], // laptops, without the bars of the browser
  [1512, 860, false], [1920, 970, false],
  [960, 940, true], [820, 1106, true], // half a desktop, an upright tablet
  [844, 390, true], [390, 664, true] // phones
]);

/** Does any note cover Mine block, and is the newest one in the window? */
const look = () => {
  const mine = document.querySelector('.next-block-action').getBoundingClientRect();
  const notes = [...document.querySelectorAll('.kf-note')].map(note => note.getBoundingClientRect()).filter(note => note.height);
  return {
    seen: notes.length > 0 && notes[0].top >= 0 && notes[0].bottom <= innerHeight,
    // Beside the race they begin where Mempool does.
    aligned: !document.querySelector('.wb-notes:not(.is-apart)') || Math.abs(notes[0]?.left - document.querySelector('.wb-mempool').getBoundingClientRect().left) <= 1,
    covering: notes.filter(note => note.top < mine.bottom && note.bottom > mine.top && note.left < mine.right && note.right > mine.left).length
  };
};
/** Has the page the same height as at the last look? The chain takes on a new window size after the cards do. */
const atRest = () => {
  const { scrollHeight } = document.documentElement;
  const last = document.body.dataset.lastHeight;
  document.body.dataset.lastHeight = String(scrollHeight);
  return last === String(scrollHeight);
};
const mineAt = () => Math.round(document.querySelector('.next-block-action').getBoundingClientRect().top);

/** @param {import('playwright').Browser} browser @param {string} baseURL */
export async function verifyNotesPlace(browser, baseURL) {
  const page = await openPage(browser, 'returning', { viewport: { width: 1512, height: 860 }, reducedMotion: 'reduce' });
  try {
    // Every tenth block came at once, so the difficulty rises.
    await page.clock.setFixedTime(new Date('2026-01-02T12:00:00Z'));
    // A note goes after 30 seconds. Here they stay until this check has seen them in every window.
    await page.addInitScript(() => {
      const { setTimeout } = window;
      Object.assign(window, { setTimeout: (run, ms, ...rest) => (ms === 30_000 ? 0 : setTimeout(run, ms, ...rest)) });
    });
    await page.goto(baseURL);
    const wb = workbench(page);
    await menu(page, 'Settings');
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settings.getByLabel('Mining difficulty', { exact: true }).fill('1');
    await settings.getByLabel('Halving interval', { exact: true }).fill('5');
    await settings.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Start demo', exact: true }).click();
    const mine = async (/** @type {number} */ from, /** @type {number} */ to) => {
      for (let index = from; index <= to; index++) {
        await wb.mine(index).click();
        await wb.mine(index + 1).waitFor();
      }
    };
    await wb.mine(2).waitFor();
    await mine(2, 10);
    const notes = page.locator('.wb-notes .kf-note');
    await expect(notes, 'Two halvings and a check').toHaveCount(3);

    const apart = page.locator('.wb-notes.is-apart');
    for (const [width, height, across] of WINDOWS) {
      await page.setViewportSize({ width, height });
      await expect(apart, `The place of the notes at ${width} × ${height}`).toHaveCount(across ? 1 : 0);
      await page.evaluate(() => scrollTo(0, 0));
      await eventually(async () => assert.deepEqual(await page.evaluate(look), { seen: true, aligned: true, covering: 0 },
        `The newest note is in the window at ${width} × ${height}, and none covers Mine block`));
    }
    await page.setViewportSize({ width: 1512, height: 860 });
    await expect(apart).toHaveCount(0);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await eventually(async () => assert.ok(await page.evaluate(() =>
      document.querySelector('.wb-notes').getBoundingClientRect().top >= document.querySelector('.wb-grid').getBoundingClientRect().bottom - 1),
    'At the end of the page the notes stand below the cards and cover none'));

    // Where the race stands across the page, the newest note takes a place above everything else. Nothing below it moves when it goes,
    // also at the end of the page, where a shorter page moves by itself, and when the last one goes in a wide window, where
    // the browser corrects the position too.
    const leaves = async (/** @type {[number, number, number | 'end']} */ [width, height, top]) => {
      await page.setViewportSize({ width, height });
      await settle(page);
      await expect(apart).toHaveCount(1);
      await page.waitForFunction(atRest, null, { polling: 100 });
      await page.evaluate(top => scrollTo(0, top === 'end' ? document.documentElement.scrollHeight : top), top);
      await atOnce(async () => assert.equal(await page.evaluate(async () => {
        const at = () => Math.round(document.querySelector('.next-block-action').getBoundingClientRect().top);
        const before = at();
        /** @type {HTMLElement} */ (document.querySelector('.kf-note-ok')).click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return at() - before;
      }), 0, `Mine block stays in place when a note goes at ${top} in ${width} × ${height}`));
    };
    await leaves([1024, 698, 120]);
    await leaves([390, 664, 420]);
    await leaves([390, 664, 'end']);
    await expect(notes).toHaveCount(0);

    // Nor when it comes, with the page at its top.
    await page.setViewportSize({ width: 1024, height: 698 });
    await settle(page);
    await mine(11, 14);
    await page.evaluate(() => scrollTo(0, 0));
    const before = await page.evaluate(mineAt);
    await mine(15, 15);
    await expect(notes).toHaveCount(1);
    await eventually(async () => assert.equal(await page.evaluate(mineAt), before, 'Mine block stays in place when a note comes'));
    await leaves([1024, 698, 120]);
    await mine(16, 20);
    await leaves([1024, 698, 'end']);
    return [`Notes about a changed rule are in sight and leave Mine block free, in ${WINDOWS.length} windows`];
  } finally { await page.close(); }
}
