import assert from 'node:assert/strict';
import { eventually } from './workbench.helpers.mjs';

// Expected answers independent of the application's answer key. Exercise a
// plausible misconception first; an observation or wrong choice must not finish.
const answers = {
  'copy-problem': 'The coin is already spent',
  'see-a-fingerprint': 'The exact text, spaces included',
  'change-one-letter': 'The counts cannot tell us',
  'change-fingerprint': 'Hash it once and check for 0',
  'why-guess': 'No advantage from names',
  'sealed-pages': '4 and 5',
  'earn-proof-of-work': 'Same winner, time may vary',
  'change-the-past': 'Its previous hash is stale',
  'send-first-coin': 'Zero',
  'win-mining-race': 'Still favored, not certain',
  'forge-a-block': 'Nothing; the payout is invalid',
  'survive-halving': '9 coins',
  'beat-difficulty-adjustment': '3 zeros',
  'follow-stronger-chain': 'B: more work',
  'predict-two-nodes': 'B until it learns more',
  'wait-for-confirmations': 'None in this sample only',
  'get-payment-in': '4 sat/B',
  'prove-a-payment': 'Inclusion under that root',
  'sign-a-payment': 'Restore “Pay 5” and use Alice’s key',
  'test-a-signature': 'Reject the invalid block'
};

export async function applyIdea(page, id) {
  const panel = page.locator('.mission-question.is-current:visible');
  await panel.waitFor({ timeout: 30000 });
  const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem('proofofwork-missions')));
  await eventually(async () => assert.equal((await progress()).review, id));
  const buttons = panel.getByRole('button');
  const wrong = (await buttons.allTextContents()).findIndex(label => label !== answers[id]);
  await buttons.nth(wrong).press('Enter');
  await panel.getByText('Try again.', { exact: true }).waitFor();
  await eventually(async () => assert.ok(!(await progress()).completed.includes(id)));
  await panel.getByRole('button', { name: answers[id], exact: true }).click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem('proofofwork-missions')).completed.includes(key), id);
}
