import { ChainEventNotes } from '../components/workbench/ChangeNotes';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChainBand } from '../components/workbench/ChainBand';
import { buildBlockViews } from '../components/workbench/blockView';
import { setLanguage } from '../i18n.js';

// Synthetic chain: Genesis + mined blocks, two miners, deterministic timestamps.
const T0 = Date.parse('2026-01-02T12:00:00Z') / 1000;
const people = [{ name: 'Lars', scriptPubKey: 'pk-lars' }, { name: 'Minas', scriptPubKey: 'pk-minas' }];
const hashOf = i => (i === 0 ? 'a1'.padEnd(64, 'f') : `00${String(i).padStart(2, '0')}`.padEnd(62, 'c') + String(i).padStart(2, '0'));
const NOW2 = '7c41e235e2f72f5e4541c5f66eec0ce5e06e28d53ef19595758471564a74a5b0';

function makeViews(count = 5, statuses = {}) {
  const blocks = Array.from({ length: count }, (_, i) => ({
    hash: hashOf(i), previousHash: i ? hashOf(i - 1) : '0', difficulty: i ? 2 : 0, time: T0 + i * 2,
    nonce: i, transactions: i ? [{ isCoinbase: true, outputs: [{ value: 312500000, scriptPubKey: i % 2 ? 'pk-minas' : 'pk-lars' }] }] : []
  }));
  const blockStatus = blocks.map((b, i) => {
    const base = { index: i, fees: 0, storedHash: b.hash, computedHash: b.hash, hashMatches: true, meetsTarget: true, linkIntact: true, signaturesValid: true, status: 'valid' };
    const status = statuses[i];
    if (status === 'hash-mismatch') return { ...base, computedHash: NOW2, hashMatches: false, status };
    if (status === 'link-broken') return { ...base, linkIntact: false, status };
    if (status) return { ...base, status };
    return base;
  });
  const tamperedEdits = Object.entries(statuses).filter(([, s]) => s === 'hash-mismatch').map(([i]) => ({ blockIndex: Number(i), txIndex: 0, from: 1.5, to: 2 }));
  return buildBlockViews({ blocks, blockStatus, participants: people, tamperedEdits });
}
const keyFigures = { targetSeconds: 10, difficulty: 2, reward: 1.5625, nextHalving: 8, halvingInterval: 4,
  pace: { seconds: 3.875, blocks: 3, from: 1, low: 7, high: 15 }, check: { at: 10, in: 6, next: 3 }, halving: { at: 8, in: 4, reward: 0.78125 } };
const TAMPERED = { 2: 'hash-mismatch', 3: 'built-on-broken', 4: 'built-on-broken' };

function renderBand(props = {}) {
  const views = props.views ?? makeViews();
  const handlers = { onSelect: vi.fn(), onToggleHealth: vi.fn() };
  const utils = render(
    <ChainBand views={views} candidate={{ index: views.length, txCount: 2, state: 'idle' }} selectedIndex={views.length - 1}
      keyFigures={keyFigures} healthOpen={false} coach={null} repairOrder={[]} {...handlers} {...props} />
  );
  return { ...utils, ...handlers, views };
}
// The checks load on demand: let them arrive before looking.
const loadChecks = () => act(async () => { await import('../components/workbench/ChainChecks'); });
const tile = index => screen.getByRole('button', { name: new RegExp(`^(Genesis block|Block) ${index}\\b`) });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ChainBand tiles and selection', () => {
  it.each([true, false])('uses the mined target and halving flag even without details, compact=%s', async compact => {
    // hashOf(2) starts with three zeros; the stored target is two.
    const views = makeViews(3);
    const { container } = renderBand({ views, compact, foundHash: hashOf(2), details: { open: false, panel: null },
      events: { 2: [{ index: 2, kind: 'halving', from: 3.125, to: 1.5625 }] } });
    await within(tile(2)).findByText('Found!');
    expect(container.querySelectorAll('[data-gesture]')).toHaveLength(1);
    expect(tile(2).querySelector('[data-gesture]').dataset.gesture).toBe('halving-surprise');
  });

  it.each([true, false])('draws the stored seal even on a changed block and leaves the candidate open, compact=%s', async compact => {
    const { container } = renderBand({ views: makeViews(5, TAMPERED), compact });
    const stamp = await within(tile(2)).findByLabelText('Drawn fingerprint of the hash starting ' + hashOf(2).slice(0, 8));
    expect(stamp.closest('.block-stamp')).toBeTruthy();
    expect(container.querySelectorAll('.chain-band-tile .block-stamp')).toHaveLength(5);
    expect(container.querySelector('.chain-band-cand .block-lid')).toBeTruthy();
    expect(container.querySelector('.chain-band-cand .block-stamp')).toBeNull();
  });

  it('reads left to right from Genesis to the newest block, then the candidate', () => {
    const { container } = renderBand();
    // The block number sits above each tile, outside its button.
    const numbers = [...container.querySelectorAll('.chain-band-tile > .chain-band-num')].map(num => num.textContent);
    expect(numbers).toEqual(['#0', '#1', '#2', '#3', '#4']);
    expect([...container.querySelectorAll('.chain-band-tile-face .chain-band-num')]).toHaveLength(0);
    const candidate = screen.getByRole('group', { name: 'Candidate block 5, not mined yet, 2 transactions waiting; '
      + 'Difficulty check after #10: at 3.9\u00a0s per block the difficulty rises to 3; Halving at #8: the reward drops to 0.78125' });
    expect(candidate.querySelector('.chain-band-num').textContent).toBe('#5');
    expect(within(candidate).queryByText('next')).toBeNull();
    expect(within(tile(4)).queryByText('newest')).toBeNull();
    expect(tile(4).getAttribute('aria-label')).toContain('newest');
    expect(within(candidate).getByText('Mine it below')).toBeTruthy();
    expect(container.querySelector('.chain-band-tile.is-newest > .chain-band-num').textContent).toBe('#4');
    expect(tile(4).getAttribute('aria-pressed')).toBe('true');
    expect(tile(2).getAttribute('aria-pressed')).toBe('false');
    expect(tile(2).querySelector('.chain-band-tile-hash').textContent).toBe(hashOf(2).slice(0, 18) + '…' + hashOf(2).slice(-19));
  });

  it.each([true, false])('hides optional detail but not a broken block or paused state, compact=%s', compact => {
    const { container } = renderBand({ compact, details: { open: false, panel: <div hidden /> }, views: makeViews(5, TAMPERED),
      candidate: { index: 5, state: 'paused' } });
    expect(container.querySelector('.chain-band-tile-prev, .chain-band-pace, .kf')).toBeNull();
    expect(tile(1).querySelector('.chain-band-tile-hash').textContent).toBe('0001cccccc…cc01');
    expect(tile(1).querySelector('.chain-band-age')).toBeTruthy();
    expect(within(tile(2)).getByText('Hash mismatch')).toBeTruthy();
    expect(screen.getByText('paused')).toBeTruthy();
  });

  it('shows seconds in the bottom line, then whole minutes on a shared clock', () => {
    vi.useFakeTimers();
    try {
      // Blocks were mined at T0, T0 + 2 s, …, T0 + 8 s.
      vi.setSystemTime((T0 + 10) * 1000);
      const { container } = renderBand();
      act(() => { vi.advanceTimersByTime(5000); });
      const ages = () => [...container.querySelectorAll('.chain-band-tile-face .chain-band-age')].map(age => age.textContent);
      expect(ages()).toEqual(['15\u00a0s ago', '13\u00a0s ago', '11\u00a0s ago', '9\u00a0s ago', '7\u00a0s ago']);
      // The age sits in the bottom line beside the hash, never in the top row.
      expect(container.querySelectorAll('.chain-band-tile-foot .chain-band-age')).toHaveLength(5);
      expect(container.querySelectorAll('.chain-band-tile-top .chain-band-age')).toHaveLength(0);
      // T0 + 65 s: blocks #0 to #2 are a minute old, #3 (59 s) and #4 (57 s) are not.
      act(() => { vi.advanceTimersByTime(50000); });
      expect(ages()).toEqual(['1\u00a0min ago', '1\u00a0min ago', '1\u00a0min ago', '59\u00a0s ago', '57\u00a0s ago']);
      act(() => { vi.advanceTimersByTime(1000); });
      expect(ages()).toEqual(['1\u00a0min ago', '1\u00a0min ago', '1\u00a0min ago', '1\u00a0min ago', '58\u00a0s ago']);
      act(() => { vi.advanceTimersByTime(4000); });
      expect(ages()).toEqual(Array(5).fill('1\u00a0min ago'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the age instead of "meets" on a valid tile, and the zeros on a hash mismatch', () => {
    const { container } = renderBand({ views: makeViews(5, TAMPERED) });
    container.querySelectorAll('.chain-band-tile-face').forEach(face => expect(face.textContent).not.toMatch(/meets/));
    const foot = index => tile(index).querySelector('.chain-band-tile-foot');
    expect(foot(1).querySelector('.chain-band-age')).toBeTruthy();
    expect(foot(1).querySelector('.chain-band-meets')).toBeNull();
    expect(foot(2).querySelector('.chain-band-age')).toBeNull();
    expect(foot(2).querySelector('.chain-band-meets.is-bad').textContent).toBe('0/2 zeros');
  });

  it('has no hint text in the header', () => {
    const { container } = renderBand();
    const header = container.querySelector('.chain-band-header');
    expect(header.querySelector('h2').textContent).toBe('Chain');
    expect(header.querySelector('.chain-band-hint')).toBeNull();
    expect(header.textContent).not.toMatch(/click a block|hover for the full hash/);
  });

  it('selects a block on click', () => {
    const { onSelect } = renderBand();
    fireEvent.click(tile(2));
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('shows the key figures in the header: the pace of the check window, its forecast and the next halving', () => {
    const { container } = renderBand();
    const figures = screen.getByLabelText('Key figures');
    expect(figures.textContent.replace(/\s+/g, ' ')).toBe('last 3 avg 3.9 s / target 10 s·difficulty 2 → 3 after #10·reward 1.5625 → 0.78125 in 4 blocks');
    // The meter: band 7–15 s on a 0–20 s track, tick at the target, the average outside the band in amber.
    expect(container.querySelector('.kf-meter-band').style.left).toBe('35%');
    expect(container.querySelector('.kf-meter-tick').style.left).toBe('50%');
    expect(container.querySelector('.kf-meter-mark').className).toContain('is-out');
    const [pace, check, reward] = [...figures.querySelectorAll('[data-hint-term]')].map(part => part.getAttribute('data-hint'));
    expect(pace).toMatch(/^The average time between blocks this chain aims for/);
    expect(check).toMatch(/^After this block the target changes .* at most 16 times\. Bitcoin does this every 2,016 blocks, by at most 4 times\./);
    expect(reward).toMatch(/It halves every 4 blocks: #8 pays 0.78125/);
  });

  it('marks rule changes beside the block number and times each block against the target', () => {
    const events = {
      2: [{ index: 2, kind: 'difficulty', from: 1, to: 2, source: 'check', checked: 1, window: { first: 1, last: 1, seconds: 4.2 } }],
      4: [{ index: 4, kind: 'halving', from: 3.125, to: 1.5625 }]
    };
    const { container } = renderBand({ events });
    const numbers = [...container.querySelectorAll('.chain-band-tile > .chain-band-num')].map(num => num.textContent);
    expect(numbers).toEqual(['#0', '#1', '#2↑ difficulty 2', '#3', '#4½ reward 1.5625']);
    expect(tile(4).getAttribute('aria-label')).toContain('Halving: from #4 a block pays 1.5625 instead of 3.125');
    expect(container.querySelectorAll('.chain-band-link.is-epoch')).toHaveLength(2);
    // Blocks #2–#4 took 2 s each: a fifth of the 0–20 s track, below the 7 s band.
    const bars = [...container.querySelectorAll('.chain-band-pace')];
    expect(bars).toHaveLength(3);
    expect(bars.every(bar => bar.className.includes('is-out'))).toBe(true);
    expect(bars[0].querySelector('i').style.width).toBe('10%');
  });

  it('explains a rule change in a note until it is dismissed', () => {
    const onDismissNote = vi.fn();
    const { container } = render(<ChainEventNotes notes={[{ key: 'halving-4', kind: 'halving', icon: '½', title: 'The reward halved at block #4.', text: 'A block still needs the same work.' }]} onDismiss={onDismissNote} />);
    const note = container.querySelector('.kf-note');
    expect(note.getAttribute('role')).toBe('status');
    expect(note.querySelector('.kf-note-body').textContent).toBe('The reward halved at block #4. A block still needs the same work.');
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onDismissNote).toHaveBeenCalledWith('halving-4');
  });

  it('keeps only the short key figures in the compact band', () => {
    const { container } = renderBand({ compact: true });
    expect(container.querySelector('.kf-note')).toBeNull();
    // The short key figures fit one line: pace, forecast and the halving countdown.
    expect(screen.getByLabelText('Key figures').textContent.replace(/\s+/g, ' ')).toBe('3.9 s / 10 s·diff 2 → 3 at #10·½ in 4');
  });

  it('marks the candidate while mining and while paused', () => {
    const views = makeViews();
    const { rerender } = renderBand({ views, candidate: { index: 5, txCount: 2, state: 'mining', elapsedMs: 3400, attempts: 148 } });
    const mining = screen.getByRole('group', { name: /being mined for 3.4 seconds, 2 transactions, 148 tries/ });
    expect(mining.className).toContain('is-mining');
    expect(within(mining).getByText('148', { selector: '.chain-band-tile-by b' })).toBeTruthy();
    rerender(<ChainBand views={views} candidate={{ index: 5, txCount: 2, state: 'paused' }} keyFigures={keyFigures} />);
    expect(screen.getByRole('group', { name: /paused while the chain is invalid/ }).textContent).toContain('Continue below');
  });
});

describe('ChainBand statuses and links', () => {
  it('shows the broken block with its new hash and the struck stored hash, descendants amber, re-mine order', () => {
    const { container } = renderBand({ views: makeViews(5, TAMPERED), selectedIndex: 2, repairOrder: [2, 3, 4] });
    const broken = container.querySelector('.chain-band-tile.is-broken');
    expect(broken.textContent).toContain('Hash mismatch');
    expect(broken.querySelector('.chain-band-tile-hash').textContent).toBe(NOW2.slice(0, 18) + '…' + NOW2.slice(-19));
    expect(broken.textContent).toContain('0/2 zeros');
    expect(broken.querySelector('s').textContent).toBe('0002cc…cc02');
    expect(broken.querySelector('.chain-band-order.is-next').textContent).toBe('1');
    const dependents = container.querySelectorAll('.chain-band-tile.is-dependent');
    expect(dependents).toHaveLength(2);
    dependents.forEach(element => expect(element.textContent).toContain('Built on a broken block'));
    expect(tile(3).getAttribute('aria-label')).toBe('Block 3, built on a broken block, re-mine second, hash 0003cc…cc03');
    expect(screen.getByLabelText(/^Link unchanged: block 3 still stores 0002cc…cc02/)).toBeTruthy();
    expect(screen.getByLabelText('Link intact: block 4 stores the hash of block 3')).toBeTruthy();
  });

  it('shows signature-invalid and link-broken blocks in red with their words', () => {
    const { container } = renderBand({ views: makeViews(5, { 2: 'signature-invalid', 3: 'built-on-broken', 4: 'link-broken' }) });
    const broken = container.querySelectorAll('.chain-band-tile.is-broken');
    expect([...broken].map(element => element.dataset.status)).toEqual(['signature-invalid', 'link-broken']);
    expect(broken[0].textContent).toContain('Signature invalid');
    expect(broken[1].textContent).toContain('Link broken');
    expect(container.querySelector('.chain-band-link.is-broken').getAttribute('aria-label')).toBe('Link broken: block 4 does not store the hash of block 3');
  });

  it('explains every intact link with a tooltip', () => {
    const { container } = renderBand();
    const links = [...container.querySelectorAll('.chain-band-link')];
    expect(links).toHaveLength(5);
    expect(links.every(link => link.tabIndex === 0)).toBe(true);
    expect(links[2].querySelector('[role="tooltip"]').textContent).toBe('Link intact · #3 stores the hash of #2');
    expect(links[4].className).toContain('is-pending');
    expect(links[4].textContent).toBe('Not mined yet · #5 will store the hash of #4');
  });
});

describe('ChainBand health line', () => {
  it('summarises a valid chain in a pill that opens the checks', async () => {
    const { container, onToggleHealth, rerender, views } = renderBand();
    expect(screen.getByRole('status').textContent).toBe('Chain valid');
    const pill = within(screen.getByRole('status')).getByRole('button', { name: 'Chain valid' });
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    expect(pill.hasAttribute('aria-controls')).toBe(false);
    // Closed: no check line, no strip, and no separate show/hide control.
    expect(container.querySelector('.chain-band-health-text')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Checks per block' })).toBeNull();
    expect(screen.queryByRole('button', { name: /checks/i })).toBeNull();
    fireEvent.click(pill);
    expect(onToggleHealth).toHaveBeenCalledTimes(1);
    rerender(<ChainBand views={views} candidate={{ index: 5, txCount: 2, state: 'idle' }} keyFigures={keyFigures} healthOpen onToggleHealth={onToggleHealth} />);
    const open = screen.getByRole('button', { name: 'Chain valid' });
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.chain-band-health-text').textContent.trim()).toBe('4/4 Hashes match 4/4 Targets met 4/4 Links intact 4/4 Transactions valid');
    await loadChecks();
    const strip = screen.getByRole('list', { name: 'Checks per block' });
    expect(open.getAttribute('aria-controls')).toBe(strip.id);
    const cells = within(strip).getAllByRole('listitem');
    expect(cells.map(cell => cell.getAttribute('aria-label'))).toContain('Block 2: Linked to #1');
    expect(cells.at(-1).getAttribute('aria-label')).toBe('Block 5: not mined yet');
    expect(screen.queryByRole('button', { name: /checks/i })).toBeNull();
  });

  it('names the cause when the chain is invalid', async () => {
    const { container } = renderBand({ views: makeViews(5, TAMPERED), healthOpen: true });
    expect(screen.getByRole('status').textContent).toBe('Chain invalid');
    expect(screen.getByRole('button', { name: 'Chain invalid' }).getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.chain-band-health-text').textContent.replace(/\s+/g, ' '))
      .toBe('First error: #2× 3/4 Hashes match 4/4 Targets met 4/4 Links intact 4/4 Transactions valid');
    await loadChecks();
    const cells = within(screen.getByRole('list', { name: 'Checks per block' })).getAllByRole('listitem');
    const byLabel = label => cells.find(cell => cell.getAttribute('aria-label').startsWith(label));
    expect(byLabel('Block 2:').textContent).toContain('Hash mismatch');
    expect(byLabel('Block 3:').textContent).toContain('Depends on #2');
    expect(byLabel('Block 4:').textContent).toContain('Depends on #2');
    expect(container.querySelectorAll('.chain-pulse.is-live')).toHaveLength(1);
  });

  it('keeps the invalid pill closed until it is clicked', () => {
    const { container } = renderBand({ views: makeViews(5, TAMPERED) });
    expect(screen.getByRole('status').textContent).toBe('Chain invalid');
    expect(screen.getByRole('button', { name: 'Chain invalid' }).getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.chain-band-health-text')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Checks per block' })).toBeNull();
  });
});

describe('ChainBand full-hash tooltip', () => {
  it('keeps a dismissed tooltip closed when a layout shift moves the block under the pointer', () => {
    renderBand();
    const face = tile(2), box = face.closest('.chain-band-tile');
    const dismissed = () => box.classList.contains('is-tip-dismissed');
    face.focus();
    fireEvent.keyDown(face, { key: 'Escape' });
    fireEvent.pointerMove(face);
    expect(dismissed(), 'a move inside does not count as coming back').toBe(true);
    fireEvent.pointerEnter(box);
    expect(dismissed(), 'the shift enters without a move').toBe(true);
    fireEvent.pointerMove(face);
    expect(dismissed(), 'the pointer really came back').toBe(false);
  });

  it('closes under a resting pointer too, wherever the focus is', () => {
    renderBand();
    const [first, second] = [2, 1].map(n => tile(n).closest('.chain-band-tile'));
    fireEvent.pointerEnter(first);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(first.classList.contains('is-tip-dismissed')).toBe(true);
    expect(second.classList.contains('is-tip-dismissed'), 'only what the pointer rests on').toBe(false);
    fireEvent.pointerLeave(first);
    fireEvent.pointerEnter(first);
    fireEvent.pointerMove(first);
    expect(first.classList.contains('is-tip-dismissed'), 'the pointer came back').toBe(false);
  });

  it('closes the tooltip under the focus and the one under the pointer with one Escape', () => {
    renderBand();
    const face = tile(2), other = tile(1).closest('.chain-band-tile');
    act(() => face.focus());
    fireEvent.pointerEnter(other);
    fireEvent.keyDown(face, { key: 'Escape' });
    for (const box of [face.closest('.chain-band-tile'), other]) expect(box.classList.contains('is-tip-dismissed')).toBe(true);
  });

  it('dismisses a full-hash group and a link explanation with Escape without losing position', () => {
    renderBand();
    const face = tile(2);
    act(() => face.focus());
    fireEvent.keyDown(face, { key: 'Escape' });
    expect(face.closest('.chain-band-tile').classList.contains('is-tip-dismissed')).toBe(true);
    expect(document.activeElement).toBe(face);
    const link = document.querySelector('.chain-band-link');
    act(() => link.focus());
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(link.classList.contains('is-tip-dismissed')).toBe(true);
    expect(link.getAttribute('role')).toBe('group');
  });
  it('copies the full hash without selecting the block', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { onSelect } = renderBand();
    const copy = screen.getByRole('button', { name: 'Copy full hash of block 2' });
    const tip = copy.closest('[role="group"]');
    expect([...tip.querySelector('.chain-band-tip-head').childNodes].map(part => part.textContent)).toEqual(['Hash', 'Copy']);
    expect(tip.querySelector('.chain-band-tip-meta')).toBeNull();
    expect([...tip.querySelectorAll('dt,dd')].map(el => el.textContent)).toEqual([
      'Nonce', '2', 'Volume incl. coinbase', '3.125', 'Total fees', '0.00'
    ]);
    expect(tile(2).getAttribute('aria-describedby')).toBe(copy.closest('[role="group"]').id);
    await act(async () => { fireEvent.click(copy); });
    expect(writeText).toHaveBeenCalledWith(hashOf(2));
    expect(copy.textContent).toBe('Copied');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('copies the hash as it is now for a changed block and shows both', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderBand({ views: makeViews(5, TAMPERED) });
    const copy = screen.getByRole('button', { name: 'Copy full hash of block 2' });
    const tip = copy.closest('[role="group"]');
    expect(tip.textContent).toContain('Now');
    expect(tip.textContent).toContain('As mined');
    expect(tip.textContent).toContain('Your edit: tx 1: 1.5 → 2');
    await act(async () => { fireEvent.click(copy); });
    expect(writeText).toHaveBeenCalledWith(NOW2);
  });

  it.each(['completed', 'pending'])('discards a %s copy when the same block is edited', async state => {
    let finish;
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(() => new Promise(resolve => { finish = resolve; })) } });
    const { rerender } = renderBand();
    fireEvent.click(screen.getByRole('button', { name: 'Copy full hash of block 2' }));
    if (state === 'completed') await act(async () => finish());
    rerender(<ChainBand views={makeViews(5, TAMPERED)} />);
    if (state === 'pending') await act(async () => finish());
    expect(screen.getByRole('button', { name: 'Copy full hash of block 2' }).textContent).toBe('Copy');
  });

  it('stays quiet without a clipboard', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    renderBand();
    const copy = screen.getByRole('button', { name: 'Copy full hash of block 1' });
    await act(async () => { fireEvent.click(copy); });
    expect(copy.textContent).toBe('Copy');
  });
});

describe('ChainBand scrolling row', () => {
  const row = container => [...container.querySelectorAll('.chain-band-scroll > .chain-band-row:not(.chain-band-strip) > .chain-band-item')];
  const pagingButton = () => screen.queryByRole('button', { name: /earlier|newer|oldest/i });

  it('has no paging controls for a short chain', () => {
    renderBand({ views: makeViews(3) });
    expect(pagingButton()).toBeNull();
  });

  it('renders every block and the candidate in one row without paging controls', () => {
    const { container } = renderBand({ views: makeViews(12) });
    expect(pagingButton()).toBeNull();
    const items = row(container);
    expect(items).toHaveLength(13);
    expect(items.slice(0, 12).map(item => item.querySelector('.chain-band-tile > .chain-band-num').textContent))
      .toEqual(Array.from({ length: 12 }, (_, i) => `#${i}`));
    expect(items.at(-1).querySelector('.chain-band-cand[role="group"]').getAttribute('aria-label')).toMatch(/^Candidate block 12/);
    expect(items.every(item => ![...item.classList].some(cls => cls.startsWith('is-hidden')))).toBe(true);
    expect(container.querySelector('.chain-band').className).not.toMatch(/has-earlier/);
    expect(container.querySelectorAll('.chain-band-scroll')).toHaveLength(1);
  });

  describe('following the newest block', () => {
    it('scrolls instantly when reduced motion is requested', () => {
      const original = globalThis.matchMedia;
      globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
      try {
        const { rerender } = render(<ChainBand views={makeViews(12)} selectedIndex={11} pinned={false} />);
        scrollTo.mockClear();
        rerender(<ChainBand views={makeViews(13)} selectedIndex={12} pinned={false} />);
        expect(scrollTo).toHaveBeenCalledWith({ left: expect.any(Number), behavior: 'auto' });
      } finally { globalThis.matchMedia = original; }
    });
    let scrollTo;
    beforeEach(() => {
      scrollTo = vi.fn();
      HTMLElement.prototype.scrollTo = scrollTo;
    });
    afterEach(() => { delete HTMLElement.prototype.scrollTo; });

    it('measures a turned phone after resize delivery and follows only a new width', () => {
      const notify = [];
      const frames = new Map();
      let id = 0;
      vi.stubGlobal('ResizeObserver', class {
        constructor(callback) { notify.push(callback); }
        observe() {}
        disconnect() {}
      });
      vi.stubGlobal('requestAnimationFrame', callback => { frames.set(++id, callback); return id; });
      vi.stubGlobal('cancelAnimationFrame', key => frames.delete(key));
      const { container, unmount } = renderBand({ pinned: false, compact: true });
      const scroller = container.querySelector('.chain-band-scroll');
      const width = vi.fn(() => 300);
      Object.defineProperty(scroller, 'clientWidth', { configurable: true, get: width });
      Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 1200 });
      const resize = () => notify.forEach(callback => callback([{ target: scroller, contentRect: { width: 0 } }]));
      const flush = () => { frames.forEach(callback => callback()); frames.clear(); };
      scrollTo.mockClear();
      resize();
      resize();
      expect(width).not.toHaveBeenCalled();
      flush();
      expect(width).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 1200, behavior: 'auto' });
      scrollTo.mockClear();
      resize();
      flush();
      expect(scrollTo).not.toHaveBeenCalled(); // opening checks changes only the height
      width.mockReturnValue(480);
      resize();
      fireEvent.wheel(scroller, { deltaX: -180 });
      fireEvent.scroll(scroller);
      flush();
      expect(scrollTo).not.toHaveBeenCalled(); // the reader moved before the next frame
      resize();
      unmount();
      expect(frames.size).toBe(0);
    });

    it('holds a pinned block when the chain grows and returns to the newest when it is let go', () => {
      const { rerender } = render(<ChainBand views={makeViews(12)} selectedIndex={3} pinned />);
      rerender(<ChainBand views={makeViews(13)} selectedIndex={3} pinned />);
      expect(scrollTo).not.toHaveBeenCalled();
      rerender(<ChainBand views={makeViews(13)} selectedIndex={12} pinned={false} />);
      expect(scrollTo).toHaveBeenCalledWith({ left: expect.any(Number), behavior: 'smooth' });
    });

    it('scrolls a new block into view only while the row sits at its end', () => {
      const { container, rerender } = render(<ChainBand views={makeViews(12)} selectedIndex={11} pinned={false} />);
      scrollTo.mockClear();
      rerender(<ChainBand views={makeViews(13)} selectedIndex={12} pinned={false} />);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenLastCalledWith({ left: expect.any(Number), behavior: 'smooth' });
      // The learner scrolls left, away from the end: the next block no longer pulls the row.
      const scroller = container.querySelector('.chain-band-scroll');
      Object.defineProperty(scroller, 'scrollLeft', { configurable: true, value: 0 });
      Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 600 });
      Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 2400 });
      fireEvent.wheel(scroller, { deltaX: -1800 });
      fireEvent.scroll(scroller);
      scrollTo.mockClear();
      rerender(<ChainBand views={makeViews(14)} selectedIndex={13} pinned={false} />);
      expect(scrollTo).not.toHaveBeenCalled();
      // Back at the end, it follows again.
      Object.defineProperty(scroller, 'scrollLeft', { configurable: true, value: 1800 });
      fireEvent.scroll(scroller);
      rerender(<ChainBand views={makeViews(15)} selectedIndex={14} pinned={false} />);
      expect(scrollTo).toHaveBeenCalledWith({ left: 2400, behavior: 'smooth' });
    });

    it('keeps following while its own smooth scroll is still on the way', () => {
      const { container, rerender } = render(<ChainBand views={makeViews(12)} selectedIndex={11} pinned={false} />);
      const scroller = container.querySelector('.chain-band-scroll');
      Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 600 });
      Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 2400 });
      rerender(<ChainBand views={makeViews(13)} selectedIndex={12} pinned={false} />);
      // Halfway through the smooth scroll the row is not at its end yet, and no one touched it.
      Object.defineProperty(scroller, 'scrollLeft', { configurable: true, value: 900 });
      fireEvent.scroll(scroller);
      scrollTo.mockClear();
      rerender(<ChainBand views={makeViews(14)} selectedIndex={13} pinned={false} />);
      expect(scrollTo).toHaveBeenCalledWith({ left: 2400, behavior: 'smooth' });
    });
  });
});

describe('ChainBand selection', () => {
  it('frames a held block strongly and the followed newest quietly', () => {
    const { container, rerender } = render(<ChainBand views={makeViews(3)} selectedIndex={2} pinned={false} />);
    const tile = () => container.querySelectorAll('.chain-band-tile')[2];
    expect(tile().className).toContain('is-current');
    expect(tile().querySelector('button').getAttribute('aria-pressed')).toBe('false');
    rerender(<ChainBand views={makeViews(3)} selectedIndex={2} pinned />);
    expect(tile().className).toContain('is-selected');
    expect(tile().querySelector('button').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('ChainBand compact (below 1024 px)', () => {
  it('draws small tiles with number, miner and short hash, without tooltips, and a tap selects the block', () => {
    const { container, onSelect } = renderBand({ compact: true });
    const tiles = [...container.querySelectorAll('.chain-band-tile.is-mini')];
    expect(tiles.map(element => element.querySelector('.chain-band-mini-num').textContent)).toEqual(['#0', '#1', '#2', '#3', '#4']);
    expect(tiles[0].querySelector('.chain-band-who').textContent).toBe('Genesis');
    expect(tiles[4].querySelector('.chain-band-who').textContent).toBe('Lars');
    expect(tiles[4].querySelector('.chain-band-tile-hash').textContent).toBe('0004cccccc…cc04');
    expect(container.querySelector('.chain-band-tile > .chain-band-num')).toBeNull();
    expect(container.querySelector('.chain-band-tip')).toBeNull();
    fireEvent.click(tile(2));
    expect(onSelect).toHaveBeenCalledWith(2);
    expect(container.querySelector('.chain-band-cand.is-mini').getAttribute('aria-label')).toBe('Candidate block 5, not mined yet, 2 transactions waiting');
    // The pill carries the visible title; the heading stays for screen readers.
    expect(screen.getByRole('heading', { name: 'Chain' })).toBeTruthy();
  });

  it('reads every link with its state, and only a check between two blocks is a tab stop', async () => {
    const { container, unmount } = renderBand({ compact: true, views: makeViews(5, { 3: 'link-broken' }) });
    const links = [...container.querySelectorAll('.chain-band-link')];
    expect(links).toHaveLength(5);
    expect(links.some(link => link.hasAttribute('tabindex'))).toBe(false);
    expect(screen.getAllByRole('img', { name: /^Link intact: / })).toHaveLength(3);
    expect(screen.getByRole('img', { name: 'Link broken: block 3 does not store the hash of block 2' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Not linked yet: block 5 will store the hash of block 4' })).toBeTruthy();
    expect(screen.queryByRole('tooltip')).toBeNull();
    unmount();
    renderBand({ compact: true, healthOpen: true });
    await loadChecks();
    expect(screen.getAllByRole('button', { name: /^Compare hashes: / }).map(button => button.tabIndex)).toEqual([0, 0, 0, 0]);
  });

  it('shortens the reward of the first German block only on the small tile', async () => {
    await setLanguage('de');
    try {
      const candidate = { index: 1, txCount: 0, state: 'fresh' };
      for (const compact of [true, false]) {
        const { container, unmount } = renderBand({ compact, views: makeViews(1), candidate });
        const block = container.querySelector('.chain-band-cand');
        expect(block.querySelector('.chain-band-tile-by').textContent).toBe(compact ? 'Belohnung' : 'nur Blockbelohnung');
        expect(block.getAttribute('aria-label')).toContain('enthält nur die Blockbelohnung');
        unmount();
      }
    } finally { await setLanguage('en'); }
  });

  it('marks a broken block on its tile and keeps the checks on one line under the tiles', async () => {
    const { container } = renderBand({ compact: true, views: makeViews(5, TAMPERED), healthOpen: true });
    const broken = container.querySelector('.chain-band-tile.is-mini.is-broken');
    expect(broken.querySelector('.chain-band-tag.is-bad').textContent).toBe('Hash mismatch');
    await loadChecks();
    const checks = screen.getByRole('list', { name: 'Checks per block' });
    expect(checks.querySelectorAll('.chain-band-chk.is-two')).toHaveLength(0);
    // Open checks replace the key figures in the compact header.
    expect(container.querySelector('.chain-band-stats')).toBeNull();
  });
});
