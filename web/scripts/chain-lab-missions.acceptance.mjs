import assert from 'node:assert/strict';
import { join } from 'node:path';
import { MISSIONS } from '../src/lib/missions.js';
import { asReturningVisitor, progressBefore } from './workbench.helpers.mjs';

// Browser acceptance for the Chain lab missions Two nodes, Double spend and Sign a payment.
// Chain lab neither mines in the workbench nor contacts the pool, so these flows also run
// against the live site with analytics intercepted and the pool API isolated.

async function missionPage(browser, baseURL, id) {
  const context = await browser.newContext({ viewport: { width: 1512, height: 860 }, reducedMotion: 'reduce' });
  const events = [];
  await context.route('https://api.proofofwork.fyi/**', route => route.abort('connectionrefused'));
  await context.route('https://eu.i.posthog.com/**', async route => {
    if (route.request().method() === 'POST') events.push(route.request().postDataJSON());
    await route.fulfill({ json: { status: 1 }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await context.addInitScript(() => localStorage.setItem('pow.analytics.enabled', 'true'));
  await asReturningVisitor(context);
  const page = await context.newPage();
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
const completed = (page, id) => page.waitForFunction(mission => JSON.parse(localStorage.getItem('proofofwork-missions')).completed.includes(mission), id);

async function verifyMissionEvents(page, events, id) {
  if (process.env.EXPECT_POSTHOG !== '1') return;
  await page.waitForLoadState('networkidle');
  const steps = MISSIONS.find(mission => mission.id === id).steps.map(step => step.id);
  const relevant = events.filter(({ properties }) => properties.mission === id);
  assert.deepEqual(relevant.filter(({ event }) => event === 'mission_started').map(({ properties }) => properties.step), [steps[0]]);
  assert.deepEqual([...new Set(relevant.filter(({ event }) => event === 'mission_step_completed').map(({ properties }) => properties.step))], steps);
  assert.equal(relevant.filter(({ event }) => event === 'mission_completed').length, 1);
}

// Show me opens Chain lab on the mission's experiment.
async function showMe(page, title, experiment) {
  await page.getByRole('complementary', { name: 'Missions' }).getByRole('button', { name: 'Show me' }).click();
  const lab = page.locator('section.chain-lab');
  await lab.getByRole('heading', { name: title, exact: true }).waitFor();
  const choice = lab.getByRole('navigation', { name: 'Chain lab experiment' }).getByRole('button', { name: experiment, exact: true });
  assert.equal(await choice.getAttribute('aria-pressed'), 'true', `Show me selects ${experiment}`);
  return lab;
}

export async function verifyTwoNodesMission(browser, baseURL, output) {
  const { context, page, errors, events } = await missionPage(browser, baseURL, 'predict-two-nodes');
  try {
    const lab = await showMe(page, 'Two nodes', 'Two nodes');
    await coach(page, 'chain-lab.nodes-predict').waitFor();
    assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the prediction');
    const status = lab.locator('.node-views-status');
    const tie = lab.getByRole('button', { name: 'Deliver competing blocks', exact: true });
    assert.ok(await tie.isDisabled(), 'No delivery before a prediction');
    // A wrong prediction still completes the step: the mission asks to predict, not to be right.
    await lab.getByRole('radio', { name: 'Block 3A', exact: true }).check();
    await tie.click();
    await status.getByText(/You predicted Block 3A\. Not this time: Node 2 selected Block 3B\./).waitFor();
    await stepIs(page, 1);
    await coach(page, 'chain-lab.nodes-predict').waitFor();
    const extend = lab.getByRole('button', { name: 'Deliver block 4A to Node 1', exact: true });
    assert.ok(await extend.isDisabled(), 'Each delivery waits for its own prediction');
    await lab.getByRole('radio', { name: 'Block 4A', exact: true }).check();
    await extend.click();
    await status.getByText(/You predicted Block 4A\. Your prediction held\./).waitFor();
    const afterExtend = await progress(page);
    assert.equal(afterExtend.step, 1, 'The extend delivery is not the switch');
    assert.equal(afterExtend.completed.includes('predict-two-nodes'), false, 'Not completed before the switch');
    const sw = lab.getByRole('button', { name: 'Deliver block 4A to Node 2', exact: true });
    assert.ok(await sw.isDisabled(), 'The switch waits for its prediction');
    await lab.getByRole('radio', { name: 'Block 4A', exact: true }).check();
    await sw.click();
    await status.getByText(/You predicted Block 4A\. Your prediction held\./).waitFor();
    await completed(page, 'predict-two-nodes');
    await verifyMissionEvents(page, events, 'predict-two-nodes');
    await page.screenshot({ path: join(output, 'mission-two-nodes-complete.png'), fullPage: true });
    await page.reload();
    assert.ok((await progress(page)).completed.includes('predict-two-nodes'), 'Completion survives reload');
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
    const lab = await showMe(page, 'Double spend and confirmations', 'Double spend');
    await coach(page, 'chain-lab.confirmations-run').waitFor();
    assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the mission');
    // 40 % reverses an unconfirmed payment in most attempts, so the loop ends after a few.
    await lab.getByRole('button', { name: '40 %', exact: true }).click();
    assert.equal(await lab.getByRole('button', { name: '40 %', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await lab.getByRole('button', { name: '0 confirmations', exact: true }).getAttribute('aria-pressed'), 'true', 'The merchant starts at 0 confirmations');
    const run = lab.getByRole('button', { name: 'Run one attempt', exact: true });
    const status = lab.locator('.double-spend-status');
    const LIMIT = 60;
    let attempts = 0;
    let reversed = false;
    while (!reversed && attempts < LIMIT) {
      await run.click();
      attempts += 1;
      // The table counts this attempt once the click has rendered.
      await page.waitForFunction(count => document.querySelector('.double-spend-results tbody tr')?.cells[2]?.textContent.trim() === String(count), attempts);
      reversed = (await status.innerText()).startsWith('Payment reversed');
      if (!reversed) assert.equal((await progress(page)).step, 0, 'A kept payment does not advance the mission');
    }
    assert.ok(reversed, `No reversal in ${LIMIT} single attempts at 40 % and 0 confirmations`);
    await stepIs(page, 1);
    await coach(page, 'chain-lab.confirmations-batch').waitFor();
    await lab.getByRole('button', { name: '6 confirmations', exact: true }).click();
    assert.equal(await lab.getByRole('button', { name: '6 confirmations', exact: true }).getAttribute('aria-pressed'), 'true');
    await lab.getByRole('button', { name: 'Run 100 attempts', exact: true }).click();
    await status.getByText(/^100 attempts at 40 % and 6 confirmations: \d+ reversed\.$/).waitFor();
    await completed(page, 'wait-for-confirmations');
    await verifyMissionEvents(page, events, 'wait-for-confirmations');
    const rows = await resultRows(lab);
    assert.equal(rows.length, 2, `Both settings in the table: ${JSON.stringify(rows)}`);
    assert.deepEqual(rows[0].slice(0, 3), ['40 %', '0', String(attempts)], `0 confirmations row: ${JSON.stringify(rows)}`);
    assert.deepEqual(rows[1].slice(0, 3), ['40 %', '6', '100'], `6 confirmations row: ${JSON.stringify(rows)}`);
    assert.ok(Number(rows[0][3]) >= 1, `The unconfirmed row counts the reversal: ${JSON.stringify(rows)}`);
    await page.screenshot({ path: join(output, 'mission-confirmations-complete.png'), fullPage: true });
    assert.deepEqual(errors, []);
    return [`Confirmations mission: ${attempts} single attempt(s) at 0 confirmations until a reversal, then 100 at 6 confirmations complete it; the table keeps both settings`];
  } finally { await context.close(); }
}

export async function verifySignPaymentMission(browser, baseURL, output) {
  const { context, page, errors, events } = await missionPage(browser, baseURL, 'sign-a-payment');
  try {
    const lab = await showMe(page, 'Keys and signatures', 'Sign a payment');
    await coach(page, 'chain-lab.keys-sign').waitFor();
    assert.equal((await progress(page)).step, 0, 'Navigation cannot advance the mission');
    const verdict = lab.locator('.signature-lab-verdict');
    const signAsAlice = async () => {
      await lab.getByRole('button', { name: 'Sign as Alice', exact: true }).click();
      await verdict.getByText('Signature valid: this key signed exactly this text.', { exact: true }).waitFor();
      await stepIs(page, 1);
      await coach(page, 'chain-lab.keys-check').waitFor();
    };
    await signAsAlice();
    // Switching the experiment drops the signature, so the mission starts over.
    const experiments = lab.getByRole('navigation', { name: 'Chain lab experiment' });
    await experiments.getByRole('button', { name: 'Two nodes', exact: true }).click();
    await stepIs(page, 0);
    await experiments.getByRole('button', { name: 'Sign a payment', exact: true }).click();
    await lab.getByRole('heading', { name: 'Keys and signatures', exact: true }).waitFor();
    await verdict.getByText('Sign a payment first.', { exact: true }).waitFor();
    assert.equal((await progress(page)).step, 0, 'Switching back does not restore the step');
    await coach(page, 'chain-lab.keys-sign').waitFor();
    await signAsAlice();
    const checkText = lab.getByLabel('Payment to check', { exact: true });
    const signed = await checkText.inputValue();
    const changed = signed.replace(/\d+/, amount => String(Number(amount) + 2));
    assert.notEqual(changed, signed, `The payment names an amount: ${signed}`);
    await checkText.fill(changed);
    await verdict.getByText('Signature does not fit this key and text.', { exact: true }).waitFor();
    await verdict.getByText(/Why: the text differs from the signed one\./).waitFor();
    await stepIs(page, 2);
    await coach(page, 'chain-lab.keys-sign').waitFor();
    await lab.getByRole('group', { name: 'Signer', exact: true }).getByRole('button', { name: 'Bob', exact: true }).click();
    const checkWith = lab.getByRole('group', { name: 'Check with', exact: true });
    assert.equal(await checkWith.getByRole('button', { name: 'Alice’s public key', exact: true }).getAttribute('aria-pressed'), 'true', 'The check keeps Alice’s key');
    await lab.getByRole('button', { name: 'Sign as Bob', exact: true }).click();
    assert.equal(await checkText.inputValue(), signed, 'Signing copies the original payment into the check');
    await verdict.getByText(/Why: Bob signed it with Bob’s private key, not Alice’s\./).waitFor();
    await completed(page, 'sign-a-payment');
    await verifyMissionEvents(page, events, 'sign-a-payment');
    await page.screenshot({ path: join(output, 'mission-sign-payment-complete.png'), fullPage: true });
    await page.reload();
    assert.ok((await progress(page)).completed.includes('sign-a-payment'), 'Completion survives reload');
    assert.deepEqual(errors, []);
    return ['Sign a payment mission: Alice’s signature checks; a switch of experiment restarts it; a changed amount fails; Bob’s signature fails Alice’s key and completes it; completion persists'];
  } finally { await context.close(); }
}
