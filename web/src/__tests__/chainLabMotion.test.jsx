// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChainLab } from '../components/ChainLab';
import { HashLab } from '../components/HashLab';
import { loadMoves } from '../components/workbench/lateMotion';

vi.mock('../components/workbench/BlockModel', () => ({ BlockModel: () => null }));

const draws = [];
let calm = false;
// Where the mark on its way stands right now.
let markLeft = 0;
const boxOf = (left, width) => ({ left, width, right: left + width, top: 0, bottom: 38, height: 38, x: left, y: 0 });

beforeAll(async () => {
  loadMoves();
  await vi.dynamicImportSettled();
});
beforeEach(() => {
  calm = false;
  vi.stubGlobal('matchMedia', query => ({ matches: query.includes('reduce') && calm, addEventListener() {}, removeEventListener() {} }));
  // jsdom knows no ::after. Only the Hash lab draws a line under its choice.
  const style = globalThis.getComputedStyle;
  vi.stubGlobal('getComputedStyle', (node, pseudo) => pseudo ? { content: node.closest('.hash-lab-tabs') ? '""' : 'none' } : style(node));
  const rendered = node => !node.closest('[style*="display: none"]');
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () { return rendered(this) ? 100 : 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () { return rendered(this) ? 40 : 0; });
  // Every tab is 100 px wide and 2 px from the next one.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.matches('[data-mark]')) return boxOf(markLeft, 100);
    const tabs = this.matches('.stage-seg > button') ? [...this.parentElement.querySelectorAll('button')] : [];
    return boxOf(Math.max(0, tabs.indexOf(this)) * 102, tabs.length ? 100 : 0);
  });
  Element.prototype.animate = function (frames, options) {
    const timing = typeof options === 'number' ? { duration: options } : options;
    const animation = { target: this, frames, delay: 0, ...timing, currentTime: 0, playState: 'running',
      cancel: vi.fn(() => Object.assign(animation, { currentTime: null, playState: 'idle' })) };
    draws.push(animation);
    return animation;
  };
});
afterEach(() => {
  cleanup();
  delete Element.prototype.animate;
  draws.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const press = name => fireEvent.click(screen.getByRole('button', { name, exact: true }));
const write = value => fireEvent.change(screen.getByLabelText('Block 1 data'), { target: { value } });
const blocks = () => [...document.querySelectorAll('.stage-trace > li')];
const tones = () => blocks().map(item => item.dataset.state);
const captions = () => blocks().map(item => [...item.querySelectorAll('.stage-caption:not([aria-hidden])')].map(node => node.textContent).join());
const COPY = '.stage-caption[aria-hidden], .stage-link > *, [data-mark]';
const copies = () => document.querySelectorAll(COPY).length;
const numberOf = draw => blocks().findIndex(item => item.contains(draw.target)) + 1;
/** [block, delay, colour] of every glow. */
const glows = () => draws.filter(({ frames }) => frames[1]?.filter)
  .map(draw => [numberOf(draw), draw.delay, draw.frames[1].filter.match(/--(\w+)/)[1]]);
const jolts = () => draws.filter(({ frames }) => frames[1]?.transform?.includes('rotate')).map(draw => [numberOf(draw), draw.delay]);
const lights = () => draws.filter(({ target }) => target.parentElement?.matches('.stage-link')).map(draw => [numberOf(draw), draw.delay, draw.duration]);
const enters = () => draws.filter(({ frames }) => frames[0].opacity === .25);
const lines = () => draws.filter(({ pseudoElement }) => pseudoElement).length;
const marks = () => draws.filter(({ target }) => target.matches('[data-mark]'));
const reach = time => { for (const draw of draws) if (draw.playState === 'running') draw.currentTime = time; };
const finishWave = () => { for (const draw of [...draws]) draw.onfinish?.(); };

describe('A change in the Chain lab', () => {
  it('is final at once and only looks as if it ran along the links', () => {
    render(<ChainLab freePlay />);
    write('Edited');
    expect(tones()).toEqual(['broken', 'dependent', 'dependent']);
    expect(captions()).toEqual(['Hash mismatch', 'Invalid due to #1', 'Invalid due to #1']);
    expect(screen.getByText('Chain invalid')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Only the text in Block 1 changed.');
    expect(glows()).toEqual([[1, 90, 'red'], [2, 320, 'amber'], [3, 550, 'amber']]);
    expect(jolts()).toEqual([[2, 320], [3, 550]]);
    expect(lights()).toEqual([[2, 130, 270], [3, 360, 270]]);
    expect(draws.filter(({ target }) => target.matches('.stage-card')).map(({ delay }) => delay)).toEqual([90, 320, 550]);
    expect(Math.max(...draws.map(({ delay, duration }) => delay + duration))).toBeLessThanOrEqual(1300);
    // The old words stay in the picture until then, for nobody but the eye.
    expect([...document.querySelectorAll('.stage-caption[aria-hidden="true"]')].map(node => node.textContent)).toEqual(['Sealed', 'Sealed']);
    finishWave();
    expect(copies()).toBe(0);
  });

  it('moves nothing while the states stay, and does not end the wave that runs', () => {
    render(<ChainLab freePlay />);
    write('Edited');
    const { length } = draws;
    reach(200);
    write('Edited again');
    write('Edited again and again');
    expect(draws).toHaveLength(length);
    expect(draws.some(({ cancel }) => cancel.mock.calls.length)).toBe(false);
    expect(copies()).toBe(4);
  });

  it('repairs in green and without a jolt', async () => {
    render(<ChainLab freePlay />);
    write('Edited');
    finishWave();
    draws.length = 0;
    press('Re-mine Block 1');
    await screen.findByText(/^Block 1 re-mined in/);
    expect(tones()).toEqual(['intact', 'broken', 'dependent']);
    expect(glows()).toEqual([[1, 90, 'green'], [2, 320, 'red']]);
    expect(jolts()).toEqual([]);
    finishWave();
    draws.length = 0;
    press('Reset chain lab');
    // Block 1 is whole already, so the way back starts at Block 2.
    expect(glows()).toEqual([[2, 90, 'green'], [3, 320, 'green']]);
    expect(jolts()).toEqual([]);
    expect(lights()).toEqual([[3, 130, 270]]);
  });

  it('takes back during the wave only what the wave has reached', () => {
    render(<ChainLab freePlay />);
    write('Edited');
    reach(330);
    draws.length = 0;
    press('Reset chain lab');
    expect(tones()).toEqual(['intact', 'intact', 'intact']);
    expect(glows()).toEqual([[1, 90, 'green'], [2, 320, 'green']]);
    // Block 3 never looked broken: its light and its old words are gone, and nothing replaces them.
    expect(blocks()[2].querySelectorAll(COPY)).toHaveLength(0);
    expect(copies()).toBe(2);
  });

  it.each(['another experiment', 'another view'])('leaves nothing behind for %s', where => {
    const view = render(<ChainLab freePlay />);
    write('Edited');
    const wave = [...draws];
    const items = blocks();
    if (where === 'another view') view.unmount();
    else press('Two nodes');
    expect(wave.every(({ cancel }) => cancel.mock.calls.length)).toBe(true);
    expect(items.flatMap(item => [...item.querySelectorAll(COPY)])).toEqual([]);
  });

  it('stands still for a visitor who asked for less motion', () => {
    calm = true;
    render(<ChainLab freePlay />);
    write('Edited');
    press('Two nodes');
    press('Change the past');
    expect(tones()).toEqual(['broken', 'dependent', 'dependent']);
    expect(draws).toEqual([]);
    expect(copies()).toBe(0);
  });
});

describe('A row of choices in the labs', () => {
  const start = ({ frames }) => frames[0].transform;
  const way = ({ frames }) => frames.map(({ transform, width }) => [transform, width]);

  it('slides the mark and brings the experiment in from its side', () => {
    render(<ChainLab freePlay />);
    press('Two nodes');
    expect(marks().map(way)).toEqual([[['translateX(0px)', '100px'], ['translateX(306px)', '100px']]]);
    expect(enters().map(start)).toEqual(['translateX(24px)']);
    expect(enters()[0].target.matches('.node-views')).toBe(true);
    // Safari would make room for a line that is not there, and the name would jump.
    expect(lines()).toBe(0);
    marks()[0].onfinish();
    expect(copies()).toBe(0);
    draws.length = 0;
    press('Competing branches');
    expect(marks().map(way)).toEqual([[['translateX(306px)', '100px'], ['translateX(102px)', '100px']]]);
    // The experiment that was left is still in the page, but nobody sees it move.
    expect(enters().map(({ target }) => target.className)).toEqual(['fork-experiment stage-view']);
    expect(enters().map(start)).toEqual(['translateX(-24px)']);
  });

  it('goes on from where the mark is when the next choice comes early', () => {
    render(<ChainLab freePlay />);
    press('Two nodes');
    markLeft = 140;
    press('Sign a payment');
    expect(way(marks()[1])[0]).toEqual(['translateX(140px)', '100px']);
    markLeft = 390;
    press('Competing branches');
    expect(way(marks()[2])).toEqual([['translateX(390px)', '100px'], ['translateX(102px)', '100px']]);
    expect(marks().slice(0, 2).every(({ cancel }) => cancel.mock.calls.length)).toBe(true);
    expect(document.querySelectorAll('[data-mark]')).toHaveLength(1);
    expect(document.querySelectorAll('.chain-lab > .stage-seg > [aria-pressed="true"]')).toHaveLength(1);
  });

  it('follows the order without a press and leaves nothing when the lab closes', () => {
    const { rerender, unmount } = render(<ChainLab freePlay experiment="keys" />);
    expect(draws).toEqual([]);
    rerender(<ChainLab freePlay experiment="fork" />);
    expect(enters().map(start)).toEqual(['translateX(-24px)']);
    const row = document.querySelector('.stage-seg');
    unmount();
    expect(draws.every(({ cancel }) => cancel.mock.calls.length)).toBe(true);
    expect(row.querySelector('[data-mark]')).toBeNull();
  });

  it('does the same in the Hash lab', () => {
    render(<HashLab />);
    press('Text');
    expect(draws).toEqual([]);
    press('Block header');
    expect(marks().map(way)).toEqual([[['translateX(0px)', '100px'], ['translateX(102px)', '100px']]]);
    expect(enters().map(start)).toEqual(['translateX(24px)']);
    expect(lines()).toBe(1);
    draws.length = 0;
    markLeft = 102;
    press('Text');
    expect(enters().map(start)).toEqual(['translateX(-24px)']);
    expect(document.querySelectorAll('[data-mark]')).toHaveLength(1);
  });
});
