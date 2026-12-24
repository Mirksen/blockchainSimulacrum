import assert from 'node:assert/strict';
import { applyIdea } from './transfer.helpers.mjs';
import { join } from 'node:path';
import { isolateNetwork, TELEMETRY_HOST } from './workbench.helpers.mjs';

export async function verifyLearningLinks(browser, baseURL, output) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  const events = [];
  try {
    await isolateNetwork(context, { telemetry: async route => {
      if (route.request().method() === 'POST') events.push(route.request().postDataJSON());
      await route.fulfill({ json: { status: 1 }, headers: { 'Access-Control-Allow-Origin': '*' } });
    } });
    await context.addInitScript(() => localStorage.setItem('pow.analytics.enabled', 'true'));
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    const button = name => page.getByRole('button', { name, exact: true });
    const received = predicate => page.waitForResponse(response => {
      const request = response.request();
      return request.url().startsWith(TELEMETRY_HOST + '/') && request.method() === 'POST' && predicate(request.postDataJSON());
    });
    const starts = () => events.filter(e => e.event === 'mission_started').map(e => e.properties.mission);
    const picker = page.getByRole('combobox', { name: 'Chain lab experiment' });
    const active = name => page.locator('.chain-lab-picker > span').getByText(name, { exact: true });
    const direct = hash => page.goto(new URL('/#/' + hash, baseURL).href);

    await direct('chain-lab/confirmations');
    await active('Double spend').waitFor();
    if (process.env.EXPECT_POSTHOG === '1') {
      await page.waitForLoadState('networkidle');
      const captured = name => events.filter(e => e.event === name).map(e => e.properties);
      assert.equal(captured('lesson_link_opened')[0].lesson, 'confirmations');
      await direct('start');
      const practiced = received(e => e.event === 'practice_completed');
      await page.getByRole('link', { name: 'Can I spend the same coin twice?' }).click();
      for (const action of ['Send photo to Bob', 'Send coin to Bob', 'Send same coin to Carol']) await button(action).click();
      await page.getByRole('switch', { name: 'Shared list' }).click();
      await button('Send coin to Bob').click();
      await button('Send same coin to Carol').click();
      await practiced;
      assert.deepEqual(captured('start_chosen').map(p => [p.choice, p.lesson]), [['question', 'copy-problem']]);
      for (const name of ['practice_started', 'practice_completed']) {
        assert.deepEqual(captured(name).map(p => p.mission), ['copy-problem']);
      }
      assert.equal(captured('mission_completed').length, 0);
      assert.deepEqual(starts(), []);
      await direct('chain-lab/keys');
      await button('Sign as Alice').click();
      const field = page.getByLabel('Payment', { exact: true });
      await field.pressSequentially('123456');
      await direct('chain-lab/merkle');
      await page.getByRole('button', { name: /^Tx 0 / }).click();
      await page.getByLabel(/^Payment text of transaction/).fill('Synthetic private explanation');
      await direct('hash-lab');
      const found = received(e => e.properties.action === 'manual_hash_found');
      await page.locator('#text-hash-input').fill('Learner');
      await page.locator('.text-hash-proof').waitFor();
      await found;
      const actions = name => captured('experiment_action').filter(p => p.action === name);
      assert.equal(actions('manual_hash_found').length, 1);
      for (const name of ['signature_checked', 'merkle_checked']) {
        assert.deepEqual(actions(name).map(p => p.valid).sort(), [false, true]);
      }
      await direct('chain-lab/confirmations');
      await active('Double spend').waitFor();
    }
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
    assert.equal(await picker.locator('option').count(), 6);
    await picker.selectOption({ label: 'Two nodes' });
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
    await button('Skip scene').click();
    await page.getByLabel('Your text', { exact: true }).waitFor();
    assert.equal(await page.locator('.coach-mark.is-active').count(), 0);
    await direct('start');
    await page.getByRole('button', { name: /^Bitcoin is new/ }).click();
    for (const action of ['Send photo to Bob', 'Send coin to Bob', 'Send same coin to Carol']) await button(action).click();
    await page.getByRole('switch', { name: 'Shared list' }).click();
    await button('Send coin to Bob').click();
    await button('Send same coin to Carol').click();
    await page.getByText('The list stopped a double spend.').waitFor();
    await applyIdea(page, 'copy-problem');
    await page.waitForLoadState('networkidle');
    if (process.env.EXPECT_POSTHOG === '1') assert.deepEqual(starts(), ['copy-problem']);
    const box = await page.getByRole('button', { name: /^Next: / }).boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 844, 'The way on is in view after rejecting the duplicate');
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
    if (process.env.EXPECT_POSTHOG === '1') {
      // A choice made in another tab rotates the ID, even with no navigation.
      const changeSharing = enabled => page.evaluate(value => {
        const key = 'pow.analytics.enabled';
        localStorage.setItem(key, String(value));
        window.dispatchEvent(new StorageEvent('storage', { key, newValue: String(value) }));
      }, enabled);
      await page.waitForLoadState('networkidle');
      const oldId = events.at(-1).distinct_id;
      await changeSharing(false);
      const fresh = ['app_opened', 'view_opened', 'mission_started'].map(name =>
        received(e => e.distinct_id !== oldId && e.event === name));
      await changeSharing(true);
      const [opened] = await Promise.all(fresh);
      const newId = opened.request().postDataJSON().distinct_id;
      const current = events.filter(e => e.distinct_id === newId);
      assert.equal(current.filter(e => e.event === 'view_opened' && e.properties.view === 'basics').length, 1);
      assert.equal(current.filter(e => e.event === 'mission_started' && e.properties.mission === 'see-a-fingerprint').length, 1);
      assert.equal(current.filter(e => e.event === 'mission_completed').length, 0);
    }
    assert.deepEqual(errors, []);
    return ['Linked experiments preserve history and keep answers local. Guided Basics waits for the visible scene and focuses Show me.'];
  } finally { await context.close(); }
}
