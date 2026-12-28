import assert from 'node:assert/strict';
import { join } from 'node:path';
import { verifyPanoramaMotion } from './panorama-motion.acceptance.mjs';
import { assertSealCentered, atOnce, eventually, expect, menu, openPage } from './workbench.helpers.mjs';

async function verifyNetworkDesk(page) {
  const open = page.getByRole('button', { name: 'Network', exact: true });
  const lab = page.getByRole('dialog', { name: 'Network', exact: true });
  const slider = lab.getByRole('slider');
  const saved = () => page.evaluate(() => ['proofofwork-chain', 'proofofwork-missions'].map(key => localStorage.getItem(key)));
  const before = await eventually(async () => {
    const before = await saved();
    assert.ok(before[0]);
    return before;
  });
  await open.press('Enter');
  await lab.getByRole('button', { name: 'Play', exact: true }).waitFor();
  await slider.press('End');
  await lab.locator('.net-node-A .block-lid').waitFor();
  await expect(lab.locator('.net-map .block-assembly')).toHaveCount(3);
  await expect(lab.locator('.block-stamp, .filament'), 'No invented proof in the model').toHaveCount(0);
  const tile = lab.getByRole('button', { name: 'Block A1, payment X' });
  await tile.press('Enter');
  const detail = page.getByRole('dialog', { name: 'Block A1 · Node A' });
  await expect(detail.getByText('side block', { exact: true })).toHaveCount(3);
  await eventually(async () => assert.ok(await detail.locator('.net-detail').evaluate(panel => {
    const model = panel.querySelector('.net-display');
    const facts = panel.querySelector('.net-facts');
    return model.offsetLeft + model.offsetWidth <= facts.offsetLeft && panel.scrollHeight <= panel.clientHeight;
  }), 'The desktop block and local knowledge sit side by side'));
  await page.keyboard.press('Escape');
  await detail.waitFor({ state: 'detached' });
  await expect(tile).toBeFocused();
  await page.keyboard.press('Escape');
  await lab.waitFor({ state: 'hidden' });
  await expect(open).toBeFocused();
  await open.click();
  await expect(slider).toHaveValue('204');
  const [demo, free] = ['Demo', 'Free play'].map(name => lab.getByRole('button', { name, exact: true }));
  await demo.press('Enter');
  await expect(slider, 'The active mode keeps its place').toHaveValue('204');
  await lab.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(slider).toHaveValue('0');
  await expect(demo).toHaveAttribute('aria-pressed', 'true');
  await free.click();
  await expect(free).toHaveAttribute('aria-pressed', 'true');
  await expect(demo).toHaveAttribute('aria-pressed', 'false');
  await lab.getByRole('button', { name: 'Send X', exact: false }).click();
  await lab.getByRole('button', { name: 'Mine at A' }).click();
  await lab.getByRole('button', { name: 'Back to Panorama' }).click();
  await lab.waitFor({ state: 'hidden' });
  await atOnce(async () => assert.deepEqual(await saved(), before, 'Model finds leave the mined chain and missions untouched'));
}

// The Challenge row in Settings.
async function openChallenge(page) {
  await page.locator('.pan-tools').getByRole('button', { name: 'Settings', exact: true }).click();
  const challenge = page.getByRole('dialog', { name: 'Settings' }).getByRole('group', { name: 'Leading zeros' });
  await challenge.waitFor(); // The dialog loads on demand.
  return challenge;
}
async function setChallenge(page, key) {
  await (await openChallenge(page)).getByRole('button', { name: key, exact: true }).click();
  await page.keyboard.press('Escape');
  await page.locator('.settings-dialog').waitFor({ state: 'detached' });
}

async function verifyLiveDetails(page, disclosure) {
  // Leave the search running while the disclosure changes, not between rounds.
  const target = page.locator('.pan-target-trigger');
  await setChallenge(page, '10');
  await eventually(async () => assert.equal(await target.locator('b').textContent(), '0000000000'));
  // A search must not move anything the visitor is reading: same rows, same tracks.
  const places = () => page.locator('.wb-grid').evaluate(grid => {
    const { top } = grid.getBoundingClientRect();
    return ['.next-block-lane', '.next-block-track', '.wallets-card-row', '.mempool-card-tx'].map(selector =>
      [...grid.querySelectorAll(selector)].map(el => {
        const box = el.getBoundingClientRect();
        return [box.top - top, box.height, box.width].map(Math.round);
      }));
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.mouse.move(1, 1);
  const resting = await eventually(async () => {
    const resting = await places();
    assert.equal(new Set(resting[1].map(([, , width]) => width)).size, 1, 'All miner tracks have one length');
    return resting;
  });
  await page.locator('.candidate-start').click();
  const live = page.locator('[data-round="live"]');
  await live.locator('.next-block-hx-rest').first().waitFor();
  await atOnce(async () => assert.deepEqual(await places(), resting, 'Lanes, tracks, wallets and payments stay put when a search starts'));
  const locked = (await openChallenge(page)).getByRole('button');
  await eventually(async () => assert.ok(await locked.evaluateAll(keys => keys.length === 6 && keys.every(key => key.disabled)),
    'A running search locks the challenge'));
  await page.keyboard.press('Escape');
  await page.mouse.move(1, 1);
  // Boxes, visible middle and the last four digits share one pitch and one type size; the end
  // of the hash closes with the track.
  const hashesFit = () => live.locator('.next-block-hx').evaluateAll(hashes => hashes.length > 0 && hashes.every(el => {
    const [middle, end] = [...el.children].slice(-2);
    const boxes = [...el.querySelectorAll('.next-block-hx-c')];
    const digits = part => [...part.firstChild.data].map((_, i) => {
      const range = document.createRange();
      range.setStart(part.firstChild, i);
      range.setEnd(part.firstChild, i + 1);
      return range.getBoundingClientRect().left;
    });
    const edge = middle.getBoundingClientRect().right;
    const shown = digits(middle).filter(left => left < edge - 1);
    const starts = [...boxes.flatMap(digits), ...shown];
    const last = digits(end);
    const pitch = last[1] - last[0];
    const even = list => list.every((left, i) => !i || Math.abs(left - list[i - 1] - pitch) < 1);
    const { fontSize, fontWeight } = getComputedStyle(end);
    // One column between the middle and the last four digits holds the ellipsis.
    return el.textContent.length === 64 && last.length === 4 && even(starts) && even(last) &&
      Math.abs(last[0] - starts.at(-1) - 2 * pitch) < 1 && pitch > 12 && pitch < 38 &&
      [...boxes, middle].every(part => getComputedStyle(part).fontSize === fontSize && getComputedStyle(part).fontWeight === fontWeight) &&
      Math.abs(last[3] + pitch - el.getBoundingClientRect().right) < pitch / 2 && el.scrollWidth <= el.clientWidth;
  }));
  await eventually(async () => assert.ok(await hashesFit(), 'Mining hashes keep one pitch from the boxes to the final four digits'));
  const extras = live.locator('.next-block-summary, .next-block-foot, .miner-wall');
  await expect(extras).toHaveCount(0);
  await expect(page.locator('.chain-band-cand .chain-band-tag')).toHaveCount(0);
  await eventually(async () => {
    const synced = await page.locator('.chain-band-cand').evaluate(async el => {
      const animations = el.getAnimations({ subtree: true });
      if (animations.some(a => a.animationName === 'idle-float' || a.animationName === 'idle-reflection')) return false;
      const pass = animations.find(a => a.animationName === 'guide-pass');
      const dots = animations.filter(a => a.animationName === 'play-crest');
      if (!pass || !dots.length) return false;
      await Promise.all([pass, ...dots].map(a => a.ready));
      const { duration } = pass.effect.getTiming();
      const peaks = dots.map(a => 1 + a.effect.getTiming().delay / duration);
      const travel = pass.effect.getKeyframes().filter(frame => frame.left);
      return travel[1].left === '-2%' && travel[2].left === '79.12%' &&
        dots.every(a => Math.abs(a.startTime - pass.startTime) < 1 && a.effect.getTiming().duration === duration) &&
        Math.abs(travel[1].computedOffset - Math.min(...peaks)) < .001 &&
        Math.abs(travel[2].computedOffset - Math.max(...peaks)) < .001;
    });
    assert.ok(synced, 'The strip crosses from the first play dot peak to the last on the same clock');
  });
  await disclosure.click();
  await live.locator('.next-block-summary').waitFor();
  await live.getByRole('button', { name: 'All streams' }).click();
  await live.locator('.miner-wall').waitFor();
  await disclosure.press('Escape');
  await expect(extras).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.locator('.chain-band-cand.is-mini .play-matrix').waitFor();
  await eventually(async () => assert.ok(await hashesFit(), 'Even at ten zeros the suffix is visible on a narrow phone'));
  await eventually(async () => assert.ok(await page.locator('.chain-band-tile.is-mini .chain-band-tile-hash').first().evaluate(el => el.scrollWidth <= el.clientWidth)));
  await eventually(async () => assert.ok(await live.locator('.next-block-lane').evaluateAll(lanes => lanes.every(lane =>
    lane.querySelector('.next-block-lane-end').getBoundingClientRect().bottom <=
    lane.querySelector('.next-block-live').getBoundingClientRect().top)), 'Status stays clear of the hash on narrow phones'));
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
}

async function checkTools(scope, count) {
  await eventually(async () => {
    const boxes = await scope.locator('.round-button:visible').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().toJSON()).sort((a, b) => a.x - b.x));
    assert.equal(boxes.length, count);
    assert.ok(boxes.every((box, i) => box.width === 44 && box.height === 44 && box.y === boxes[0].y &&
      (!i || box.x === boxes[i - 1].right)), 'One aligned row of round controls');
  });
  await eventually(async () => {
    const centered = await scope.locator('.theme-button').evaluate(button => {
      const box = button.getBoundingClientRect();
      const half = button.querySelector('path');
      const { left, right } = half.getBoundingClientRect();
      const middle = box.left + box.width / 2;
      return getComputedStyle(half).stroke === 'none' && (left === middle || right === middle);
    });
    assert.ok(centered, 'The filled half ends at the exact center without a stroke across the diameter');
  });
}

async function verifyPhoneControls(browser, baseURL) {
  const phone = await openPage(browser, 'first', { viewport: { width: 390, height: 664 }, hasTouch: true, reducedMotion: 'reduce' });
  try {
    await phone.goto(baseURL);
    await phone.locator('.welcome-explore').tap();
    await phone.locator('.top-bar-explain').tap();
    const bubble = phone.locator('.hint-layer');
    const mine = phone.locator('.next-block .btn-primary');
    const idle = await mine.innerText();
    await mine.focus();
    for (const key of ['m', 'Enter', 'Space']) await phone.keyboard.press(key);
    await atOnce(async () => assert.equal(await mine.innerText(), idle, 'Explain mode also shields keyboard activation'));
    await phone.evaluate(() => window.scrollTo(0, 0));
    for (const selector of ['.top-bar-brand', '.mission-rail-bar', '.pan-identity', '.wb-network', '.pan-target-trigger']) {
      const target = phone.locator(selector);
      // The unanswered usage notice pushes the target underneath the fixed Done bar.
      await target.evaluate(element => {
        const banner = document.querySelector('.hint-help-banner');
        if (element.getBoundingClientRect().bottom >= banner.getBoundingClientRect().top) {
          element.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
      });
      // In explain mode a layer over the page takes every tap and asks what lies below it.
      const at = await target.boundingBox();
      await phone.locator('.hint-help-catch').tap({ position: { x: at.x + at.width / 2, y: at.y + at.height / 2 } });
      await bubble.getByText(await target.getAttribute('data-hint'), { exact: true }).waitFor();
      await eventually(async () => {
        const box = await target.boundingBox();
        const hint = await bubble.boundingBox();
        const banner = await phone.locator('.hint-help-banner').boundingBox();
        assert.ok(hint.y + hint.height <= banner.y && (hint.y >= box.y + box.height || hint.y + hint.height <= box.y));
      });
      await expect(phone.locator('dialog[open], .target-inspector')).toHaveCount(0);
    }
    await phone.locator('.hint-help-banner button').tap();
    await phone.locator('.top-bar-more').tap();
    await phone.keyboard.press('m');
    await atOnce(async () => assert.equal(await mine.innerText(), idle, 'The menu suspends M'));
    await phone.locator('.analytics-control summary').tap();
    await phone.waitForFunction(() => {
      const menu = document.querySelector('.top-bar-menu').getBoundingClientRect();
      const choice = document.querySelector('.analytics-control label').getBoundingClientRect();
      return choice.top >= menu.top && choice.bottom <= menu.bottom;
    });
  } finally { await phone.close(); }
}

// The banner of explain mode hides nothing at the end of the page, whatever its height.
async function verifyExplainRoom(browser, baseURL) {
  for (const { width, locale, enlarged } of [{ width: 320, locale: 'de-DE', enlarged: true }, { width: 390, locale: 'en-US', enlarged: false }]) {
    const phone = await openPage(browser, 'returning', { viewport: { width, height: 755 }, hasTouch: true, reducedMotion: 'reduce', locale });
    try {
      await phone.goto(new URL('/#/start', baseURL).href);
      const last = phone.locator('.start-questions a').last();
      await last.waitFor();
      if (enlarged) await phone.evaluate(() => {
        const large = new CSSStyleSheet();
        large.replaceSync('.hint-help-banner, .hint-help-banner .btn { font-size: 26px !important; line-height: 38px !important; }');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, large];
      });
      const height = () => phone.evaluate(() => document.documentElement.scrollHeight);
      const before = await height();
      await phone.locator('.top-bar-explain').tap();
      const banner = phone.locator('.hint-help-banner');
      await eventually(async () => {
        await phone.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
        const link = await last.boundingBox();
        assert.ok(link.y + link.height < (await banner.boundingBox()).y, `The last link ends above the banner at ${width}px`);
      });
      const link = await last.boundingBox();
      await phone.locator('.hint-help-catch').tap({ position: { x: link.x + link.width / 2, y: link.y + link.height / 2 } });
      await phone.locator('.hint-layer').getByText(await last.getAttribute('data-hint'), { exact: true }).waitFor();
      await banner.getByRole('button').tap();
      await banner.waitFor({ state: 'detached' });
      await eventually(async () => assert.equal(await height(), before, 'The room goes with the banner'));
      await atOnce(async () => assert.equal(new URL(phone.url()).hash, '#/start', 'The tap opened nothing'));
    } finally { await phone.close(); }
  }
}

// The explanation of a menu entry has its place below the folded menu; a low window has none.
async function verifyMenuExplanations(browser, baseURL) {
  // A page of its own for each size: what follows a new window size closes the bubble. In English the
  // last entry has the tallest explanation, which needs all of the room.
  for (const { width, height, locale } of [{ width: 320, height: 568, locale: 'en-US' }, { width: 390, height: 760, locale: 'de-DE' }, { width: 568, height: 320, locale: 'de-DE' }, { width: 844, height: 390, locale: 'en-US' }]) {
    const phone = await openPage(browser, 'returning', { viewport: { width, height }, hasTouch: true, reducedMotion: 'reduce', locale });
    try {
      await phone.goto(new URL('/#/start', baseURL).href);
      await phone.locator('.start-questions a').last().waitFor();
      const more = phone.locator('.top-bar-more'), menuBox = phone.locator('.top-bar-menu'), bubble = phone.locator('.hint-layer');
      const look = () => phone.evaluate(() => {
        const menu = document.querySelector('.top-bar-menu'), box = menu.getBoundingClientRect(), focus = document.activeElement;
        const bubble = document.querySelector('.hint-layer')?.getBoundingClientRect(), row = focus.getBoundingClientRect();
        return { height: menu.offsetHeight, hinted: Boolean(focus.closest('[data-hint]')), bubble: Boolean(bubble),
          apart: !bubble || (bubble.top >= box.bottom && bubble.bottom <= innerHeight), seen: menu.contains(focus) && row.top >= box.top && row.bottom <= box.bottom };
      });
      for (const key of ['ArrowDown', 'Tab']) {
        await more.press('Enter');
        await menuBox.waitFor();
        const entries = await eventually(async () => {
          const count = await menuBox.locator('a:visible, button:visible, summary:visible').count();
          assert.ok(count > 10, `${count} entries`);
          return count;
        });
        const heights = new Set();
        for (let index = 0; index < entries; index++) {
          if (index) await phone.keyboard.press(key);
          const { height: tall } = await eventually(async () => {
            const now = await look();
            assert.ok(now.apart && now.seen && now.bubble === (now.hinted && height >= 480), `${width} × ${height}, ${key} ${index}: ${JSON.stringify(now)}`);
            return now;
          });
          heights.add(tall);
        }
        assert.equal(heights.size, 1, `The menu keeps its height: ${[...heights]}`);
        await phone.keyboard.press('Escape');
        await menuBox.waitFor({ state: 'detached' });
        await expect(more).toBeFocused();
      }
      if (height < 480) continue;
      // A finger scrolls the menu itself in explain mode, and a tap explains instead of acting.
      await more.tap();
      await phone.locator('.top-bar-explain').tap();
      const reset = menuBox.locator('.top-bar-session button');
      await reset.tap();
      await bubble.getByText(await reset.getAttribute('data-hint'), { exact: true }).waitFor();
      await expect(phone.locator('dialog[open]')).toHaveCount(0);
      await eventually(async () => {
        const [list, hint, banner] = await Promise.all([menuBox, bubble, phone.locator('.hint-help-banner')].map(part => part.boundingBox()));
        assert.ok(list.y + list.height <= hint.y && hint.y + hint.height <= banner.y, `${width} × ${height}: menu, explanation and banner stand below each other`);
      });
    } finally { await phone.close(); }
  }
}

export async function verifyPanorama(browser, baseURL, output) {
  await verifyPanoramaMotion(browser, baseURL);
  await verifyPhoneControls(browser, baseURL);
  await verifyExplainRoom(browser, baseURL);
  await verifyMenuExplanations(browser, baseURL);
  const page = await openPage(browser, 'first', { viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(baseURL);
    const intro = page.getByRole('dialog', { name: 'Welcome to Panorama' });
    await intro.getByRole('heading', { name: 'Who will mine the next block?' }).waitFor();
    const welcomeBlock = intro.locator('.block-assembly');
    await welcomeBlock.waitFor();
    await assertSealCentered(welcomeBlock);
    await checkTools(intro, 3);
    await intro.locator('.theme-button').click();
    await checkTools(intro, 3);
    await intro.locator('.theme-button').click();
    const name = intro.getByRole('textbox', { name: 'Public miner name' });
    await eventually(async () => {
      const field = await name.boundingBox(), model = await welcomeBlock.boundingBox();
      assert.ok(model.width > 400 && model.x >= field.x + field.width - 1, 'The last block faces the name field at desktop size');
    });
    await name.fill('Miner-42');
    await intro.getByRole('button', { name: 'Explore first', exact: true }).click();
    await intro.waitFor({ state: 'hidden' });
    await expect(page.locator('.chain-band-tile')).toHaveCount(1);
    await page.reload();
    await expect(intro.getByRole('textbox')).toHaveValue('Miner-42');
    await intro.getByRole('checkbox').check();
    await intro.getByRole('button', { name: 'Close', exact: true }).click();
    const desk = page.locator('.wb-grid');
    await checkTools(page.locator('.top-bar'), 6);
    const editor = page.getByRole('dialog', { name: 'Name on the leaderboard' });
    for (const draft of ['X', 'Another-42']) {
      await page.locator('.pan-identity').click();
      await editor.getByRole('textbox').fill(draft);
      await eventually(async () => assert.equal(await editor.getByRole('button', { name: 'Done' }).isDisabled(), draft === 'X'));
      await atOnce(async () => assert.equal(await page.evaluate(() => localStorage.getItem('proofofwork-pool-name')), 'Miner-42'));
      if (draft === 'X') await page.keyboard.press('Escape');
      else await editor.getByRole('button', { name: 'Close' }).click();
      await editor.waitFor({ state: 'hidden' });
      await eventually(async () => assert.equal(await page.locator('.pan-identity').textContent(), 'Miner-42'));
    }
    const strip = page.locator('.chain-band-cand .filament');
    await strip.waitFor();
    await expect(strip.locator('i')).toHaveCount(4);
    await expect(strip.locator('.idle-lamp')).toHaveCount(0);
    const genesis = page.locator('.chain-band-tile').first();
    await genesis.locator('.idle-accent[data-accent]').waitFor();
    await eventually(async () => {
      const breathing = await genesis.evaluate(tile => tile.getAnimations({ subtree: true })
        .filter((/** @type {CSSAnimation} */ animation) => animation.animationName === 'polar-breathe').length);
      assert.ok(breathing > 0 && breathing === await genesis.locator('.filament i').count());
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await genesis.locator('.idle-accent').waitFor({ state: 'detached' });
    await expect(genesis.locator('.idle-lamp')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await genesis.locator('.idle-accent').waitFor();
    await expect(desk.locator('.repeat-toggle[aria-pressed=true]')).toHaveCount(2);
    await expect(page.locator('.chain-band-tile')).toHaveCount(1);
    await desk.getByRole('button', { name: 'Auto-mine' }).click();
    const target = desk.locator('.pan-target-trigger');
    await eventually(async () => {
      const headers = await desk.evaluate(grid => {
        const box = selector => {
          const { top, bottom } = grid.querySelector(selector).getBoundingClientRect();
          return [top, bottom];
        };
        return [
          ['.next-block-title', '.mempool-card .card-kit-title', '.wallets-card .card-kit-title'].map(box),
          ['.pan-target-trigger', '.next-block-head .next-block-end button', '.mempool-card-action .btn-tinted', '.wallets-card-new'].map(box),
        ];
      });
      for (const [first, ...others] of headers) {
        for (const box of others) {
          assert.ok(box.every((edge, i) => Math.abs(edge - first[i]) < 1),
            `Panorama titles and action edges align across all three cards: ${JSON.stringify(headers)}`);
        }
      }
    });
    const explanation = desk.locator('.target-inspector');
    const closed = await target.boundingBox();
    await target.hover();
    await expect(explanation.locator('code')).toHaveText(/^0000ffff0{56}$/);
    await expect(explanation.getByRole('button'), 'The target only explains itself').toHaveCount(0);
    await atOnce(async () => assert.deepEqual(await target.boundingBox(), closed));
    await eventually(async () => {
      const [inspectorBox, raceBox] = await Promise.all(['.target-inspector', '.next-block'].map(s => desk.locator(s).boundingBox()));
      assert.ok(inspectorBox.x >= raceBox.x && inspectorBox.x + inspectorBox.width <= raceBox.x + raceBox.width,
        'The target explanation stays within its card');
    });
    await page.mouse.move(1, 1);
    await explanation.waitFor({ state: 'hidden' });
    await target.click();
    await page.mouse.move(1, 1);
    await expect(explanation, 'A click keeps the explanation open').toBeVisible();
    await page.keyboard.press('Escape');
    await explanation.waitFor({ state: 'hidden' });
    const challenge = await openChallenge(page);
    const keys = challenge.getByRole('button');
    await eventually(async () => assert.deepEqual(await keys.allTextContents(), ['Auto', '6', '7', '8', '9', '10']));
    const places = () => keys.evaluateAll(list => list.map(el => [el.getBoundingClientRect().left, el.getBoundingClientRect().top]));
    // The dialog scales in; a place measured on the way is not where the keys rest.
    await page.locator('.settings-dialog').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const resting = await places();
    const six = challenge.getByRole('button', { name: '6', exact: true });
    await six.hover();
    await challenge.getByText('About 16,777,216 attempts on average.').waitFor();
    await atOnce(async () => assert.deepEqual(await places(), resting, 'The keys stay under the pointer while the value line changes'));
    await atOnce(async () => assert.equal(await strip.locator('i').count(), 4, 'Hovering only previews the challenge'));
    await six.click();
    await expect(six).toHaveAttribute('aria-pressed', 'true');
    await atOnce(async () => assert.deepEqual(await places(), resting, 'Choosing a challenge moves no key'));
    await expect(strip.locator('i')).toHaveCount(6);
    await expect(page.locator('#block-seconds')).toBeDisabled();
    await challenge.getByRole('button', { name: 'Auto', exact: true }).click();
    await expect(page.locator('#block-seconds')).toBeEnabled();
    await expect(strip.locator('i')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await page.locator('.settings-dialog').waitFor({ state: 'detached' });
    const mine = desk.getByRole('button', { name: 'Mine block', exact: true });
    const start = page.getByRole('button', { name: 'Press to mine · block #1' });
    const lid = page.locator('.chain-band-cand .block-lid');
    const rim = lid.locator('.play-rim');
    await rim.waitFor();
    await eventually(async () => {
      const idle = await lid.evaluate(el => {
        const light = el.querySelector('.block-light');
        const body = el.parentElement.querySelector('.block-body');
        const float = el.getAnimations().find((/** @type {CSSAnimation} */ a) => a.animationName === 'idle-float');
        const glow = light.getAnimations().find((/** @type {CSSAnimation} */ a) => a.animationName === 'idle-reflection');
        if (!float || !glow) return null;
        const sample = ms => {
          float.currentTime = glow.currentTime = ms;
          return [el.getBoundingClientRect().top, Number(getComputedStyle(light).opacity)];
        };
        const [low, dim] = sample(0);
        const [high, bright] = sample(1900);
        return { lift: low - high, glow: bright - dim, layers: getComputedStyle(body).backgroundImage };
      });
      assert.ok(idle && Math.abs(idle.lift - 7) < .1 && Math.abs(idle.glow - .22) < .01,
        'The ready lid rises 7px as its reflection brightens');
      assert.match(idle.layers, /circuit-.*\.webp/);
    });
    await start.hover();
    await rim.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    await eventually(async () => assert.equal(await rim.evaluate(el => getComputedStyle(el).opacity), '1'));
    await page.mouse.down();
    const pressed = await lid.boundingBox();
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await eventually(async () => assert.ok(pressed.y > (await lid.boundingBox()).y, 'the lid yields while pressed'));
    await expect(page.locator('.chain-band-tile'), 'releasing outside cancels').toHaveCount(1);
    // Sample the same seal from the find through the slide and removal of is-found.
    await page.evaluate(() => {
      const prints = new Set(), angles = [], pixelFrames = [];
      let pixelHandoff = false, impact = false, reward = false, tickerFlight = false;
      let litBeforeStrike = false, coveredAfterStrike = false, heart = null;
      function sample() {
        const tile = document.querySelector('.chain-band-item[data-index="1"]');
        const disc = tile?.querySelector('.seal-disc');
        if (disc) {
          tickerFlight ||= !!document.querySelector('.pan-sparks');
          reward ||= !!document.querySelector('.nova-flight canvas[data-route="reward"]');
          /** @type {HTMLCanvasElement} */
          const burst = tile.querySelector('.block-assembly > canvas[data-route="block"]');
          const fall = /** @type {(CSSAnimation & { currentTime: number })[]} */ (tile.querySelector('.block-stamp').getAnimations()).find(a => a.animationName === 'steel-drop');
          const matrix = tile.querySelector('.play-matrix');
          /** @type {SVGImageElement} */
          const miner = tile.querySelector('[data-gesture^="heart"] .miner-frames');
          if (miner && !heart && miner.getAnimations().some((/** @type {Animation & { currentTime: number }} */ a) => a.currentTime > 500 && a.currentTime < 1550)) {
            const offset = new DOMMatrix(getComputedStyle(miner).transform).m41;
            if (offset < 0 && offset > -62 * 36) heart = miner.href.baseVal;
          }
          if (fall && matrix) {
            const visible = getComputedStyle(matrix).visibility === 'visible';
            if (fall.currentTime < 545) litBeforeStrike ||= visible;
            else if (fall.currentTime < 900) coveredAfterStrike ||= !visible;
          }
          if (burst && fall && fall.currentTime > 580 && !impact) {
            const ctx = burst.getContext('2d');
            const ring = ctx.getImageData(burst.width * .35, burst.height * .32, 16, burst.height * .06);
            impact = ring.data.some((v, i) => i % 4 === 3 && v > 32) &&
              !!tile.querySelector('.block-lid canvas') && !!tile.querySelector('.block-base canvas');
          }
          const style = getComputedStyle(disc);
          prints.add(disc.querySelector('svg').outerHTML);
          angles.push(style.rotate === 'none' ? 0 : parseFloat(style.rotate));
          const trail = tile.querySelector('.pixel-trail.is-running');
          if (trail && !trail.classList.contains('is-done')) {
            const name = tile.querySelector('.chain-band-tile-by');
            const digits = [...trail.querySelectorAll('.pixel-zero')];
            const frame = [getComputedStyle(name).opacity === '1',
              getComputedStyle(tile.querySelector('.block-display')).clipPath !== 'none',
              digits.length === tile.querySelectorAll('.filament i').length,
              digits.some(zero => Number(getComputedStyle(zero).opacity) > 0)];
            pixelFrames.push([Math.round(performance.now()), ...frame.map(Number)].join());
            pixelHandoff ||= frame.every(Boolean);
          }
          if (!tile.classList.contains('is-found')) {
            globalThis.sealTrace = { prints: prints.size, angles, pixelHandoff, pixelFrames, impact, reward, tickerFlight, heart,
              litBeforeStrike, coveredAfterStrike };
            return;
          }
        }
        requestAnimationFrame(sample);
      }
      sample();
    });
    await start.click();
    await page.locator('.mempool-card-tx[data-txid]').first().waitFor();
    const trace = await page.waitForFunction(() => globalThis.sealTrace);
    const { prints, angles, pixelHandoff, pixelFrames, impact, reward, tickerFlight, litBeforeStrike, coveredAfterStrike, heart } = await trace.jsonValue();
    assert.ok(heart, 'The first mined block plays the heart before the pixel handoff');
    await eventually(async () => assert.deepEqual(await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.width, image.height];
    }, heart), [63 * 36, 11 * 32], 'All miner frames and poses are available'));
    assert.ok(litBeforeStrike && coveredAfterStrike, 'The seal covers the play matrix on landing');
    await expect(page.locator('.chain-band-tile .play-matrix'), 'No play marks on stored blocks').toHaveCount(0);
    assert.ok(impact, 'The falling seal strikes a lit ring with reflected sparks on lid and base');
    assert.ok(reward && !tickerFlight, 'Only the reward flies out of the first find');
    await expect(page.locator('.spark-layer, .forge-reflection'), 'No leftover canvases').toHaveCount(0);
    await page.waitForFunction(() => !document.querySelector('.floor-light')); // The afterglow ends by itself.
    assert.ok(pixelHandoff, `The name and leading zeros appear before the found highlight ends; ${angles.length} frames, handoff: ${JSON.stringify(pixelFrames)}`);
    await expect(page.locator('.pixel-trail'), 'No temporary zeros remain').toHaveCount(0);
    assert.equal(prints, 1, 'The same fingerprint lands and slides');
    assert.equal(angles[0], 180);
    assert.ok(angles.some(angle => angle > 0 && angle < 180), 'The disc turns as it lands');
    assert.ok(angles.every((angle, i) => !i || angle <= angles[i - 1]), 'No second turn');
    assert.deepEqual(angles.slice(-2), [0, 0], 'The angle is already final before the highlight clears');
    await expect(page.locator('.pending-flights')).toHaveCount(0);
    await mine.waitFor();
    await setChallenge(page, '7');
    await openChallenge(page);
    await six.click();
    await page.getByRole('button', { name: 'Keep chain' }).click();
    await eventually(async () => assert.equal(await target.locator('b').textContent(), '0000000'));
    await challenge.getByRole('button', { name: 'Auto', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.locator('.settings-dialog').waitFor({ state: 'detached' });
    await eventually(async () => assert.equal(await target.locator('b').textContent(), '0000'));
    const detailsToggle = page.getByRole('button', { name: 'Details for the chain' });
    const space = desk.getByRole('meter', { name: 'Block space of #2' });
    await desk.locator('.mempool-card-tx').first().waitFor();
    await expect(space).toHaveCount(0);
    await detailsToggle.click();
    await space.waitFor();
    await detailsToggle.click();
    await expect(space).toHaveCount(0);
    // The receipt and its flights share about 1.5 s: watch them together, not one after the other.
    await Promise.all([
      page.locator('.pending-flights [data-confirmed]').first().waitFor(),
      page.locator('.pending-flights:has([data-confirmed]) canvas[data-route="payment"]').first().waitFor(),
      page.getByText('Confirmed in #2', { exact: true }).waitFor(),
      page.getByRole('button', { name: 'Press to mine · block #2' }).press('Space')
    ]);
    await page.locator('.pan-success').waitFor();
    if (await page.locator('.leaderboard-ticker-viewport').count()) {
      await page.waitForFunction(() => !document.querySelector('.pan-success') ||
        getComputedStyle(document.querySelector('.leaderboard-ticker-viewport')).opacity === '0');
    }
    await page.screenshot({ path: join(output, 'panorama.png') });
    await page.reload();
    const sealed = page.locator('.chain-band-item[data-index="2"]');
    await sealed.locator('.filament').waitFor();
    await expect(intro).toHaveCount(0);
    const disclosure = page.getByRole('button', { name: 'Details for the chain' });
    const figures = page.locator('.chain-details');
    const zeros = await eventually(async () => {
      const zeros = await sealed.locator('.chain-band-tile-hash').innerText();
      assert.equal(await sealed.locator('.filament i').count(), zeros.match(/^0*/)[0].length);
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
      assert.equal(await disclosure.getAttribute('aria-controls'), await figures.getAttribute('id'));
      assert.equal(await figures.isVisible(), false);
      assert.match(zeros, /^[0-9a-f]{10}…[0-9a-f]{4}$/);
      return zeros;
    });
    await expect(sealed.locator('.chain-band-tile-prev, .chain-band-pace')).toHaveCount(0);
    await disclosure.press('Enter');
    await figures.locator('.kf').waitFor();
    await expect(figures).toHaveText(/#3 reward incl\. fees · \d/, { useInnerText: true });
    await expect(sealed.locator('.chain-band-time')).toHaveText(/^took [\d.]+ s$/, { useInnerText: true });
    await expect(sealed.locator('.chain-band-tile-prev, .chain-band-pace')).toHaveCount(2);
    await expect(sealed.locator('.chain-band-tile-hash')).toHaveText(/^[0-9a-f]{18}…\n[0-9a-f]{19}$/, { useInnerText: true });
    await disclosure.press('Escape');
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await eventually(async () => assert.equal(await sealed.locator('.chain-band-tile-hash').innerText(), zeros));
    // The light theme swaps only the housing base and lid, live and without touching the chain.
    const passes = () => eventually(async () => {
      const layers = await sealed.locator('.block-base, .block-body, .block-lid')
        .evaluateAll(layers => Promise.all(layers.map(async layer => {
          const image = new Image();
          image.src = getComputedStyle(layer).backgroundImage.slice(5, -2);
          await image.decode();
          return /** @type {[string, { url: string, width: number, height: number }]} */ ([layer.className,
            { url: image.src, width: image.naturalWidth, height: image.naturalHeight }]);
        })));
      for (const [, layer] of layers) assert.deepEqual([layer.width, layer.height], [1280, 1280], layer.url);
      return Object.fromEntries(layers);
    });
    const theme = name => page.waitForFunction(value => document.documentElement.dataset.theme === value, name);
    const hashes = () => page.locator('.chain-band-tile-hash').allInnerTexts();
    await theme('dark');
    const dark = await passes(), chain = await hashes();
    await menu(page, 'Light theme');
    await theme('light');
    const light = await eventually(async () => {
      const light = await passes();
      assert.notEqual(light['block-base'].url, dark['block-base'].url);
      assert.notEqual(light['block-lid'].url, dark['block-lid'].url);
      assert.deepEqual(light['block-body'], dark['block-body']);
      return light;
    });
    await assertSealCentered(sealed);
    await eventually(async () => assert.equal(await mine.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(71, 90, 116)'));
    await menu(page, 'Dark theme');
    await theme('dark');
    await eventually(async () => assert.deepEqual(await passes(), dark));
    await atOnce(async () => assert.deepEqual(await hashes(), chain));
    await verifyNetworkDesk(page);
    await atOnce(async () => assert.deepEqual(await hashes(), chain));
    const face = sealed.locator('.chain-band-tile-face');
    const tileDisc = sealed.locator('.seal-disc');
    await face.hover();
    const halo = await eventually(async () => {
      const halo = await tileDisc.evaluate(async el => {
        await Promise.all(el.getAnimations().map(a => a.finished));
        return getComputedStyle(el).boxShadow;
      });
      assert.match(halo, /rgb\(247, 147, 26\) 0px 0px 18px 5px/);
      return halo;
    });
    await face.click();
    await page.mouse.move(1, 1);
    const inspector = page.locator('.pan-inspector');
    const sealRatio = root => root.locator('.block-stamp').evaluate(stamp =>
      stamp.offsetWidth / stamp.parentElement.offsetWidth);
    await eventually(async () => {
      const ratio = await sealRatio(sealed);
      assert.ok(ratio > .37 && ratio < .39, 'the seal fits inside the metal bezel');
      assert.ok(Math.abs(await sealRatio(inspector) - ratio) < .01, 'opening a block preserves the seal proportion');
    });
    await assertSealCentered(inspector);
    const disc = inspector.locator('.pan-model .seal-disc');
    await disc.evaluate(async el => {
      await Promise.all(el.getAnimations().map(animation => animation.finished));
    });
    await eventually(async () => assert.equal(await disc.evaluate(el => getComputedStyle(el).rotate), '180deg'));
    await eventually(async () => assert.equal(await disc.evaluate(el => getComputedStyle(el).boxShadow), halo));
    await eventually(async () => assert.equal(await tileDisc.evaluate(el => getComputedStyle(el).boxShadow), halo));
    await tileDisc.evaluate(el => el.addEventListener('transitionend', (/** @type {TransitionEvent} */ event) => {
      if (event.propertyName === 'box-shadow' && event.target === el) globalThis.afterglow = event.elapsedTime;
    }));
    await eventually(async () => assert.equal(await sealed.locator('.seal-disc').evaluate(el => getComputedStyle(el).rotate), 'none'));
    await expect(inspector.getByRole('button', { name: 'Details', exact: true })).toHaveCount(0);
    const proof = inspector.locator('.selected-block-rows .card-kit-kv').first();
    const hash = await eventually(async () => {
      const hash = await proof.locator('.selected-block-hash').textContent();
      assert.equal(hash.length, 64);
      assert.ok(hash.startsWith(zeros.slice(0, 10)));
      assert.ok(hash.endsWith(zeros.slice(-4)));
      assert.equal(await proof.locator('.seal-disc svg').getAttribute('aria-label'),
        await tileDisc.locator('svg').getAttribute('aria-label'));
      assert.equal(await inspector.locator('.header-bytes-note code').textContent(), hash);
      return hash;
    });
    await expect(inspector.locator('.block-tx-list')).toHaveCount(1);
    for (const [label, target] of /** @type {const} */ ([[/^Transactions · /, '.block-tx-head h3'], ['Header · 80 bytes', '.header-bytes-heading']])) {
      await inspector.getByRole('button', { name: label }).press('Enter');
      await expect(inspector.locator(target)).toBeFocused();
    }
    // Resize the same open inspector in both directions. The reading column,
    // not the window or the housing, determines the type step.
    for (const [width, size] of /** @type {const} */ ([[1440, '15px'], [1512, '18px'], [1440, '15px']])) {
      await page.setViewportSize({ width, height: 900 });
      await eventually(async () => {
        const layout = await inspector.evaluate(box => {
          const font = selector => getComputedStyle(box.querySelector(selector)).fontSize;
          const hashes = [...box.querySelectorAll('.selected-block-hash')];
          return {
            sizes: ['.selected-block-hash', '.header-bytes-raw', '.selected-block-facts dt'].map(font),
            headings: ['.card-kit-head h2', '.block-tx-head h3', '.header-bytes-heading'].map(font),
            complete: hashes.length > 0 && hashes.every(el => el.textContent.length === 64 &&
              el.scrollWidth <= el.clientWidth && el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))),
          };
        });
        assert.deepEqual(layout, { sizes: [size, size, size], headings: ['24px', '20px', '20px'], complete: true },
          `Full hashes and adaptive block typography at ${width}px`);
      });
    }
    await disc.evaluate(el => {
      function sample() {
        if (!el.isConnected) return;
        globalThis.returnAngle = parseFloat(getComputedStyle(el).rotate);
        requestAnimationFrame(sample);
      }
      sample();
    });
    await page.getByRole('button', { name: 'Close block', exact: true }).click();
    await inspector.waitFor({ state: 'detached' });
    await eventually(async () => assert.ok(await page.evaluate(() => globalThis.returnAngle < 180), 'The inspector reverses the turn on the way back'));
    await page.mouse.move(1, 1);
    await page.waitForFunction(() => globalThis.afterglow >= 1.19);
    await eventually(async () => assert.notEqual(await tileDisc.evaluate(el => getComputedStyle(el).boxShadow), halo));
    for (const width of [320, 390, 920, 1080, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await eventually(async () => {
        const rows = await page.locator('.mempool-card .card-kit-head').evaluate((/** @type {HTMLElement} */ head) => {
          const pill = head.querySelector('.card-kit-pill');
          const [text] = /** @type {Text[]} */ ([...pill.childNodes].filter(node => node.nodeType === 3));
          const before = text.data;
          const heights = ['5', 'Confirmed in #12'].map(label => {
            text.data = label;
            return head.offsetHeight;
          });
          text.data = before;
          return heights;
        });
        assert.equal(rows[0], rows[1], `The Mempool header keeps its rows at ${width}`);
      });
      if (width >= 1080) await eventually(async () => assert.equal(await page.locator('.top-bar').evaluate((/** @type {HTMLElement} */ el) => el.offsetHeight), 52, `One header row at ${width}`));
      await page.locator(width < 768 ? '.top-bar.is-compact' : '.top-bar:not(.is-compact)').waitFor();
      await page.locator('.pan-name').waitFor();
      await checkTools(page.locator('.top-bar'), 6);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await eventually(async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `No page overflow at ${width}`));
      await assertSealCentered(sealed);
      await eventually(async () => assert.ok(await sealed.evaluate(tile => {
        const number = tile.querySelector('.chain-band-num, .chain-band-mini-num');
        const center = label => {
          const range = document.createRange();
          range.selectNodeContents(label);
          const rect = range.getBoundingClientRect();
          return rect.x + rect.width / 2;
        };
        return getComputedStyle(number, '::before').content === 'none' &&
          Math.abs(center(number) - center(tile.querySelector('.chain-band-age'))) < 1;
      }), `Plain number centered above the age at ${width}`));
      await eventually(async () => assert.ok(await disclosure.evaluate((/** @type {HTMLElement} */ button) => {
        const network = document.querySelector('.wb-network');
        const wallet = getComputedStyle(document.querySelector('.wallets-card-new'));
        return button.offsetHeight === network.offsetHeight && parseFloat(wallet.borderRadius) >= parseFloat(wallet.height) / 2 &&
          wallet.height === getComputedStyle(document.querySelector('.mempool-card-action .btn-tinted')).height;
      }), `Matching header actions at ${width}`));
      if (width < 768) {
        await disclosure.click();
        await page.getByRole('button', { name: 'Show the blocks as a list' }).click();
        const listHeader = page.locator('.chain-timeline-head');
        await listHeader.locator('.wb-network').waitFor();
        await page.locator('.chain-timeline-row.is-cand .play-matrix').waitFor();
        await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
        await page.locator('.chain-timeline-extra').filter({ hasText: /took [\d.]+ s/ }).first().waitFor();
        await disclosure.click();
        await expect(page.locator('.chain-timeline-extra')).toHaveCount(0);
        await expect(page.locator('.chain-timeline-age').first()).toHaveText(/^\d+ (s|min) ago$/, { useInnerText: true });
        await eventually(async () => assert.ok(await listHeader.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth),
          `Row switch and Network both fit in the list at ${width}px`));
        await page.getByRole('button', { name: 'Show the blocks as a row' }).click();
        await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
        await sealed.locator('.chain-band-tile-face').click();
        const screen = inspector.locator('.pan-screen');
        await eventually(async () => {
          const readable = await screen.evaluate(el => [...el.children].every(line =>
            parseFloat(getComputedStyle(line).fontSize) >= 11 && line.scrollWidth <= line.clientWidth));
          assert.ok(readable, `Readable block display at ${width}px`);
        });
        await eventually(async () => assert.ok(await inspector.locator('.selected-block-hash').first().evaluate((el, expected) =>
          el.textContent === expected && getComputedStyle(el).fontSize === '15px' &&
          el.scrollWidth <= el.clientWidth && el.closest('.selected-block').scrollWidth <= el.closest('.selected-block').clientWidth, hash),
        `The full hash wraps inside the reading column at ${width}px`));
        await assertSealCentered(inspector);
        await eventually(async () => assert.ok(Math.abs(await sealRatio(inspector) - await sealRatio(sealed)) < .01));
        await page.keyboard.press('Escape');
        await inspector.waitFor({ state: 'detached' });
        const toggle = page.getByRole('button', { name: 'Menu', exact: true });
        await toggle.press('Enter');
        const popup = page.locator('.top-bar-menu');
        await expect(popup.getByRole('link', { name: 'Panorama' })).toHaveAttribute('aria-current', 'page');
        await eventually(async () => assert.equal(await popup.evaluate(el => el.scrollWidth <= el.clientWidth), true));
        await popup.getByRole('button', { name: 'Settings' }).click();
        await expect(page.locator('.settings-dialog-target')).toHaveCount(0);
        await page.locator('.settings-dialog').waitFor();
        await eventually(async () => assert.deepEqual(await page.locator('.block-time-presets [aria-pressed=true]').allInnerTexts(), ['10 s', 'Auto']));
        await eventually(async () => assert.ok(await page.locator('.settings-dialog').evaluate(el => el.scrollWidth <= el.clientWidth), `Settings fit at ${width}px`));
        await page.locator('#block-seconds').hover();
        await page.locator('.hint-layer').filter({ hasText: '1–600 seconds' }).waitFor();
        await page.getByRole('button', { name: '10 min', exact: true }).hover();
        await page.locator('.hint-layer').filter({ hasText: 'Bitcoin targets' }).waitFor();
        await page.mouse.move(0, 0);
        await page.keyboard.press('Escape');
        await page.locator('.settings-dialog').waitFor({ state: 'detached' });
        await expect(toggle).toBeFocused();
      }
    }
    // Old bookmarks, the logo and the simulator tab all reach this same chain.
    const palette = () => page.locator('.app-shell').evaluate(shell => {
      const style = getComputedStyle(shell);
      return ['--panel', '--blue', '--text'].map(token => style.getPropertyValue(token));
    });
    const panorama = await palette();
    await menu(page, 'Light theme');
    await page.goto(new URL('/#/panorama', baseURL).href);
    await page.reload();
    await theme('light');
    // A restored tile mounts before its lazy BlockAssembly has loaded.
    await sealed.locator('.block-lid').waitFor();
    await eventually(async () => assert.deepEqual(await passes(), light));
    await menu(page, 'Dark theme');
    await page.getByRole('link', { name: 'proofofwork.fyi home' }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Panorama' }).click();
    await page.locator('.is-panorama .pan-tools').waitFor();
    await expect(page.getByRole('link', { name: 'Workbench' })).toHaveCount(0);
    await atOnce(async () => assert.deepEqual(await hashes(), chain));
    await eventually(async () => assert.deepEqual(await palette(), panorama));
    await verifyLiveDetails(page, disclosure);
    assert.deepEqual(errors, []);
    return ['Panorama starts at Genesis, retains proofs, only flies confirmed payments from the mempool and swaps only base and lid with the theme'];
  } finally {
    await page.close();
  }
}
