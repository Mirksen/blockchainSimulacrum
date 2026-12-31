import assert from 'node:assert/strict';
import { join } from 'node:path';
import { MISSIONS } from '../src/lib/missions.js';
import { atOnce, eventually, expect, openContext, pageIn, progressBefore } from './workbench.helpers.mjs';

// Browser acceptance for the Chain lab missions Two nodes, Double spend and Sign a payment.
// Chain lab neither mines in the workbench nor contacts the pool, so these flows also run
// against the live site with analytics intercepted and the pool API isolated.

async function missionPage(browser, baseURL, id) {
  const events = [];
  const context = await openContext(browser, 'returning', { viewport: { width: 1512, height: 860 }, reducedMotion: 'reduce', telemetry: async route => {
    if (route.request().method() === 'POST') events.push(route.request().postDataJSON());
    await route.fulfill({ json: { status: 1 }, headers: { 'Access-Control-Allow-Origin': '*' } });
  } });
  const page = await pageIn(context);
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(baseURL);
  await page.getByRole('button', { name: 'Start demo', exact: true }).waitFor();
  // The fixture is written once, before any mission action: every earlier mission completed.
  await page.evaluate(progress => {
    localStorage.setItem('proofofwork-missions', JSON.stringify(progress));
    localStorage.setItem('proofofwork-rail-collapsed', '0');
  }, progressBefore(id));
  await page.reload();
  return { context, page, errors, events };
}
const progress = page => page.evaluate(() => JSON.parse(localStorage.getItem('proofofwork-missions')));
const coach = (page, target) => page.locator(`[data-coach-target="${target}"].is-active`);
const stepIs = (page, step) => page.waitForFunction(expected => JSON.parse(localStorage.getItem('proofofwork-missions')).step === expected, step);
import { applyIdea as completed } from './transfer.helpers.mjs';

async function verifyMissionEvents(events, id) {
  if (process.env.EXPECT_POSTHOG !== '1') return;
  const steps = MISSIONS.find(mission => mission.id === id).steps.map(step => step.id);
  await eventually(() => {
    const relevant = events.filter(({ properties }) => properties.mission === id);
    assert.deepEqual(relevant.filter(({ event }) => event === 'mission_started').map(({ properties }) => properties.step), [steps[0]]);
    assert.deepEqual([...new Set(relevant.filter(({ event }) => event === 'mission_step_completed').map(({ properties }) => properties.step))], steps);
    assert.equal(relevant.filter(({ event }) => event === 'mission_completed').length, 1);
  });
}

// Show me opens Chain lab on the mission's experiment.
async function showMe(page, title, experiment) {
  await page.getByRole('complementary', { name: 'Missions' }).getByRole('button', { name: 'Show me' }).click();
  const lab = page.locator('section.chain-lab');
  await lab.getByRole('heading', { name: title, exact: true }).waitFor();
  const choice = lab.getByRole('navigation', { name: 'Chain lab experiment' }).getByRole('button', { name: experiment, exact: true });
  await expect(choice, `Show me selects ${experiment}`).toHaveAttribute('aria-pressed', 'true');
  return lab;
}

export async function verifyTwoNodesMission(browser, baseURL, output) {
  const { context, page, errors, events } = await missionPage(browser, baseURL, 'predict-two-nodes');
  try {
    const lab = await showMe(page, 'How do two nodes agree?', 'Two nodes');
    await coach(page, 'chain-lab.nodes-predict').waitFor();
    await atOnce(async () => assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the prediction'));
    const status = lab.getByRole('status');
    const tie = lab.getByRole('button', { name: 'Deliver competing blocks', exact: true });
    await expect(tie, 'No delivery before a prediction').toBeDisabled();
    // A wrong prediction still completes the step: the mission asks to predict, not to be right.
    await lab.getByRole('radio', { name: 'Block 3A', exact: true }).check();
    await tie.click();
    await status.getByText(/You predicted Block 3A\. Not this time: Node 2 selected Block 3B\./).waitFor();
    await stepIs(page, 1);
    await coach(page, 'chain-lab.nodes-predict').waitFor();
    const extend = lab.getByRole('button', { name: 'Deliver block 4A to Node 1', exact: true });
    await expect(extend, 'Each delivery waits for its own prediction').toBeDisabled();
    await lab.getByRole('radio', { name: 'Block 4A', exact: true }).check();
    await extend.click();
    await status.getByText(/You predicted Block 4A\. Your prediction held\./).waitFor();
    await atOnce(async () => {
      const afterExtend = await progress(page);
      assert.equal(afterExtend.step, 1, 'The extend delivery is not the switch');
      assert.equal(afterExtend.completed.includes('predict-two-nodes'), false, 'Not completed before the switch');
    });
    const sw = lab.getByRole('button', { name: 'Deliver block 4A to Node 2', exact: true });
    await expect(sw, 'The switch waits for its prediction').toBeDisabled();
    await lab.getByRole('radio', { name: 'Block 4A', exact: true }).check();
    await sw.click();
    await status.getByText(/You predicted Block 4A\. Your prediction held\./).waitFor();
    await completed(page, 'predict-two-nodes');
    await verifyMissionEvents(events, 'predict-two-nodes');
    await page.screenshot({ path: join(output, 'mission-two-nodes-complete.png'), fullPage: true });
    await page.reload();
    await eventually(async () => assert.ok((await progress(page)).completed.includes('predict-two-nodes'), 'Completion survives reload'));
    assert.deepEqual(errors, []);
    return ['Two nodes mission: delivery waits for a prediction; a wrong tie prediction reveals "Not this time" and advances; extend and switch complete it; completion persists'];
  } finally { await context.close(); }
}

// Rows of the results table as [share, confirmations, attempts, reversed].
const resultRows = lab => lab.locator('.double-spend-results tbody tr')
  .evaluateAll(rows => rows.map(row => [...row.cells].slice(0, 4).map(cell => cell.textContent.trim())));

export async function verifyConfirmationsMission(browser, baseURL, output) {
  const { context, page, errors, events } = await missionPage(browser, baseURL, 'wait-for-confirmations');
  try {
    const lab = await showMe(page, 'What difference does waiting make?', 'Double spend');
    await coach(page, 'chain-lab.confirmations-batch').waitFor();
    await atOnce(async () => assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the mission'));
    // Compare matched batches without conditioning progress on a rare outcome.
    await lab.getByRole('button', { name: '40%', exact: true }).click();
    await expect(lab.getByRole('button', { name: '40%', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(lab.getByRole('button', { name: '0 confirmations', exact: true }), 'The merchant starts at 0 confirmations').toHaveAttribute('aria-pressed', 'true');
    const status = lab.getByRole('status');
    await lab.getByRole('button', { name: 'Run 100 attempts', exact: true }).click();
    await status.filter({ hasText: /^Shipped immediately · At 40% hash power, the model reversed \d+ of 100 payments\.$/ }).waitFor();
    await stepIs(page, 1);
    await coach(page, 'chain-lab.confirmations-batch').waitFor();
    await lab.getByRole('button', { name: '6 confirmations', exact: true }).click();
    await status.filter({ hasText: 'New setting · The payment block plus five more.' }).waitFor();
    await expect(lab.getByRole('button', { name: '6 confirmations', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await lab.getByRole('button', { name: 'Run 100 attempts', exact: true }).click();
    await status.filter({ hasText: /^At 40% hash power and 6 confirmations, the model reversed \d+ of 100 payments, compared with \d+ of 100 with immediate shipping\. One sample gives no guarantee\.$/ }).waitFor();
    await completed(page, 'wait-for-confirmations');
    await verifyMissionEvents(events, 'wait-for-confirmations');
    await eventually(async () => {
      const rows = await resultRows(lab);
      assert.equal(rows.length, 2, `Both settings in the table: ${JSON.stringify(rows)}`);
      assert.deepEqual(rows[0].slice(0, 3), ['40%', '0', '100'], `0 confirmations row: ${JSON.stringify(rows)}`);
      assert.deepEqual(rows[1].slice(0, 3), ['40%', '6', '100'], `6 confirmations row: ${JSON.stringify(rows)}`);
      for (const row of rows) assert.ok(Number(row[3]) >= 0 && Number(row[3]) <= 100);
      assert.ok((await status.textContent()).includes('reversed ' + rows[1][3] + ' of 100 payments, compared with ' + rows[0][3] + ' of 100'));
    });
    await page.screenshot({ path: join(output, 'mission-confirmations-complete.png'), fullPage: true });
    assert.deepEqual(errors, []);
    return [`Confirmations mission: two batches of 100 at the same share, then reason about an empty sample of reversals; the table keeps both settings`];
  } finally { await context.close(); }
}

export async function verifySignPaymentMission(browser, baseURL, output) {
  const { context, page, errors, events } = await missionPage(browser, baseURL, 'sign-a-payment');
  try {
    const lab = await showMe(page, 'Who signed this payment?', 'Sign a payment');
    await coach(page, 'chain-lab.keys-sign').waitFor();
    await atOnce(async () => assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the mission'));
    const verdict = text => lab.getByRole('status').filter({ hasText: text }).waitFor();
    const signAsAlice = async () => {
      await lab.getByRole('button', { name: 'Sign as Alice', exact: true }).click();
      await verdict('Alice signed this exact text. The signature matches the public key you chose.');
      await stepIs(page, 1);
      await coach(page, 'chain-lab.keys-check').waitFor();
    };
    await signAsAlice();
    // Switching the experiment drops the signature, so the mission starts over.
    const experiments = lab.getByRole('navigation', { name: 'Chain lab experiment' });
    await experiments.getByRole('button', { name: 'Two nodes', exact: true }).click();
    await stepIs(page, 0);
    await experiments.getByRole('button', { name: 'Sign a payment', exact: true }).click();
    await lab.getByRole('heading', { name: 'Who signed this payment?', exact: true }).waitFor();
    await verdict('Sign a payment first.');
    await atOnce(async () => assert.equal((await progress(page)).step, 0, 'Switching back does not restore the step'));
    await coach(page, 'chain-lab.keys-sign').waitFor();
    await signAsAlice();
    const payment = lab.getByLabel('Demo payment text', { exact: true });
    const changed = await eventually(async () => {
      const signed = await payment.inputValue();
      const changed = signed.replace(/\d+/, amount => String(Number(amount) + 2));
      assert.notEqual(changed, signed, `The payment names an amount: ${signed}`);
      return changed;
    });
    await payment.fill(changed);
    await verdict('Alice signed the sentence with 5 coins. The signature does not fit the new sentence with 7 coins.');
    await stepIs(page, 2);
    await coach(page, 'chain-lab.keys-sign').waitFor();
    await lab.getByRole('group', { name: 'Signer', exact: true }).getByRole('button', { name: 'Bob', exact: true }).click();
    const checkWith = lab.getByRole('group', { name: 'Check with the public key of', exact: true });
    await expect(checkWith.getByRole('button', { name: 'Alice’s public key', exact: true }), 'The check keeps Alice’s key').toHaveAttribute('aria-pressed', 'true');
    await lab.getByRole('button', { name: 'Sign as Bob', exact: true }).click();
    await expect(payment, 'Bob signs the payment as it stands').toHaveValue(changed);
    await verdict('You are checking with Alice’s key. Bob signed the text. Select Bob to check it.');
    await completed(page, 'sign-a-payment');
    await verifyMissionEvents(events, 'sign-a-payment');
    await page.screenshot({ path: join(output, 'mission-sign-payment-complete.png'), fullPage: true });
    await page.reload();
    await eventually(async () => assert.ok((await progress(page)).completed.includes('sign-a-payment'), 'Completion survives reload'));
    assert.deepEqual(errors, []);
    return ['Sign a payment mission: Alice’s signature checks; a switch of experiment restarts it; a changed amount fails; Bob’s signature fails Alice’s key and completes it; completion persists'];
  } finally { await context.close(); }
}
