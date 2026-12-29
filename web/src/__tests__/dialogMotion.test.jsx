// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { Activity, StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from '../components/Modal';
import { ParticipantDetailsModal } from '../components/ParticipantDetailsModal';
import { TransactionDetailsModal } from '../components/TransactionDetailsModal';
import { BlockInspector } from '../components/workbench/BlockInspector';
import { loadMoves } from '../components/workbench/lateMotion';
import { LowerDifficultyDialog } from '../components/workbench/LowerDifficultyDialog';
import { MinerDrawer } from '../components/workbench/MinerDetails';
import NameDialog from '../components/workbench/NameDialog';
import { RestartDialog } from '../components/workbench/Panorama';
import { SettingsDialog } from '../components/workbench/SettingsDialog';
import { NodeBlocks } from '../lessons/NetworkBlocks';
import { NetworkReplay } from '../lessons/NetworkReplay';
import { createBlockchain } from '../lib/blockchain';
import { bitsOfZeros } from '../../../shared/bitcoin-block.mjs';

// A window leaves a picture behind: what stands in the page, and which movements began.
let moves;
const pictures = () => [...document.querySelectorAll('dialog[popover]')];
const moved = selector => moves.filter(({ node }) => node.matches(selector));

// jsdom lays nothing out and moves nothing. What a movement holds at its end is put on the element, as a browser shows it.
class Move {
  constructor(node, frames, timing) {
    const { duration, fill, pseudoElement } = typeof timing === 'number' ? { duration: timing } : timing;
    Object.assign(this, { node, frames, duration, pseudoElement, playState: 'running', effect: { target: node, pseudoElement, getComputedTiming: () => ({ endTime: duration }) } });
    this.finished = new Promise((resolve, reject) => { Object.assign(this, { resolve, reject }); });
    this.finished.catch(() => {});
    this.held = !pseudoElement && ['both', 'forwards'].includes(fill) && frames.at?.(-1).opacity;
  }
  finish() {
    if (this.held !== false && this.held !== undefined) this.node.style.opacity = String(this.held);
    this.playState = 'finished';
    this.resolve(this);
  }
  cancel() {
    if (this.playState === 'finished' && this.held !== undefined) this.node.style.opacity = '';
    this.playState = 'idle';
    this.reject(new Error('cancelled'));
  }
}
const finish = () => act(async () => { for (const move of moves) if (move.playState === 'running') move.finish(); });

// Left, top, width and height by class.
let sizes;
beforeAll(async () => {
  for (const [name, text] of [['popover', value => value], ['inert', () => '']]) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get() { return this.hasAttribute(name); }, set(value) { this.setAttribute(name, text(value)); } });
  }
  loadMoves();
  await vi.dynamicImportSettled();
});
beforeEach(() => {
  moves = [];
  sizes = { 'wallets-card-list': [20, 250, 280, 200], 'wallets-card-row': [20, 300, 280, 50], 'card-kit-av': [30, 312, 26, 26], 'details-modal-av': [400, 100, 32, 32],
    'pan-model': [500, 200, 300, 300], 'net-display': [500, 200, 300, 300], 'net-model': [20, 300, 40, 40], tile: [20, 300, 40, 40] };
  const { prototype } = HTMLDialogElement;
  Object.assign(prototype, { showModal() { this.open = true; }, close() { this.open = false; } });
  Object.assign(Element.prototype, {
    animate(frames, timing) { const move = new Move(this, frames, timing); moves.push(move); return move; },
    getAnimations() { return moves.filter(({ node, playState }) => playState === 'running' && this.contains(node)); },
    showPopover() {}, scrollTo({ top, left }) { Object.assign(this, { scrollTop: top, scrollLeft: left }); }
  });
  vi.stubGlobal('CSS', { escape: text => text });
  document.elementFromPoint = (x, y) => [...document.querySelectorAll('.wallets-card-row')].find(node => {
    const box = node.getBoundingClientRect();
    return x > box.left && x < box.right && y > box.top && y < box.bottom;
  }) ?? null;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return new DOMRect(...sizes[Object.keys(sizes).find(name => this.classList.contains(name))] ?? []);
  });
  const { getComputedStyle } = globalThis;
  vi.stubGlobal('getComputedStyle', (node, pseudo) => pseudo ? { opacity: '.76' } : getComputedStyle(node));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () { return this.getBoundingClientRect().width; });
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const name of ['animate', 'getAnimations', 'showPopover', 'scrollTo']) delete Element.prototype[name];
  delete document.elementFromPoint;
});

const nothing = () => {};
const chain = createBlockchain({ participants: ['Miner', 'Bob'], miners: ['Miner'], miningDifficulty: 1 });
const reward = chain.describer()(chain.blockArray[0].transactions[0]);
const miner = { name: 'Hal', hashpower: 5, publicKey: 'synthetic-key-hal' };
const wallet = <ParticipantDetailsModal participant={chain.getParticipantByName('Bob')} blocks={[]} describeTx={chain.describer()} onClose={nothing} />;
const lower = <LowerDifficultyDialog from={4} to={3} blockCount={12} />;
const settings = <SettingsDialog open coinName="testCoin" difficulty={2} halvingInterval={10} targetBlockTime={10} busy={false} />;
const block = <BlockInspector label="Block #1" origin="#tile" model={<div className="pan-model" />} onClose={nothing}>Facts</BlockInspector>;
const row = () => {
  document.body.insertAdjacentHTML('afterbegin', '<ul class="wallets-card-list"><li><button class="wallets-card-row" data-wallet="Bob"><span class="card-kit-av">B</span></button></li></ul>');
};
/** Shows `page`, puts `next` in its place and waits for the picture. */
async function change(page, next = null) {
  const { rerender } = render(page);
  await act(async () => {});
  const opening = moves;
  moves = [];
  await act(async () => rerender(next));
  return { rerender, opening };
}

describe('a window leaves', () => {
  it.each(Object.entries({
    settings, 'lower difficulty': lower, wallet, block,
    name: <NameDialog identity={{ name: 'Aurora', signingName: 'Aurora', fallback: 'Miner', valid: true }} rows={[]} busy={false} close={nothing} />,
    restart: <RestartDialog onClose={nothing} onRestart={nothing} />,
    transaction: <TransactionDetailsModal transaction={reward} height={1} blockIndex={0} onClose={nothing} />,
    network: <NetworkReplay demo panorama close={nothing} />
  }))('%s: once, as an inert picture that is gone afterwards', async (_, page) => {
    await change(page);
    expect(pictures()).toHaveLength(1);
    const [picture] = pictures();
    expect(picture.hasAttribute('open')).toBe(false);
    expect(document.querySelector('dialog[open]')).toBeNull();
    expect(picture.inert).toBe(true);
    expect(picture.getAttribute('aria-hidden')).toBe('true');
    expect(picture.style.display).not.toBe('none');
    expect(moves.map(({ duration }) => duration).sort()).toEqual([170, 220]);
    await finish();
    expect(pictures()).toEqual([]);
  });

  it('also when its picture is interrupted', async () => {
    await change(lower);
    await act(async () => moves[0].cancel());
    expect(pictures()).toEqual([]);
  });

  it('with what was typed, chosen, unfolded and scrolled', async () => {
    const page = <Modal label="Window" onClose={nothing}><div className="body">
      <input /><select><option>One</option><option>Two</option></select><details><summary>More</summary></details>
    </div></Modal>;
    const { rerender } = render(page);
    const window = screen.getByRole('dialog');
    window.querySelector('input').value = 'Ada';
    window.querySelector('select').selectedIndex = 1;
    window.querySelector('details').open = true;
    window.scrollTop = 12;
    window.querySelector('.body').scrollTop = 34;
    await act(async () => rerender(null));
    const [picture] = pictures();
    expect([picture.querySelector('input').value, picture.querySelector('select').value, picture.querySelector('details').open]).toEqual(['Ada', 'Two', true]);
    expect([picture.scrollTop, picture.querySelector('.body').scrollTop]).toEqual([12, 34]);
  });

  it('above a window that stays open', async () => {
    const { rerender } = await change(<>{settings}{lower}</>, <>{settings}</>);
    expect(pictures()).toHaveLength(1);
    expect(pictures()[0].matches('.lower-difficulty')).toBe(true);
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
    await act(async () => rerender(null));
    expect(pictures()).toHaveLength(2);
  });

  it('with the window that is open on top of it', async () => {
    await change(<Modal label="Below" onClose={nothing}><div /><Modal label="Above" onClose={nothing}><div /></Modal></Modal>);
    expect(pictures()).toHaveLength(1);
    expect(document.querySelector('dialog[open]')).toBeNull();
    expect(moves).toHaveLength(4);
  });

  it('when its page only hides it', async () => {
    const page = mode => <Activity mode={mode}><Modal label="Network" onClose={nothing}><div /></Modal></Activity>;
    const { rerender } = await change(page('visible'), page('hidden'));
    expect(pictures()).toHaveLength(1);
    await finish();
    await act(async () => rerender(page('visible')));
    expect(pictures()).toEqual([]);
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
  });
});

describe('no picture', () => {
  it('when a window is only mounted again', async () => {
    const { rerender } = render(<StrictMode>{settings}{lower}{wallet}{block}</StrictMode>);
    await act(async () => {});
    expect(pictures()).toEqual([]);
    await act(async () => rerender(<StrictMode />));
    expect(pictures()).toHaveLength(4);
  });

  it('when another window takes its place', async () => {
    await change(<RestartDialog key="a" onClose={nothing} />, lower);
    expect(pictures()).toEqual([]);
  });

  it('when its page goes with it', async () => {
    await change(<main>{lower}</main>);
    expect(pictures()).toEqual([]);
  });

  it('of the drawer, which moves out by itself', async () => {
    vi.stubGlobal('matchMedia', query => Object.assign(new EventTarget(), { matches: query.includes('max-width') }));
    await change(<MinerDrawer miner={miner} miners={[miner]} difficulty={3} bits={bitsOfZeros(3)} isMining={false} onClose={nothing} />);
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('of the welcome while its block flies to the chain', async () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="genesis-landing"></div>');
    await change(<Modal label="Welcome" onClose={nothing}><div className="pan-welcome" /></Modal>);
    expect(pictures()).toEqual([]);
  });

  it.each([
    ['a block', '.pan-model', close => <BlockInspector label="Block #1" origin="#tile" model={<div className="pan-model" />} onClose={close}>Facts</BlockInspector>],
    ['a block of the network', '.net-display', null]
  ])('of %s that has gone back to its tile', async (_, model, inspector) => {
    document.body.insertAdjacentHTML('beforeend', '<i id="tile" class="tile"></i>');
    if (inspector) {
      const close = vi.fn();
      const { rerender } = render(inspector(close));
      await finish();
      await act(async () => screen.getByRole('button').click());
      close.mockImplementation(() => rerender(null));
      await finish();
      expect(close).toHaveBeenCalledOnce();
    } else {
      const peer = { chain: [], blocks: [], pool: [] };
      render(<NodeBlocks state={{ peers: { A: peer, B: peer, C: peer } }} selected="A" de={false} />);
      await act(async () => screen.getByRole('button', { name: 'Block G' }).click());
      await finish();
      await act(async () => screen.getByRole('button', { name: 'Close block' }).click());
      await finish();
    }
    expect(moved(model).length, 'in and out').toBe(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pictures()).toEqual([]);
  });

  it('with reduced motion or in a hidden tab', async () => {
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
    await change(<RestartDialog onClose={nothing} />);
    expect([pictures(), moves]).toEqual([[], []]);
    vi.unstubAllGlobals();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await change(lower);
    expect(pictures()).toEqual([]);
  });
});

describe('a small window opens softly', () => {
  it.each([['restart', <RestartDialog key="r" onClose={nothing} />, '.pan-dialog'], ['lower difficulty', lower, '.lower-difficulty']])('%s', async (_, page, panel) => {
    render(page);
    expect(moved(panel).filter(({ pseudoElement }) => !pseudoElement)).toMatchObject([{ duration: 240, frames: [{ transform: 'translateY(-15px) scale(.978)', opacity: 0 }, {}] }]);
  });

  it('and the others as before', () => {
    render(<Modal label="Block" onClose={nothing}><div className="pan-inspector" /></Modal>);
    expect(moves).toEqual([]);
  });
});

describe('the wallet', () => {
  it('sends its initial home and tints its row', async () => {
    row();
    await change(wallet);
    const [flight] = moved('.details-modal-av');
    expect(flight.duration).toBe(270);
    // From the middle of 400/100 × 32 px to the middle of 30/312 × 26 px.
    expect(flight.frames[1].transform).toBe('translate(-373px, 209px) scale(0.8125)');
    expect(moved('.wallets-card-row')).toMatchObject([{ duration: 480, frames: [{}, { backgroundColor: expect.stringContaining('var(--blue) 12%') }, {}] }]);
    await act(async () => { for (const move of moves) if (move !== flight) move.finish(); });
    expect(pictures(), 'the picture stays until the initial has arrived').toHaveLength(1);
    await finish();
    expect(pictures()).toEqual([]);
  });

  it.each([['scrolled out of its list', () => { sizes['wallets-card-list'] = [20, 400, 280, 200]; }], ['covered', () => { document.elementFromPoint = () => document.body; }]])('leaves like the others when its row is %s', async (_, hide) => {
    row();
    hide();
    await change(wallet);
    expect(moved('.details-modal-av, .wallets-card-row, .card-kit-av')).toEqual([]);
    expect(pictures()).toHaveLength(1);
    await finish();
    expect(pictures()).toEqual([]);
  });
});
