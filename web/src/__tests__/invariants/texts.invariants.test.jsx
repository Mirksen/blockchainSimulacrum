// @vitest-environment jsdom
//
// What the app says must be true where it says it. What broke before: a next link promised after
// the last block, "0 hashes instead of 1 transaction", "will change" after the change, a payment
// "being mined" while an old block was mined again, a repair that re-mining cannot do, "close"
// for one zero of four, a hash with fewer zeros than its row says, notes that never went away,
// a question answered before anybody answered, an example that contradicts its lesson. Each rule
// compares the text on the screen with the state behind it, at the ends and in the middle.
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BOARD_HASHES, BOARD_ZEROS, click, closeBrowser, controls, goTo, loadParts, main, nameOf, open, openBrowser, returning, textOf, type, visible, visit, wait } from './visit';
import { PAGES, desk, lab, offered } from './learner';
import { desktop, payment, rest } from './windows';
import { NextBlockCard } from '../../components/workbench/NextBlockCard';
import { Classroom } from '../../lessons/Classroom';
import { topics } from '../../lessons/models';

beforeAll(loadParts);
beforeEach(() => openBrowser());
afterEach(closeBrowser);

const said = (root = document.body) => textOf(root).split(/\n|(?<=[.!?;])\s/).map(text => text.trim()).filter(Boolean);
const button = (name, root = document.body) => controls(root, 'button').find(control => name.test(nameOf(control)));
const steps = async (options = {}) => { await desktop({ steps: true, ...options }); };
const session = (action, ...values) => act(async () => { visit.session.actions[action](...values); });

describe('the example of the hash lab', () => {
  it('takes more attempts for each zero more', async () => {
    returning();
    await open('#/hash-lab');
    await click(button(/^Block header$/));
    const attempts = [];
    const goals = () => controls(lab(), 'fieldset button[aria-pressed]').filter(control => /^0+ /.test(nameOf(control)));
    for (let at = 0; at < goals().length; at++) {
      await click(button(/^Reset/, lab()));
      await click(goals()[at]);
      await click(button(/^Find a nonce$/));
      for (let i = 0; i < 100 && button(/^Stop search$/); i++) await wait(200);
      attempts.push(Number(said(lab()).join(' ').match(/([\d,]+) attempts?/)?.[1].replaceAll(',', '')));
    }
    expect(attempts.length, 'goals').toBeGreaterThanOrEqual(3);
    for (let at = 1; at < attempts.length; at++) expect(attempts[at], `attempts for each goal: ${attempts.join(', ')}`).toBeGreaterThan(attempts[at - 1]);
  });
});

describe('the block on the workbench', () => {
  const shown = () => controls(main(), '[class*="tile-face"]').map(tile => tile.getAttribute('aria-label')).filter(label => /\bselected\b/.test(label)).join();
  const last = () => visit.session.getSnapshot().blocks.length - 1; // Its reward is not spent yet.
  // Whatever happens without a press on a block.
  const HAPPENS = {
    'a block': async () => {},
    'an edit and its undo': async () => { await session('tamper', 1, 0, 1); await session('undo', 1); },
    'an edit that was mined again': async () => { await session('tamper', last(), 0, 1); await desk('remine', last()); },
    'an edit, a stopped search and its undo': async () => {
      await session('tamper', 1, 0, 1);
      visit.racing = () => false;
      await session('remine', 1);
      await wait(200);
      await session('pause');
      visit.racing = null;
      await session('undo', 1);
    },
    'a payment': async () => { await payment(); },
    'another difficulty': async () => { await session('setDifficulty', 2); }
  };
  it.each(Object.keys(HAPPENS))('is the newest one after %s, while nobody chose another', async name => {
    await steps();
    await HAPPENS[name]();
    await desk('mine');
    await wait(3000);
    expect(shown(), `the shown block after ${name} and a new block`).toMatch(new RegExp(`^Block ${last()}, .*newest`));
  });
});

describe('a note about a change', () => {
  const notes = () => [...document.querySelectorAll('main .wb-notes [role="status"]')];
  const change = async kind => {
    if (kind === 'halving') await session('setHalvingInterval', 2);
    else await session('setTargetBlockTime', 600);
    for (let blocks = 0; blocks < 25 && !notes().length; blocks++) { await desk('mine'); await wait(100); }
    return notes();
  };
  it.each(['halving', 'difficulty'])('of the %s ends by itself and can be closed', async kind => {
    await steps();
    expect((await change(kind)).length, `a note about the ${kind}`).toBeGreaterThan(0);
    const text = textOf(notes()[0]);
    await wait(120_000);
    expect(notes().map(note => textOf(note)), 'notes after two minutes without a block').toEqual([]);
    for (let blocks = 0; blocks < 25 && !notes().length; blocks++) { await desk('mine'); await wait(100); }
    expect(notes().length, `another note like "${text}"`).toBeGreaterThan(0);
    for (let i = 0; i < 5 && notes().length; i++) await click(controls(notes()[0], 'button')[0]);
    expect(notes(), 'notes after closing them').toEqual([]);
    // Closed is closed: another page in between brings nothing back.
    await goTo('#/hash-lab');
    await goTo('#/');
    expect(controls(main(), '[class*="tile-face"]').length, 'blocks on the workbench').toBeGreaterThan(0);
    expect(notes().map(note => textOf(note)), 'notes after a visit to another page').toEqual([]);
  });
});

describe('a text about mining', () => {
  it.each(['a new block', 'an old block'])('names the block that is mined: %s', async kind => {
    for (const options of [{ steps: true }, {}]) {
      closeBrowser();
      openBrowser();
      await desktop(options);
      const state = () => visit.session.getSnapshot();
      let index = state().blocks.length;
      if (kind === 'an old block') {
        // An edit that leaves the waiting payment possible, so it could be mistaken for one that is mined.
        for (index = 1; index < state().blocks.length; index++) {
          await session('tamper', index, 0, 1);
          if (state().blockTemplate.included.length) break;
          await session('undo', index);
        }
      }
      expect(state().blockTemplate.included.length, 'payments that fit into the next block').toBeGreaterThan(0);
      visit.racing = () => false;
      await act(async () => { void (kind === 'an old block' ? visit.session.actions.remine(index) : visit.session.actions.mine()); });
      await wait(300);
      // Every element with words of its own, and every label.
      const running = [...document.body.querySelectorAll('*')].filter(visible)
        .flatMap(element => [[...element.childNodes].some(node => node.nodeType === 3 && node.data.trim()) && textOf(element), element.getAttribute('aria-label')]).filter(Boolean)
        .filter(text => /\b(being|now) mined\b|\bmining (block )?#/i.test(text));
      expect(running.length, 'texts about what is mined').toBeGreaterThan(0);
      const numbers = text => [...text.replace(/block (\d+)/gi, 'block #$1').matchAll(/#(\d+)/g)].map(([, number]) => Number(number));
      const wrong = running.filter(text => numbers(text).length && !numbers(text).includes(index));
      expect(wrong, `while block #${index} is mined`).toEqual([]);
    }
  });
});

describe('a question', () => {
  // Choices that set up an experiment have a value from the start; every other one asks the visitor.
  const SETS_UP = ['Guessing', 'Competition', 'Work per', 'Attacker hash share', 'The merchant waits', 'Transactions in the block', 'Check with the public key of', 'Signer',
    'The hash must start with'];
  const OPTIONS = 'input[type="radio"], input[type="checkbox"], button[aria-pressed]';
  const groups = () => [...document.querySelectorAll('fieldset')].filter(group => visible(group) && group.querySelector(OPTIONS));
  const legendOf = group => textOf(group.querySelector('legend') ?? group).replace(/\s+/g, ' ') || nameOf(group.querySelector(OPTIONS));
  const chosen = group => [...group.querySelectorAll(OPTIONS)].filter(option => option.checked || option.getAttribute('aria-pressed') === 'true');

  it('is open until the visitor answers it', async () => {
    const asked = new Set();
    let locked = 0;
    for (const page of [...PAGES, '#/hash-lab?']) {
      closeBrowser();
      openBrowser();
      returning();
      await open(page.replace('?', ''));
      if (page.endsWith('?')) await click(button(/^Block header$/));
      for (let at = 0; at < groups().length; at++) {
        const legend = legendOf(groups()[at]);
        if (SETS_UP.some(name => legend.startsWith(name))) continue;
        const where = `"${legend}" on ${page}; if this sets up an experiment, add it to the list of this test`;
        asked.add(legend);
        expect(chosen(groups()[at]).map(nameOf), `answers of ${where}`).toEqual([]);
        const closed = () => [...lab().querySelectorAll('.btn-emphasized')].filter(element => visible(element) && element.disabled);
        const waiting = closed();
        await click(groups()[at].querySelector(OPTIONS));
        expect(chosen(groups()[at]).length, `answers after a press in ${where}`).toBe(1);
        if (!waiting.length) continue;
        locked++;
        expect(waiting.filter(element => element.disabled).map(nameOf), `still locked after an answer to ${where}`).toEqual([]);
      }
    }
    expect(asked.size, `questions: ${[...asked].join('; ')}`).toBeGreaterThanOrEqual(3);
    expect(locked, 'questions that unlock a step').toBeGreaterThanOrEqual(2);
  });
});

describe('an announcement', () => {
  const announced = () => said(lab()).filter(text => /\bwill\b/.test(text) && !text.endsWith('?'));

  it('is gone when what it announces has happened', async () => {
    const late = [];
    let seen = 0;
    for (const page of PAGES.filter(address => !/^#\/($|pool|start)/.test(address))) {
      closeBrowser();
      openBrowser();
      returning();
      await open(page);
      seen += announced().length;
      // Every question answered, then every step the page offers as its main one.
      for (const group of lab().querySelectorAll('fieldset')) if (!group.querySelector(':checked, [aria-pressed="true"]')) await click(group.querySelector('input, button'));
      for (let step = 0; step < 12; step++) {
        const next = offered().find(control => control.matches('.btn-emphasized'));
        if (!next) break;
        await click(next);
        await wait(4000);
      }
      late.push(...announced().map(text => `${page}: ${text}`));
    }
    expect(late, 'announcements after the last step').toEqual([]);
    expect(seen, 'announcements before the first step').toBeGreaterThanOrEqual(1);
  });
});

describe('the lane of a miner', () => {
  const race = (difficulty, zeros, iterations = 1, winner = null) => <NextBlockCard mode="mining" index={2} difficulty={difficulty} miners={[{ name: 'Alice', hashpower: 1 }]}
    race={{ perMiner: { Alice: { nonce: 5, hash: `${'0'.repeat(zeros)}${'e1'.repeat(32)}`.slice(0, 64), zeros, iterations } }, attempts: iterations, elapsedMs: 0, winner }} />;
  const lane = () => document.querySelector('[data-miner="Alice"]');
  const GOALS = [1, 2, 3, 4, 6, 10];

  it('does not praise a hash that misses the target by more than one zero', () => {
    for (const difficulty of GOALS) {
      const words = new Map();
      for (let zeros = 0; zeros <= difficulty; zeros++) {
        cleanup();
        render(race(difficulty, zeros));
        words.set(zeros, textOf(lane().querySelector('.next-block-lane-end')).replace(/\d+/g, 'n'));
      }
      for (let zeros = 1; zeros < difficulty - 1; zeros++) expect(words.get(zeros), `${zeros} of ${difficulty} zeros`).toBe(words.get(0));
    }
  });
  it('shows one count in its text and in its bar', async () => {
    const counts = () => [textOf(lane()), ...[...lane().querySelectorAll('[aria-label]')].map(element => element.getAttribute('aria-label'))]
      .flatMap(text => [...text.matchAll(/(\d+)(?:\/| of )\d+/g)].map(([, count]) => Number(count)));
    let compared = 0;
    for (const difficulty of GOALS) {
      const { rerender, unmount } = render(race(difficulty, 0, 0));
      for (const [at, zeros] of [difficulty - 1, 0, 1, 0, difficulty].entries()) {
        rerender(race(difficulty, Math.min(zeros, difficulty), at + 1, zeros === difficulty ? 'Alice' : null));
        const all = counts();
        expect(new Set(all).size, `counts at difficulty ${difficulty} after ${at + 1} hashes, the last with ${zeros} zeros: ${all.join(', ')}`).toBe(1);
        compared += all.length;
        await wait(300);
      }
      unmount();
    }
    expect(compared, 'counts').toBeGreaterThanOrEqual(GOALS.length * 5 * 2);
  });
});

describe('a promise to repair', () => {
  // An edit of each kind of payment in the newest block: its reward, and a transfer with a signature.
  it.each([['the reward', 0], ['a transfer', 1]])('is true for an edit of %s', async (kind, transaction) => {
    await steps();
    const at = visit.session.getSnapshot().blocks.length - 1;
    await session('tamper', at, transaction, 0.5);
    const hints = [...document.querySelectorAll('[data-hint]')].map(element => element.getAttribute('data-hint'));
    const promises = [...new Set([...said(), ...hints.flatMap(text => text.split(/(?<=[.!?])\s/))])].filter(text => /re-min/i.test(text) && /\bfix/i.test(text));
    await desk('remine', at);
    const repaired = visit.session.getSnapshot().chainValid;
    expect(repaired, `the chain after mining ${kind} again`).toBe(transaction === 0);
    expect(promises.length, 'sentences about what re-mining fixes').toBeGreaterThan(0);
    // To fix the hash alone is no more than what it says; "it" or "the block" is a promise.
    if (!repaired) expect(promises.filter(text => !/\b(not|cannot)\b|\bfix (its|the) hash\b/.test(text)), `said about an edit of ${kind}`).toEqual([]);
  });
});

describe('the next link', () => {
  const NEXT = /next (link|block)/i;
  const verdict = () => said(lab().querySelector('.stage-say')).join(' ');
  const repair = async (edited, order) => {
    returning();
    await open('#/chain-lab/repair');
    const blocks = lab().querySelectorAll('textarea').length;
    expect(blocks, 'blocks').toBeGreaterThanOrEqual(3);
    await type(lab().querySelectorAll('textarea')[edited - 1], 'Synthetic data');
    for (const block of order(blocks)) {
      await click(button(new RegExp(`^Re-mine Block ${block}$`)));
      for (let i = 0; i < 100 && button(/^Stop search$/); i++) await wait(200);
      expect(verdict(), `Block ${block} was mined again`).toContain(`Block ${block} re-mined`);
      if (block === blocks) expect(verdict(), `said after Block ${block}, the last one`).not.toMatch(NEXT);
    }
    return blocks;
  };
  it('is not promised after the last block, mined again in order', async () => {
    await repair(1, blocks => Array.from({ length: blocks }, (_, at) => at + 1));
  });
  it('is not promised after the last block, mined again before the others', async () => {
    await repair(1, blocks => [blocks]);
  });
});

describe('a short hash', () => {
  it('of a row of the leaderboard shows every zero the row counts', async () => {
    const seen = new Set();
    const wrong = [];
    returning();
    await open('#/');
    rest();
    for (const page of ['#/', '#/pool', '#/pool/Miner-H']) {
      await goTo(page);
      const all = controls(main(), 'button').find(control => /^Show all/.test(nameOf(control)));
      if (all) await click(all);
      for (const element of document.body.querySelectorAll('*')) {
        const [, head, tail] = element.textContent.trim().match(/^([0-9a-f]+)…([0-9a-f]+)$/) ?? [];
        const hash = head && BOARD_HASHES.find(full => full.startsWith(head) && full.endsWith(tail));
        if (!hash) continue;
        const zeros = hash.match(/^0*/)[0].length;
        seen.add(`${page} ${zeros}`);
        if (head.match(/^0*/)[0].length !== zeros) wrong.push(`${page}: ${element.textContent} of a hash with ${zeros} zeros`);
      }
    }
    expect(wrong, wrong.join('\n')).toEqual([]);
    expect(seen.size, [...seen].join()).toBeGreaterThanOrEqual(2 * BOARD_ZEROS.length);
  });
});

describe('a count', () => {
  // "1 blocks", "0 hashes instead": a count that needs words of its own.
  const ODD = /(?:^|[^\d.,#/–-])1 (?:[a-z]+ )?(?:zeros|blocks|hashes|transactions|coins|attempts|tries|miners|wallets|pages|confirmations|proofs|rounds|seconds)\b/;
  it('of one is not told in the plural', async () => {
    const odd = [];
    await desktop();
    for (const page of PAGES) {
      await goTo(page);
      odd.push(...said(main()).filter(text => ODD.test(text)).map(text => `${page}: ${text}`));
    }
    expect(odd).toEqual([]);
  });
  it('of one is not told in the plural, in the ticker', async () => {
    await desktop();
    const rows = [...document.querySelectorAll('.leaderboard-ticker-points')].map(element => textOf(element));
    expect(rows.length, 'rows').toBeGreaterThanOrEqual(BOARD_ZEROS.length);
    expect(rows.filter(text => ODD.test(text))).toEqual([]);
  });

  // The proof of the only, the first of two and one of many transactions of a mined block.
  const proof = async transactions => {
    await desktop({ steps: true });
    if (transactions === 2) { await desk('mine'); await payment(); await desk('mine'); }
    const { blocks } = visit.session.getSnapshot();
    const at = blocks.findIndex((block, index) => index > 0 && (transactions === 3 ? block.transactions.length > 2 : block.transactions.length === transactions));
    expect(at, `a block with ${transactions} transactions`).toBeGreaterThan(0);
    await click(controls(main(), '[class*="tile-face"]').find(tile => new RegExp(`^Block ${at}\\b`).test(tile.getAttribute('aria-label'))));
    await click(controls(main(), '.block-tx-row')[0]);
    await click(button(/^Prove inclusion/));
    await wait(100);
    return said(lab()).filter(text => /\d/.test(text) && /\b(hash|transaction)/.test(text));
  };
  it.each([1, 2, 3])('is told for a block of %i transactions, in the introduction of its proof', async transactions => {
    const [, ...texts] = await proof(transactions);
    const introduction = texts.concat(said(lab().querySelector('.stage-head'))).filter(text => /instead of|only/i.test(text));
    expect(introduction.length, 'introductions').toBeGreaterThan(0);
    expect(introduction.filter(text => /\b0 [a-z]+/.test(text) || ODD.test(text)), 'the introduction').toEqual([]);
  });
  it.each([1, 2, 3])('is told for a block of %i transactions, in the verdict of its proof', async transactions => {
    await proof(transactions);
    const verdict = said(lab().querySelector('.stage-say'));
    expect(verdict.join(' '), 'the verdict').toMatch(/Merkle root/);
    expect(verdict.filter(text => /\b0 [a-z]+/.test(text) || ODD.test(text)), 'the verdict').toEqual([]);
  });
});

describe('an empty mempool', () => {
  it.each([[true], [false]])('offers a payment when a wallet can pay (step by step: %s)', async inSteps => {
    returning({ steps: inSteps });
    await open('#/');
    const check = where => {
      const { memPool, balances } = visit.session.getSnapshot();
      expect(memPool.length, where).toBe(0);
      const empty = textOf(main().querySelector('.mempool-card-empty'));
      const rich = balances.some(({ balance }) => balance > 0);
      expect(/add one|\+ transaction/i.test(empty), `${where}, ${rich ? 'with' : 'without'} coins: "${empty}"`).toBe(rich);
    };
    rest();
    check('before the first block');
    await desk('mine');
    rest();
    await wait(3000);
    check('after the first block');
    await session('reset');
    await wait();
    check('after a restart');
  });
});

describe('a code read aloud', () => {
  it.each(['en', 'de'])('is understood with any spaces and letters (%s)', async lang => {
    const codes = Array.from({ length: 2 ** topics.length }, (_, code) => [...code.toString(2).padStart(topics.length, '0')].map(bit => 'AB'[bit]).join(''));
    const WAYS = [code => code, code => code.toLowerCase(), code => [...code].join(' '), code => ` ${[...code.toLowerCase()].join('  ')} `, code => `${code.slice(0, 2)}\u00a0${code.slice(2)}`, code => [...code].join('\t')];
    render(<Classroom lang={lang} />);
    const field = () => document.querySelector('form input');
    for (const code of codes) for (const way of WAYS) {
      await type(field(), way(code));
      expect(field().form.querySelector('button').disabled, `"${way(code)}" is refused`).toBe(false);
      expect(field().value).toBe(code);
    }
    expect(codes.length).toBeGreaterThanOrEqual(16);
  });
});
