// @vitest-environment jsdom
// What a visitor reads must agree with the chain, for generated chains and edits, in the whole
// app and in the labs. These stand for: payments in a broken chain shown as confirmed, or
// counting blocks behind the break, an edited signature shown as fine, a block called valid or
// said to miss its target by a rule of the view's own, a reward announced without its fees or
// without the halving, settings lost on a reload, a field marked as wrong that nobody touched, a
// repair button that was switched off or did nothing, an edited hash that was not marked.
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { GuessScene } from '../../components/basics/scenes/GuessScene';
import { ChainLab } from '../../components/ChainLab';
import { DoubleSpendExperiment } from '../../components/DoubleSpendExperiment';
import { MerkleProof } from '../../components/MerkleProof';
import { ParticipantDetailsModal } from '../../components/ParticipantDetailsModal';
import { formatAmount } from '../../components/workbench/blockView';
import { formatReward } from '../../components/workbench/keyFigureText';
import { setLanguage } from '../../i18n.js';
import { Blockchain, createBlockchain } from '../../lib/blockchain';
import { CHAIN_KEY, CHAIN_VERSION, saveChain } from '../../lib/chainStore';
import { createWorkbenchSession } from '../../lib/workbenchSession';
import { eventfulChain, memoryStorage, mineNext, remine } from './mining';
import { seeded } from './random';
import released from '../fixtures/released-chains.json';

vi.mock('../../lib/wallet', async original => {
  const real = await original();
  return { ...real, deriveWallet: (await import('./random')).walletsLike(real.deriveWallet) };
});
vi.mock('../../lib/secp256k1', async original => (await import('./random')).remembered(await original()));
vi.mock('../../components/workbench/LeaderboardTicker', () => ({ LeaderboardTicker: () => null }));

const settled = () => act(async () => { await vi.dynamicImportSettled(); await new Promise(resolve => setTimeout(resolve, 0)); });
const click = async element => { fireEvent.click(element); await settled(); };
const labelled = (selector, pattern) => [...document.querySelectorAll(selector)].find(element => pattern.test(element.getAttribute('aria-label') ?? element.textContent));
const storedChain = () => JSON.parse(localStorage.getItem(CHAIN_KEY));

// Opens the app the way it starts after a reload, with `saved` in the storage.
async function open(saved = null, { panorama = false } = {}) {
  cleanup();
  if (saved) localStorage.setItem(CHAIN_KEY, JSON.stringify({ version: CHAIN_VERSION, ...saved }));
  localStorage.setItem('proofofwork-start', 'play');
  localStorage.setItem('proofofwork-step-by-step', panorama ? '0' : '1');
  localStorage.setItem('proofofwork-rail-collapsed', '1');
  localStorage.setItem('proofofwork-panorama-intro', 'hide');
  render(<App />);
  await settled();
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; };
  localStorage.clear();
  history.replaceState(null, '', '/');
  // chainStore.js remembers a save it refused; two new chains end that.
  for (let i = 0; i < 2; i++) saveChain(memoryStorage(), createBlockchain({ participants: [], miners: [] }));
});
afterEach(cleanup);

describe('an edited chain on the screen', () => {
  // The chain as it was, edited in different places, and mined again up to where that helps.
  function edits() {
    const make = change => { const chain = eventfulChain(createBlockchain, { blocks: 6 }); change(chain); return chain; };
    // An edit whose new hash still meets the target, which happens to one in sixteen.
    const lucky = chain => { for (let value = 1; !chain.inspectBlocks()[3].status.startsWith('hash') || !(chain.blockArray[3].createHash()[0] === '0'); value++) chain.tamperTransaction(3, 0, value / 1000); };
    return {
      'nothing changed': make(() => {}),
      'a reward edited': make(chain => chain.tamperTransaction(4, 0, 0.5)),
      'a reward edited, the hash still small enough': make(lucky),
      'a payment edited': make(chain => chain.tamperTransaction(2, 1, 0.125)),
      'a payment edited, its block mined again': make(chain => { chain.tamperTransaction(2, 1, 0.125); remine(chain, 2); }),
      'the newest reward lowered and mined again': make(chain => { chain.tamperTransaction(6, 0, 1); remine(chain, 6); })
    };
  }

  const readings = [];
  const read = async (name, chain) => {
    await open(chain.toSaved());
    const checks = chain.inspectBlocks();
    // The first block that breaks a rule, from the four separate checks and not from a status.
    const sound = checks.map(check => check.hashMatches && check.meetsTarget && check.linkIntact && check.signaturesValid && !check.issue);
    const broken = sound.indexOf(false);
    const end = broken < 0 ? checks.length : broken;
    for (let index = 1; index < checks.length; index++) {
      await click(labelled('.wb-band button', new RegExp(`^Block ${index}(,|$)`)));
      const card = document.querySelector(`section[aria-label="Block ${index}"]`);
      const reading = { name, index, check: checks[index], sound: sound[index], end, text: card.textContent, pill: card.querySelector('.card-kit-pill').textContent,
        newHashMeets: chain.blockArray[index].createHash()[0] === '0', payments: [] };
      readings.push(reading);
      const rows = card.querySelectorAll('.block-tx-row').length;
      for (let i = 0; i < rows; i++) {
        const tx = chain.blockArray[index].transactions[i];
        const row = card.querySelectorAll('.block-tx-row')[i];
        if (row.getAttribute('aria-expanded') !== 'true') await click(row);
        await click(labelled('.block-tx-more', /^Scripts, signature/));
        const dialog = document.querySelector('.transaction-details-modal');
        // Signed by the owner of every coin it spends, with coins that exist.
        const spent = tx.inputs.map(input => chain.blockArray.flatMap(block => block.transactions).find(parent => parent.createHash() === input.txid)?.outputs[input.vout]);
        reading.payments.push({ status: dialog.querySelector('.details-modal-title .details-modal-pill').textContent, shownGood: Boolean(dialog.querySelector('.details-modal-sig.is-ok')),
          good: !tx.isCoinbase && spent.every((coin, at) => coin && tx.verifyInput(at, coin.scriptPubKey)) });
        await click(dialog.querySelector('.details-modal-close'));
      }
    }
  };
  it('can be read block by block', async () => {
    for (const [name, chain] of Object.entries(edits())) await read(name, chain);
    expect(readings).toHaveLength(36);
    expect(readings.flatMap(({ payments }) => payments).length).toBeGreaterThan(50);
    // Every kind of failure is there, or the invariants below would hold for nothing.
    expect(new Set(readings.map(({ check }) => check.status))).toEqual(new Set(['valid', 'hash-mismatch', 'signature-invalid', 'transaction-invalid', 'link-broken', 'built-on-broken']));
    expect(readings.some(({ check, newHashMeets }) => !check.hashMatches && newHashMeets)).toBe(true);
  });
  const all = test => readings.flatMap(reading => { const wrong = test(reading); return wrong ? [`${reading.name}, block ${reading.index}: ${wrong}`] : []; });

  it('confirms a payment by the sound blocks from its own on', () => {
    expect(all(({ index, end, payments }) => {
      const expected = index >= end ? 'Not valid' : end - index === 1 ? '1 confirmation' : `${end - index} confirmations`;
      return payments.some(({ status }) => status !== expected) && `${payments.map(({ status }) => status)} instead of ${expected}`;
    })).toEqual([]);
  });

  it('shows a signature as valid exactly when it is', () => {
    expect(all(({ payments }) => payments.some(({ shownGood, good }) => shownGood !== good) && JSON.stringify(payments))).toEqual([]);
  });

  it('calls a block valid exactly when it and all before it are sound', () => {
    expect(all(({ index, end, pill }) => (pill === 'Valid') !== (index < end) && pill)).toEqual([]);
  });

  it('names a failed check exactly when that check fails', () => {
    expect(all(({ text, check, newHashMeets }) => {
      const said = { 'Misses mining target': /Misses mining target/.test(text), 'Meets mining target': /Meets mining target/.test(text), 'link broken': /link broken/.test(text), 'link intact': /link intact/.test(text) };
      const true_ = { 'Misses mining target': !check.hashMatches && !newHashMeets, 'Meets mining target': !check.hashMatches && newHashMeets, 'link broken': !check.linkIntact, 'link intact': check.linkIntact };
      return JSON.stringify(said) !== JSON.stringify(true_) && `says ${JSON.stringify(said)} instead of ${JSON.stringify(true_)}`;
    })).toEqual([]);
  });
});

describe('a broken chain', () => {
  // The reward of block 1 is lowered and mined again, block 2 pays from it, then the edit is undone.
  const spentAfterEdit = () => {
    const chain = createBlockchain({ miningDifficulty: 1, participants: ['MinerA', 'WalletB'], miners: ['MinerA'] });
    mineNext(chain);
    chain.tamperTransaction(1, 0, 1);
    remine(chain, 1);
    chain.createTransactionAtRate('MinerA', 'WalletB', 0.5, 1);
    mineNext(chain);
    chain.undoTamper(1);
    return chain;
  };
  const broken = (index, txIndex, amount) => () => { const chain = eventfulChain(createBlockchain, { blocks: 5 }); chain.tamperTransaction(index, txIndex, amount); return chain; };
  it.each([['an edited reward', broken(3, 0, 0.5)], ['an edited payment', broken(2, 1, 0.125)], ['a reward raised in the newest block', broken(5, 0, 50)],
    ['an undone reward that was spent', spentAfterEdit]])('is valid again after the steps the repair card asks for: %s', async (_name, make) => {
    const chain = make();
    await open(chain.toSaved());
    const valid = () => Blockchain.fromSaved(storedChain()).isChainValid();
    for (let step = 0; !valid(); step++) {
      expect(step, 'steps').toBeLessThan(2 * chain.blockArray.length);
      const before = localStorage.getItem(CHAIN_KEY);
      const button = document.querySelector('.next-block-repair-row button');
      await click(button);
      await vi.waitFor(() => expect(localStorage.getItem(CHAIN_KEY) === before, `"${button.textContent}" changes nothing`).toBe(false), { timeout: 3000 });
      await settled();
    }
    expect(document.querySelector('.next-block-repair-row')).toBeNull();
  });
});

describe('the reward on the screen', () => {
  it.each([['step by step', false], ['on the panorama', true]])('is what the next block pays, also across halvings and with fees: %s', async (_name, panorama) => {
    const chain = createBlockchain({ miningDifficulty: 1, halvingEvent: 2, participants: ['MinerA', 'WalletB'], miners: ['MinerA'] });
    mineNext(chain);
    await open(chain.toSaved(), { panorama });
    const amounts = () => [...document.querySelectorAll('.mempool-card-tx.is-coinbase .mempool-card-amt')].map(element => element.textContent)
      .concat([...document.body.textContent.matchAll(/#\d+ reward incl\. fees · ([\d.]+)/g)].map(found => found[1]), [...document.body.textContent.matchAll(/ · reward ([\d.]+\d)/g)].map(found => found[1]));
    let withFees = 0;
    for (let round = 0; round < 4; round++) {
      // A payment with a fee waits for this block, sent from another page of the same visitor.
      const waiting = Blockchain.fromSaved(storedChain());
      if (round % 2) { waiting.createTransactionAtRate('MinerA', 'WalletB', 0.1, 20); await open(waiting.toSaved(), { panorama }); }
      // On the panorama Auto-mine would mine on its own after the first block.
      const auto = labelled('button', /^Auto-mine/);
      if (auto?.getAttribute('aria-pressed') === 'true') await click(auto);
      const announced = amounts().map(Number);
      const height = storedChain().blocks.length;
      await click(labelled('button', /^(Mine block|Mine next block|Mine)/));
      await vi.waitFor(() => expect(storedChain().blocks).toHaveLength(height + 1), { timeout: 20_000 });
      await settled();
      const mined = Blockchain.fromSaved(storedChain());
      const block = mined.blockArray.at(-1);
      const pays = block.transactions[0].outputs[0].value / 1e8;
      expect(announced.length).toBeGreaterThan(0);
      if (pays !== block.subsidy / 1e8) withFees++;
      // Step by step the card names the new coins alone; everywhere else fees are part of it.
      expect(announced, `block ${height + 1}`).toContain(pays);
      expect(announced.filter(amount => amount !== pays && !(!panorama && amount === block.subsidy / 1e8)), `block ${height + 1} pays ${pays}`).toEqual([]);
    }
    expect(withFees).toBe(2);
  });
});

describe('the settings', () => {
  const dialog = () => document.querySelector('dialog.settings-dialog');
  const openSettings = async () => { await click(labelled('button', /^Settings$/)); return within(dialog()); };
  const controls = () => Object.fromEntries([...dialog().querySelectorAll('input')].map(input => [input.getAttribute('aria-label') ?? input.closest('.settings-dialog-field, label').textContent.trim().slice(0, 40), input]));
  const values = () => Object.fromEntries(Object.entries(controls()).map(([name, input]) => [name, input.type === 'checkbox' ? input.checked : input.value]));
  async function changeAll() {
    for (const [name, input] of Object.entries(controls())) {
      if (input.type === 'checkbox') { await click(input); continue; }
      fireEvent.change(input, { target: { value: input.type === 'text' ? 'Testcoin' : name === 'Mining difficulty' ? '5' : '17' } });
      fireEvent.blur(input);
      await settled();
    }
  }

  it('are the same after a reload', async () => {
    await open();
    await openSettings();
    const before = values();
    await changeAll();
    const { 'Coin name': _coin, ...chosen } = values();
    expect(Object.keys(chosen).length).toBeGreaterThan(3);
    for (const [name, value] of Object.entries(chosen)) expect(value, name).not.toBe(before[name]);
    await open();
    await openSettings();
    expect(values()).toMatchObject(chosen);
  });

  it('keep the coin name after a reload', async () => {
    await open();
    await openSettings();
    fireEvent.change(controls()['Coin name'], { target: { value: 'Testcoin' } });
    await open();
    await openSettings();
    expect(values()['Coin name']).toBe('Testcoin');
  });

  // Every save of a released version, and the ends of what a save may hold (Blockchain.fromSaved).
  const own = eventfulChain(createBlockchain, { blocks: 2 }).toSaved();
  const SAVES = [...released.map(({ release, saved }) => [`release ${release}`, saved]),
    ...[2, 100, 210000].map(halvingEvent => [`halving every ${halvingEvent}`, { ...own, halvingEvent }]), ...[1, 7.5, 600].map(targetSeconds => [`${targetSeconds} s`, { ...own, targetSeconds }])];
  it.each(SAVES)('show nothing as wrong that nobody touched: %s', async (_name, saved) => {
    await open(saved);
    expect(storedChain().blocks).toHaveLength(saved.blocks.length);
    await openSettings();
    expect(Object.entries(controls()).filter(([, input]) => input.getAttribute('aria-invalid') === 'true').map(([name]) => name)).toEqual([]);
    expect(within(dialog()).queryAllByRole('alert')).toEqual([]);
    fireEvent.click(within(dialog()).getByText('Done'));
    await settled();
    expect(dialog()).toBeNull();
  });
});

describe('the tamper form', () => {
  it('changes the block and the payment it names, and nothing else', async () => {
    const chain = eventfulChain(createBlockchain, { blocks: 5 });
    for (let index = 1; index <= 5; index++) {
      await open(chain.toSaved());
      const before = JSON.parse(JSON.stringify(chain.toSaved())).blocks;
      await click(labelled('.wb-band button', new RegExp(`^Block ${index}(,|$)`)));
      await click(labelled('button', /^Tamper with this block$/));
      const form = document.querySelector('.selected-block-editor');
      expect(form.getAttribute('aria-label')).toBe(`Change a transaction amount in block ${index}`);
      const last = chain.blockArray[index].transactions.length - 1;
      fireEvent.change(form.querySelector('select'), { target: { value: String(last) } });
      fireEvent.change(form.querySelector('input'), { target: { value: '0.0625' } });
      await click(form.querySelector('[type="submit"]'));
      const after = storedChain();
      expect(after.edits.map(({ blockIndex, txIndex }) => ({ blockIndex, txIndex }))).toEqual([{ blockIndex: index, txIndex: last }]);
      expect(after.blocks.flatMap((block, i) => (JSON.stringify(block) === JSON.stringify(before[i]) ? [] : [i + 1]))).toEqual([index]);
    }
  });
});

describe('the words of a recovery phrase', () => {
  // A German page with the English word "this" in a recovery phrase looked untranslated, at random.
  it('are marked as English on a German page', async () => {
    const chain = createBlockchain({ miningDifficulty: 1, participants: ['MinerA'], miners: ['MinerA'] });
    const { blocks, participants: [participant], balances, describeTx } = createWorkbenchSession({ chain }).getSnapshot();
    try {
      await setLanguage('de', false);
      render(<ParticipantDetailsModal participant={participant} balance={balances[0]} blocks={blocks} validHeight={0} describeTx={describeTx} onClose={() => {}} />);
      const words = participant.seedPhrase.split(' ').filter(word => !/^\d+$/.test(word));
      const shown = [...document.querySelectorAll('dialog *, [role="dialog"] *')].filter(element => !element.children.length && words.includes(element.textContent));
      expect(shown.map(word => word.textContent), 'words on the page').toEqual(words);
      for (const word of shown) expect(word.closest('[lang]')?.getAttribute('lang'), word.textContent).toBe('en');
    } finally { await setLanguage('en', false); }
  });
});

describe('an amount', () => {
  it('loses nothing in its text, in every language', async () => {
    const random = seeded(5);
    const amounts = [1, 10, 312_500_000, 156_250_000, 78_125_000, 39_062_500, 2_100_000_000_000_000 / 10, ...Array.from({ length: 300 }, () => Math.floor(10 ** (random.next() * 13)))];
    try {
      for (const language of ['en', 'de']) {
        await setLanguage(language, false);
        const parse = text => Math.round(Number(language === 'de' ? text.replace(',', '.') : text) * 1e8);
        for (const amount of amounts) {
          expect(parse(formatReward(amount / 1e8)), `${language} formatReward`).toBe(amount);
          expect(parse(formatAmount(amount / 1e8)), `${language} formatAmount`).toBe(amount);
        }
      }
    } finally { await setLanguage('en', false); }
  });

  it('is shown exactly in the wallet details', () => {
    const chain = createBlockchain({ miningDifficulty: 1, halvingEvent: 2, participants: ['MinerA', 'WalletB'], miners: ['MinerA'] });
    for (let i = 0; i < 4; i++) { mineNext(chain); chain.createTransactionAtRate('MinerA', 'WalletB', 0.00001234 * (i + 1), 1); }
    const { blocks, participants, balances, describeTx } = createWorkbenchSession({ chain }).getSnapshot();
    for (const [i, participant] of participants.entries()) {
      render(<ParticipantDetailsModal participant={participant} balance={balances[i]} blocks={blocks} validHeight={blocks.length - 1} describeTx={describeTx} onClose={() => {}} />);
      const rows = [...document.querySelectorAll('.details-modal-list .details-modal-row')];
      expect(rows.length).toBeGreaterThan(1);
      const shown = rows.map(row => ({ exact: /: ([\d.e-]+)$/.exec(row.getAttribute('aria-label'))[1], text: row.querySelector('.details-modal-row-amount').textContent }));
      expect(shown.filter(({ exact, text }) => Math.abs(Number(text)) !== Number(exact))).toEqual([]);
      cleanup();
    }
  });
});

describe('the labs', () => {
  it('let the sample chain be repaired from every wrong input', async () => {
    const TEXTS = ['', ' ', '-1', '1.5', '1e3', 'abc', '0x10', '4294967296', '99999999999', 'NaN', '7'];
    const pill = () => document.querySelector('.stage-pill').textContent;
    let repaired = 0;
    for (const [i, wrong] of TEXTS.entries()) {
      const index = i % 3;
      render(<ChainLab onClose={() => {}} experiment="repair" />);
      const button = number => labelled('button', new RegExp(`^Re-mine Block ${number}$`));
      await click(labelled('button', new RegExp(`^Look inside Block ${index + 1}$`)));
      fireEvent.change(document.querySelector(`#chain-nonce-${index}`), { target: { value: wrong } });
      expect(pill(), `nonce "${wrong}"`).toBe('Chain invalid');
      for (let number = index + 1; number <= 3; number++) {
        expect(button(number).disabled, `nonce "${wrong}": Re-mine Block ${number} is switched off`).toBe(false);
        await click(button(number));
        await vi.waitFor(() => expect(labelled('button', /^Stop search$/)).toBeUndefined(), { timeout: 20_000 });
      }
      expect(pill(), `nonce "${wrong}", mined again`).toBe('Chain valid');
      repaired++;
      cleanup();
    }
    expect(repaired).toBe(TEXTS.length);
  });

  it('mark every changed hash of a proof and all that follows from it', async () => {
    render(<MerkleProof />);
    const marked = () => [...document.querySelectorAll('.merkle-tree-level')].toReversed()
      .flatMap((row, level) => [...row.querySelectorAll('.merkle-tree-node[data-broken="true"]')].map(node => `${node.dataset.role} ${level}`)).sort();
    const levels = document.querySelectorAll('.merkle-tree-level').length;
    const pathFrom = first => Array.from({ length: levels - first }, (_, i) => `path ${first + i}`);
    expect(levels).toBeGreaterThan(3);
    expect(marked()).toEqual([]);
    const fields = [...document.querySelectorAll('.merkle-proof input.merkle-proof-hash-input, .merkle-proof textarea')];
    expect(fields).toHaveLength(levels); // One sibling below each upper level, and the payment itself.
    for (const field of fields) {
      const { value, id } = field;
      const level = Number(/sibling-(\d+)$/.exec(id)?.[1] ?? -1);
      // One digit of a hash, or one character of the payment.
      fireEvent.change(field, { target: { value: (value[0] === 'a' ? 'b' : 'a') + value.slice(1) } });
      expect(marked(), id).toEqual([...(level < 0 ? [] : [`sibling ${level}`]), ...pathFrom(level + 1)].sort());
      fireEvent.change(field, { target: { value } });
      expect(marked(), id).toEqual([]);
    }
  });

  it('keeps the first proof but judges each new input by the face shown now', () => {
    const events = [];
    const { container } = render(<GuessScene head={pill => pill} onEvent={event => events.push(event)} />);
    const input = container.querySelector('input');
    const edit = value => fireEvent.change(input, { target: { value } });
    edit('Learner A');
    for (let i = 0; i < 3; i++) fireEvent.click(labelled('button', /^Roll$/));
    const first = input.value;
    const random = seeded(41);
    const cases = [first, '', ...Array.from({ length: 24 }, () => String(random.int(0, 100000))), 'Learner', first];
    const seen = new Set();
    for (const [index, value] of cases.entries()) {
      edit(value);
      const steps = cases.slice(0, index + 1).join(' → ');
      const face = container.querySelector('.basics-die text').textContent;
      const hit = face === '0';
      seen.add(!value ? 'empty' : hit ? value === first ? 'first' : 'other' : 'miss');
      expect(container.querySelector('.stage-say').classList.contains('is-positive'), steps).toBe(hit);
      expect(container.querySelector('.stage-pill')?.dataset.tone === 'ok', steps).toBe(hit);
      expect(container.querySelector('.basics-proof pre').textContent, steps).toBe(first);
      expect(events, steps).toHaveLength(1);
    }
    expect(seen).toEqual(new Set(['empty', 'first', 'other', 'miss']));
  });

  it('draw both chains of a double spend from one shared block', async () => {
    const random = seeded(3);
    render(<DoubleSpendExperiment random={random.next} />);
    const seen = new Set();
    for (let attempt = 0; attempt < 12; attempt++) {
      const picture = document.querySelector('.double-spend-tracks');
      const rows = [...picture.querySelectorAll('.double-spend-row')];
      const starts = [...picture.querySelectorAll('*')].filter(element => element.children.length === 0 && /^start$/.test(element.textContent));
      expect(rows).toHaveLength(2);
      expect(starts, `attempt ${attempt}`).toHaveLength(1);
      expect(rows.some(row => row.contains(starts[0]))).toBe(false);
      for (const row of rows) seen.add(row.querySelectorAll('.double-spend-chip').length > 0);
      await click(labelled('button', /^Run one attempt$/));
    }
    expect(seen).toEqual(new Set([false, true])); // Before the first attempt and after it.
  });
});
