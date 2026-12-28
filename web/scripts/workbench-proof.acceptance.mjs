import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atOnce, eventually, expect, headerHash, menu, openContext, openPage, pageIn, POOL_HOST, settle, snapshot, workbench } from './workbench.helpers.mjs';

const reverse = hex => Buffer.from(hex, 'hex').reverse().toString('hex');
const sha256d = bytes => createHash('sha256').update(createHash('sha256').update(bytes).digest()).digest();
const txidOf = hex => sha256d(Buffer.from(hex, 'hex')).reverse().toString('hex');
const parentOf = (left, right) => sha256d(Buffer.concat([
  Buffer.from(left, 'hex').reverse(), Buffer.from(right, 'hex').reverse()
])).reverse().toString('hex');
const changeHash = hash => (hash[0] === '0' ? '1' : '0') + hash.slice(1);

// Independent tree and proof calculation: none of the app's Merkle code is imported.
function expectedProof(transactions, index) {
  let level = transactions.map(txidOf), position = index;
  const path = [], nodes = [level[index]];
  while (level.length > 1) {
    const left = position % 2 === 1;
    path.push({ side: left ? 'left' : 'right', hash: left ? level[position - 1] : level[position + 1] ?? level[position] });
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(parentOf(level[i], level[i + 1] ?? level[i]));
    level = next;
    position = Math.floor(position / 2);
    nodes.push(level[position]);
  }
  return { path, nodes, root: level[0] };
}

function savedHeader(block) {
  const bytes = Buffer.alloc(80);
  bytes.writeUInt32LE(block.version, 0);
  Buffer.from(reverse(block.previousHash), 'hex').copy(bytes, 4);
  Buffer.from(reverse(block.txRoot), 'hex').copy(bytes, 36);
  bytes.writeUInt32LE(block.time, 68);
  bytes.writeUInt32LE(block.bits, 72);
  bytes.writeUInt32LE(block.nonce, 76);
  return bytes.toString('hex');
}

const savedState = page => page.evaluate(() => ({
  chain: localStorage.getItem('proofofwork-chain'),
  missions: localStorage.getItem('proofofwork-missions')
}));

// Local mining only. All off-origin requests terminate in this synthetic network;
// even a new API path or telemetry host cannot reach the public leaderboard.
export async function verifyWorkbenchProof(browser, baseURL, output) {
  const origin = new URL(baseURL).origin;
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname) || origin === 'https://proofofwork.fyi',
    'Workbench proof acceptance requires a local preview or the canonical production origin');
  const errors = [], refusedPosts = [];
  let page;
  const poolHostname = new URL(POOL_HOST).hostname;
  // Every branch ends the request (abort, fulfill or continue) and never falls back, so the
  // catch-all, registered last, answers every request first and alone: each request is handled
  // and each POST counted exactly once. The isolation routes carry the same handler.
  const synthetic = async route => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() === 'POST') {
      refusedPosts.push(url.href);
      return route.abort('connectionrefused');
    }
    if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue();
    if (url.hostname === poolHostname) {
      return route.fulfill({ status: 503, contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Synthetic acceptance pool unavailable' }) });
    }
    return route.abort('connectionrefused');
  };
  const context = await openContext(browser, 'returning', { viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', serviceWorkers: 'block', pool: synthetic, telemetry: synthetic });
  try {
    await context.route('**/*', synthetic);
    await context.addInitScript(() => {
      localStorage.setItem('pow.analytics.enabled', 'false');
      if (localStorage.getItem('proofofwork-missions') === null) {
        localStorage.setItem('proofofwork-missions', JSON.stringify({ version: 2, completed: [], skipped: [], step: 0, data: {} }));
        localStorage.setItem('proofofwork-rail-collapsed', '1');
        localStorage.setItem('proofofwork-pool-name', 'proof-fixture');
      }
    });
    page = await pageIn(context);
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(baseURL);
    const wb = workbench(page);
    await wb.tile(0).waitFor();
    // The real demo funds its synthetic wallets. Then mine an explicit transfer,
    // rather than injecting serialized blocks or replacing the proof verifier.
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Lower difficulty', exact: true }).click();
    await page.getByRole('button', { name: 'Start demo', exact: true }).click();
    await wb.mine(2).click();
    await wb.mine(3).waitFor();
    await page.getByRole('button', { name: 'New transaction', exact: true }).click();
    const form = page.getByRole('form', { name: 'New transaction', exact: true });
    await form.getByRole('combobox', { name: 'From', exact: true }).selectOption('Alice');
    await form.getByRole('combobox', { name: 'To', exact: true }).selectOption('Bob');
    await form.getByLabel('Amount (proof-fixturescoin)', { exact: true }).fill('0.1');
    await form.getByLabel(/^Reference/).fill('Synthetic inclusion transfer');
    await form.getByRole('button', { name: 'Add to mempool', exact: true }).click();
    await form.waitFor({ state: 'hidden' });
    await wb.mine(3).click();
    await wb.mine(4).waitFor();
    await wb.select(3);
    const selected = page.locator('section.selected-block');
    await selected.getByRole('heading', { name: 'Block #3', exact: true }).waitFor();
    const transfer = selected.locator('.block-tx-item').filter({
      has: page.getByRole('button', { name: /^Alice → Bob/ })
    });
    await expect(transfer, 'The explicitly mined payment is present').toHaveCount(1);
    await transfer.locator('.block-tx-row').click();
    const { index, before, block, proof } = await eventually(async () => {
      const index = await transfer.evaluate(item => [...item.parentElement.children].indexOf(item));
      const before = await savedState(page);
      assert.ok(before.chain && before.missions, 'Mining and the progress fixture are persisted');
      const block = JSON.parse(before.chain).blocks[2];
      const proof = expectedProof(block.transactions, index);
      assert.equal(proof.root, block.txRoot);
      assert.equal(await transfer.locator('.block-tx-id code').innerText(), txidOf(block.transactions[index]));
      const cardHashes = await selected.locator('.card-kit-kv').evaluateAll(rows => Object.fromEntries(rows.map(row => [
        row.querySelector('dt')?.textContent, row.querySelector('.selected-block-hash')?.textContent
      ])));
      assert.equal(cardHashes.Hash, block.hash);
      assert.equal(cardHashes['Merkle root'], block.txRoot);
      return { index, before, block, proof };
    });
    const selectedTxid = txidOf(block.transactions[index]);
    const workbenchBefore = await snapshot(page);
    const postsBeforeProof = refusedPosts.length;
    await transfer.getByRole('button', { name: 'Prove inclusion in Chain lab', exact: true }).click();
    const lab = page.locator('.merkle-proof');
    const source = lab.getByRole('region', { name: 'Panorama block copy', exact: true });
    await source.getByRole('heading', { name: `Your block #3 · ${block.transactions.length} transactions`, exact: true }).waitFor();
    const txid = () => lab.getByLabel(`Transaction ID of transaction ${index}`, { exact: true });
    const verdict = text => lab.locator('.stage-pill').getByText(text, { exact: true });
    const computedRoot = () => lab.locator('.merkle-proof-level > code').last().innerText();
    const fixedHeader = () => lab.locator('.merkle-proof-header dd code').allTextContents();
    await verdict('Inclusion proven').waitFor();
    // Reset from a lab used to erase the Panorama save immediately, leaving this copy on screen.
    const more = page.locator('.top-bar-more');
    await more.click();
    await page.locator('.top-bar-menu').getByRole('button', { name: 'Restart chain' }).click();
    const restart = page.getByRole('dialog', { name: 'Restart chain' });
    await restart.waitFor();
    await expect(restart.getByRole('button', { name: 'Keep chain' })).toBeFocused();
    await page.keyboard.press('Escape');
    await restart.waitFor({ state: 'detached' });
    await expect(more).toBeFocused();
    await atOnce(async () => assert.deepEqual(await savedState(page), before, 'Escape keeps the chain and the learner’s progress'));
    await expect(txid()).toHaveValue(selectedTxid);
    await eventually(async () => assert.deepEqual(await fixedHeader(), [block.txRoot, block.hash]));
    await eventually(async () => assert.equal(await computedRoot(), proof.root));
    await eventually(async () => assert.deepEqual(await lab.locator('.merkle-proof-level > code').allTextContents(), proof.nodes));
    for (const [level, sibling] of proof.path.entries()) {
      await expect(lab.getByLabel(`Sibling at level ${level} (on the ${sibling.side})`, { exact: true })).toHaveValue(sibling.hash);
    }
    await lab.getByText('Inspect the 80 header bytes', { exact: true }).click();
    await eventually(async () => {
      const header = (await lab.locator('.header-bytes-raw').allTextContents()).join('');
      assert.equal(header, savedHeader(block));
      assert.equal(headerHash(header), block.hash);
      assert.equal(reverse(header.slice(72, 136)), block.txRoot);
    });
    await lab.getByText('Copied raw transaction bytes', { exact: true }).click();
    await eventually(async () => assert.equal(await lab.locator('details', { hasText: 'Copied raw transaction bytes' }).locator('code').innerText(), block.transactions[index]));

    const sibling = lab.getByLabel(/^Sibling at level 0 /);
    const originalSibling = await sibling.inputValue();
    await sibling.fill(changeHash(originalSibling));
    await verdict('Inclusion not proven').waitFor();
    await eventually(async () => assert.notEqual(await computedRoot(), block.txRoot));
    await atOnce(async () => assert.deepEqual(await fixedHeader(), [block.txRoot, block.hash], 'A sibling edit cannot rewrite the held header'));
    await page.getByRole('button', { name: 'Two nodes', exact: true }).click();
    await page.locator('.node-views').waitFor();
    await page.goBack();
    await source.waitFor();
    await expect(sibling, 'Back restores edits to the copy').toHaveValue(changeHash(originalSibling));
    await page.getByRole('button', { name: 'Two nodes', exact: true }).click();
    await page.getByRole('button', { name: 'Prove a payment', exact: true }).click();
    await source.waitFor();
    await expect(sibling, 'Tabs retain the imported exercise').toHaveValue(changeHash(originalSibling));
    await verdict('Inclusion not proven').waitFor();
    await atOnce(async () => assert.deepEqual(await savedState(page), before, 'A failed proof cannot change chain or mission progress'));
    await lab.getByRole('button', { name: 'Reset proof', exact: true }).click();
    await verdict('Inclusion proven').waitFor();
    await expect(sibling).toHaveValue(originalSibling);
    await txid().fill(changeHash(selectedTxid));
    await verdict('Inclusion not proven').waitFor();
    await eventually(async () => assert.notEqual(await computedRoot(), block.txRoot));
    await lab.getByRole('button', { name: 'Reset proof', exact: true }).click();
    await verdict('Inclusion proven').waitFor();
    await expect(txid()).toHaveValue(selectedTxid);
    await eventually(async () => assert.deepEqual(await fixedHeader(), [block.txRoot, block.hash]));

    for (const theme of ['dark', 'light']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) await menu(page, theme === 'light' ? 'Light theme' : 'Dark theme');
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        await settle(page);
        await eventually(async () => {
          const fits = await lab.evaluate(element => ({ viewport: innerWidth, page: document.documentElement.scrollWidth,
            width: element.clientWidth, contents: element.scrollWidth }));
          assert.ok(fits.page <= fits.viewport && fits.contents <= fits.width, JSON.stringify({ theme, ...fits }));
        });
        await page.evaluate(() => { scrollTo(0, 0); document.querySelector('.chain-lab').scrollTop = 0; });
        await page.screenshot({ path: join(output, `workbench-proof-${theme}-${width}.png`), fullPage: true });
        await lab.locator('.merkle-proof-path').scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(output, `workbench-proof-path-${theme}-${width}.png`), fullPage: true });
      }
    }
    await atOnce(async () => assert.deepEqual(await savedState(page), before, 'Proof editing, reset and theme changes preserve serialized chain and missions'));
    await source.getByRole('button', { name: 'Back to Panorama', exact: true }).click();
    await selected.getByRole('heading', { name: 'Block #3', exact: true }).waitFor();
    await expect(wb.tile(3), 'Back retains the selected source block').toHaveAttribute('aria-pressed', 'true');
    await eventually(async () => assert.deepEqual(await snapshot(page), workbenchBefore, 'Wallets and the next block remain unchanged'));
    await atOnce(async () => assert.deepEqual(await savedState(page), before));

    // Reopening captures the same untouched source; examples remain independently available.
    const row = selected.locator('.block-tx-item').nth(index);
    if (await row.locator('.block-tx-row').getAttribute('aria-expanded') !== 'true') await row.locator('.block-tx-row').click();
    await row.getByRole('button', { name: 'Prove inclusion in Chain lab', exact: true }).click();
    await verdict('Inclusion proven').waitFor();
    await expect(txid()).toHaveValue(selectedTxid);
    await source.getByRole('button', { name: 'Use example block', exact: true }).click();
    await source.waitFor({ state: 'hidden' });
    await expect(lab.getByRole('group', { name: 'Transactions in the block', exact: true }).filter({ visible: true })).not.toHaveCount(0);
    await lab.getByLabel('Payment text of transaction 5', { exact: true }).waitFor();
    await verdict('Inclusion proven').waitFor();
    await atOnce(async () => assert.deepEqual(await savedState(page), before, 'Switching to an example leaves the saved workbench and progress untouched'));
    await page.goto(new URL('/#/page-challenge', baseURL).href);
    const challenge = page.getByRole('region', { name: 'Which seals need replacing?' });
    await challenge.getByLabel('No pages').check();
    for (const name of ['Change page 2 and check', 'Reseal page 2', 'Relink and reseal page 3']) {
      await challenge.getByRole('button', { name, exact: true }).click();
    }
    await challenge.getByText(/All three pages fit/).waitFor();
    await page.reload();
    await challenge.getByLabel('No pages').waitFor();
    await atOnce(async () => assert.deepEqual(await savedState(page), before, 'Repairing the challenge preserves the mined chain and missions across reload'));
    assert.equal(refusedPosts.length, postsBeforeProof, 'Inspecting and editing a proof submits no new POST requests');
    assert.deepEqual(errors, [], 'Own-payment proof has no uncaught page errors');
    for (const locale of ['en-US', 'de-DE']) await verifyLargeRoots(browser, baseURL, locale);
    return [
      'Merkle proof: with 200 % text at 320 and 390 px the block stands above two whole, aligned roots, in both languages',
      'Workbench proof: mined transfer TXID, raw bytes, header hash/root and every sibling verified with independent SHA-256d',
      'Workbench proof: sibling/TXID edits fail, Reset restores the same copy, Back preserves selection, wallets, serialized chain and missions',
      'Workbench proof: example switch, dark/light 390/1440 layouts and screenshots; isolated network refuses all external writes'
    ];
  } finally { await context.close(); }
}

// With twice the text size on a phone the block stands above both roots, and nothing widens the lab.
async function verifyLargeRoots(browser, baseURL, locale) {
  const page = await openPage(browser, 'returning', { locale, viewport: { width: 390, height: 784 }, reducedMotion: 'reduce' });
  try {
    await page.addInitScript({ path: fileURLToPath(new URL('./page-rules.page.js', import.meta.url)) });
    await page.goto(new URL('/#/chain-lab/merkle', baseURL).href);
    const lab = page.locator('.merkle-proof');
    const measure = () => lab.evaluate(root => {
      const boxes = selector => [...root.querySelectorAll(selector)].map(element => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom, text: element.textContent, cut: element.scrollWidth > element.clientWidth };
      });
      return { room: root.clientWidth, contents: root.scrollWidth, window: innerWidth, block: boxes('.merkle-proof-block .stage-block')[0], roots: boxes('.merkle-proof-block code'),
        pill: boxes('.stage-pill')[0], legend: boxes('.merkle-proof-legend li') };
    });
    await lab.locator('.merkle-proof-block').waitFor();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 784 });
      await eventually(async () => {
        const { block, roots } = await measure();
        assert.ok(block.right <= roots[0].left, `Beside the block at normal size, ${width}`);
      });
    }
    await lab.locator('.merkle-proof-sibling input').first().fill('f'.repeat(64));
    await lab.locator('.merkle-proof-block .is-negative').waitFor();
    await expect(lab.locator('.stage-say')).toHaveText(/(level|Ebene) 1/);
    await page.evaluate(() => /** @type {any} */ (globalThis).invariants.enlarge());
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 784 });
      await eventually(async () => {
        const now = await measure();
        const at = `${locale} ${width}: ${JSON.stringify(now)}`;
        assert.ok(now.contents <= now.room, `The lab stays within the window, ${at}`);
        assert.equal(now.roots.length, 2);
        assert.ok(now.block.bottom <= now.roots[0].top && now.roots[0].left === now.roots[1].left, `Both roots below the block, ${at}`);
        assert.ok(now.roots.every(root => !root.cut && root.right <= now.window && /^[0-9a-f]{8}…[0-9a-f]{4}$/.test(root.text)), `Both roots whole, ${at}`);
        assert.ok(now.pill.right <= now.window && !now.pill.cut, `The verdict wraps, ${at}`);
        assert.ok(now.legend.every((line, index) => !line.cut && (!index || line.top >= now.legend[index - 1].bottom || line.left >= now.legend[index - 1].right)), `The legend lines stay apart, ${at}`);
      });
    }
  } finally { await page.close(); }
}
