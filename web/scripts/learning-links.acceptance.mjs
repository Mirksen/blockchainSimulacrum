import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyLearningLinks(browser, baseURL, output) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  const events = [];
  try {
    await context.route('https://api.proofofwork.fyi/**', route => route.abort('connectionrefused'));
    await context.route('https://eu.i.posthog.com/**', async route => {
      if (route.request().method() === 'POST') events.push(route.request().postDataJSON());
      await route.fulfill({ json: { status: 1 }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await context.addInitScript(() => localStorage.setItem('pow.analytics.enabled', 'true'));
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    const button = name => page.getByRole('button', { name, exact: true });
    const starts = () => events.filter(e => e.event === 'mission_started').map(e => e.properties.mission);
    const active = name => page.getByRole('button', { name, exact: true, pressed: true });
    const direct = hash => page.goto(new URL('/#/' + hash, baseURL).href);

    await direct('chain-lab/confirmations');
    await active('Double spend').waitFor();
    assert.ok(await button('Compare 100 orders each').isDisabled());
    for (const radio of await page.getByRole('radio').all()) {
      const besideText = await radio.evaluate(input => {
        const label = input.closest('label');
        const text = document.createRange();
        text.selectNodeContents(label.lastChild);
        const caption = text.getBoundingClientRect();
        const control = input.getBoundingClientRect();
        return control.right <= caption.left && control.bottom > caption.top && control.top < caption.bottom;
      });
      assert.ok(besideText, 'Each shipping choice sits beside its text');
    }
    await page.getByRole('radio', { name: 'Ship now' }).check();
    const reason = page.getByRole('textbox', { name: /Why/ });
    await reason.fill('Synthetic private explanation');
    await button('Compare 100 orders each').click();
    const results = page.getByRole('region', { name: 'Shipping comparison' });
    await results.scrollIntoViewIfNeeded();
    assert.equal(await results.getByText(/^\d+ of 100$/).count(), 2);
    assert.equal(await page.locator('.chain-lab').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await page.screenshot({ path: join(output, 'shipping-comparison-390.png') });
    await button('Two nodes').click();
    await page.waitForURL(/#\/chain-lab\/nodes$/);
    await page.goBack();
    await active('Double spend').waitFor();
    await page.goForward();
    await active('Two nodes').waitFor();
    await page.reload();
    await active('Two nodes').waitFor();
    await direct('chain-lab/confirmations');
    assert.equal(await reason.inputValue(), '');
    assert.equal(await page.getByRole('radio', { name: 'Ship now' }).isChecked(), false);
    assert.ok(!JSON.stringify(events).includes('Synthetic private explanation'));

    await direct('basics');
    await button('Next scene').click();
    await page.getByLabel('Your text', { exact: true }).waitFor();
    assert.equal(await page.locator('.coach-mark.is-active').count(), 0);
    await direct('start');
    await page.getByRole('button', { name: /^Hashes are new/ }).click();
    for (const action of ['Send photo to Bob', 'Send coin to Bob', 'Send same coin to Carol']) await button(action).click();
    await page.getByRole('switch', { name: 'Shared list' }).click();
    await button('Send coin to Bob').click();
    await button('Send same coin to Carol').click();
    await page.getByText('The list stopped a double spend.').waitFor();
    await page.waitForLoadState('networkidle');
    if (process.env.EXPECT_POSTHOG === '1') assert.deepEqual(starts(), ['copy-problem']);
    const box = await button('Continue').boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 844, 'Continue is in view after rejecting the duplicate');
    await page.screenshot({ path: join(output, 'copy-stopped-390.png') });
    await page.locator('.mission-rail-bar:visible').click();
    await button('Show me').click();
    await page.waitForFunction(() => document.activeElement?.matches('.basics textarea'));
    await page.waitForLoadState('networkidle');
    if (process.env.EXPECT_POSTHOG === '1') assert.deepEqual(starts(), ['copy-problem', 'see-a-fingerprint']);
    await page.goBack();
    await page.getByRole('heading', { name: 'The copy problem', exact: true }).waitFor();
    await page.goForward();
    await page.getByLabel('Your text', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    return ['Linked experiments preserve history and keep answers local. Guided Basics waits for the visible scene and focuses Show me.'];
  } finally { await context.close(); }
}
