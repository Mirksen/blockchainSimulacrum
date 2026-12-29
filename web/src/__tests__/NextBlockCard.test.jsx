// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextBlockCard } from '../components/workbench/NextBlockCard';

afterEach(cleanup);

const miners = [{ name: 'Lars', hashrate: 11133 }, { name: 'Minas', hashrate: 11000 }];
const lastRound = { index: 4, winner: 'Lars', nonce: 5775, attempts: 332, elapsedMs: 7100,
  perMiner: { Lars: { nonce: 5775, zeros: 2 }, Minas: { nonce: 905, zeros: 0 } } };
const race = { attempts: 148, elapsedMs: 3400, targetSeconds: 10, winner: null,
  perMiner: { Lars: { nonce: 3218, hash: 'd16d6eb1aa', zeros: 0, iterations: 74 }, Minas: { nonce: 1048, hash: '0b7e41c9'.padEnd(60, 'a') + 'cafe', zeros: 1, iterations: 74 } } };
const base = { index: 5, txCount: 2, reward: 1.5625, difficulty: 2, miners };
const card = () => screen.getByRole('region', { name: /^Next block 5|^Next block 1/ });
const filledPrimaries = () => document.querySelectorAll('.btn-primary');

describe('NextBlockCard', () => {
  it('fresh: Start demo is the one filled primary', () => {
    const onStartDemo = vi.fn();
    render(<NextBlockCard {...base} mode="fresh" index={1} onStartDemo={onStartDemo} />);
    expect(filledPrimaries()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Start demo' }));
    expect(onStartDemo).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Mine block', exact: true })).toBeNull();
  });

  it('idle: Mine block #N, last round lanes with Back buttons, without builds-on, bits or odds', () => {
    const onMine = vi.fn();
    const onBack = vi.fn();
    render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} onMine={onMine} onBack={onBack} />);
    expect(filledPrimaries()).toHaveLength(1);
    const mine = screen.getByRole('button', { name: 'Mine block' });
    expect(mine.classList.contains('btn-primary')).toBe(true);
    fireEvent.click(mine);
    expect(onMine).toHaveBeenCalledTimes(1);
    const text = card().textContent;
    expect(text).toContain('2 tx selected · reward 1.5625');
    expect(text).toContain('Last round #4: Lars won at nonce 5,775 · 332 tries · 7.1\u00a0s');
    expect(text).toContain('nonce 905 · 0/2 zeros');
    expect(text).not.toContain('builds on');
    expect(text).not.toMatch(/bits 0x/);
    expect(text).not.toContain('Odds per block');
    expect(text).not.toMatch(/\d %/);
    expect(document.querySelector('.next-block-bits')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back Minas' }));
    expect(onBack).toHaveBeenCalledWith('Minas');
  });

  it('free play: boxes and track carry the zeros, and wait empty before the first round', () => {
    const { rerender } = render(<NextBlockCard {...base} panorama nextBlock={{ challenge: false, bits: 0x1f00ffff, difficulty: 2 }} mode="idle" lastRound={lastRound} backedMiner="Minas" />);
    const note = name => document.querySelector(`[data-miner="${name}"] .next-block-nm small`)?.textContent;
    expect(note('Lars')).toBe('nonce 5,775');
    expect(note('Minas')).toBe('nonce 905 · backed');
    rerender(<NextBlockCard {...base} panorama nextBlock={{ challenge: false, bits: 0x1f00ffff, difficulty: 2 }} mode="idle" backedMiner="Minas" />);
    expect(note('Lars')).toBeUndefined();
    expect(note('Minas')).toBe('backed');
    expect(screen.getAllByRole('img', { name: 'no hash yet' })).toHaveLength(2);
    expect(document.querySelectorAll('[data-miner="Lars"] .next-block-hx-c.is-empty')).toHaveLength(2);
    // The text about the round follows the lanes, so it never moves them.
    expect(document.querySelector('.next-block-coach-block, .next-block-lanes').compareDocumentPosition(document.querySelector('.next-block-summary'))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('stacks the lanes from six zeros on, where the hash needs the full row', () => {
    const { rerender } = render(<NextBlockCard {...base} mode="idle" difficulty={5} />);
    expect(document.querySelector('.next-block-lanes').classList.contains('is-long')).toBe(false);
    rerender(<NextBlockCard {...base} mode="idle" difficulty={6} />);
    expect(document.querySelector('.next-block-lanes').classList.contains('is-long')).toBe(true);
  });

  it('returns focus on Escape or Cancel and uses the mining action when creation reaches the limit', () => {
    let rerender;
    const add = () => { rerender(view(true)); return { ok: true }; };
    const view = full => <NextBlockCard {...base} mode="idle" onCreateMiner={add} minersFull={full} />;
    ({ rerender } = render(view(false)));
    const trigger = screen.getByRole('button', { name: 'Create miner' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByLabelText('New miner name'), { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.change(screen.getByLabelText('New miner name'), { target: { value: 'Miner6' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(trigger.disabled).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mine block' }));
  });

  it('Create miner opens a name form under the lanes and reports the name', () => {
    const onCreateMiner = vi.fn(() => ({ ok: true, error: null }));
    render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} onCreateMiner={onCreateMiner} />);
    const create = screen.getByRole('button', { name: 'Create miner' });
    expect(create.getAttribute('aria-expanded')).toBe('false');
    expect(filledPrimaries()).toHaveLength(1);
    fireEvent.click(create);
    const form = screen.getByRole('form', { name: 'Create miner' });
    fireEvent.click(within(form).getByRole('button', { name: 'Create' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a name for the miner.');
    fireEvent.change(screen.getByLabelText('New miner name'), { target: { value: ' Hal ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Create' }));
    expect(onCreateMiner).toHaveBeenCalledWith('Hal');
    expect(document.activeElement).toBe(create);
    expect(screen.queryByRole('form', { name: 'Create miner' })).toBeNull();
  });

  it('Create miner shows the refusal and is disabled while the race is full', () => {
    const onCreateMiner = vi.fn(() => ({ ok: false, error: 'A wallet named Lars already exists.' }));
    const { rerender } = render(<NextBlockCard {...base} mode="idle" onCreateMiner={onCreateMiner} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create miner' }));
    fireEvent.change(screen.getByLabelText('New miner name'), { target: { value: 'lars' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(screen.getByRole('alert').textContent).toBe('A participant named Lars already exists.');
    rerender(<NextBlockCard {...base} mode="idle" onCreateMiner={onCreateMiner} minersFull />);
    expect(screen.getByRole('button', { name: 'Create miner' }).disabled).toBe(true);
    expect(screen.queryByRole('form', { name: 'Create miner' })).toBeNull();
  });

  describe('a miner name begun before a run', () => {
    const view = props => <NextBlockCard {...base} mode="idle" onCreateMiner={vi.fn(() => ({ ok: true }))} {...props} />;
    const opener = () => screen.getByRole('button', { name: 'Create miner' });
    const field = () => screen.queryByLabelText('New miner name');
    function begin() {
      const { rerender } = render(view({}));
      fireEvent.click(opener());
      fireEvent.change(field(), { target: { value: 'Marianne' } });
      return props => rerender(view(props));
    }

    it('waits through the run without a hand on it and can be created afterwards', () => {
      const show = begin();
      const start = screen.getByRole('button', { name: 'Mine block' });
      start.focus();
      for (const props of [{ mode: 'mining', race }, { repeating: true, lastRound }, { mode: 'repair' }]) {
        show(props);
        expect(field().value).toBe('Marianne');
        expect(field().disabled).toBe(true);
        expect(document.getElementById(field().getAttribute('aria-describedby')).textContent).toBe('Your entry stays here until you can add a miner again.');
        expect(within(screen.getByRole('form')).getByRole('button', { name: 'Create' }).disabled).toBe(true);
      }
      start.focus();
      show({ lastRound });
      expect(field().value).toBe('Marianne');
      expect(field().disabled).toBe(false);
      expect(document.activeElement).toBe(start);
    });

    it('goes with Cancel, also during the run', () => {
      const show = begin();
      show({ mode: 'mining', race });
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(field()).toBeNull();
      show({ lastRound });
      expect(field()).toBeNull();
      fireEvent.click(opener());
      expect(field().value).toBe('');
    });

    it('does not come back after a new chain or in a full race', () => {
      const show = begin();
      show({ mode: 'mining', race });
      show({ restarts: 1 });
      expect(field()).toBeNull();
      fireEvent.click(opener());
      expect(field().value).toBe('');
      fireEvent.change(field(), { target: { value: 'Marianne' } });
      show({ restarts: 1, minersFull: true });
      expect(field()).toBeNull();
      show({ restarts: 1 });
      expect(field()).toBeNull();
    });
  });

  it('suggests a name only while it is free, and names the field while typing too', () => {
    const { rerender } = render(<NextBlockCard {...base} mode="idle" onCreateMiner={vi.fn()} participants={[{ name: 'Hal' }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create miner' }));
    const field = screen.getByLabelText('New miner name');
    expect(field.placeholder).toBe('e.g. Mira');
    expect(field.labels[0].classList.contains('card-kit-sr')).toBe(false);
    fireEvent.change(field, { target: { value: 'Q' } });
    rerender(<NextBlockCard {...base} mode="idle" onCreateMiner={vi.fn()} participants={[{ name: 'Hal' }, { name: 'mira' }]} />);
    expect(field.placeholder).toBe('');
    expect(field.value).toBe('Q');
  });

  it('keeps one Create miner in the header across live rounds and repeat gaps', () => {
    const view = props => <NextBlockCard {...base} panorama nextBlock={{ bits: 0x2000ffff, difficulty: 2 }} onCreateMiner={vi.fn()} {...props} />;
    const { rerender } = render(view({}));
    const create = () => screen.getByRole('button', { name: 'Create miner' });
    const button = create();
    expect(button.closest('.next-block-head')).toBeTruthy();
    fireEvent.click(button);
    for (const props of [{ mode: 'mining', race }, { repeating: true, lastRound }, { mode: 'mining', race }, { mode: 'repair' }]) {
      rerender(view(props));
      expect(create()).toBe(button);
      expect(button.disabled).toBe(true);
    }
    rerender(view({ lastRound }));
    expect(create()).toBe(button);
    expect(button.disabled).toBe(false);
    expect(screen.queryByRole('form', { name: 'Create miner' })).toBeNull();
  });

  it('a backed miner is pressed and backing it again clears the backing', () => {
    const onBack = vi.fn();
    render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} backedMiner="Minas" onBack={onBack} />);
    const back = screen.getByRole('button', { name: 'Back Minas' });
    expect(back.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Back Lars' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledWith(null);
  });

  it('difficulty stepper and Auto-mine report their new values', () => {
    const onDifficulty = vi.fn();
    const onAutoMine = vi.fn();
    const { rerender } = render(<NextBlockCard {...base} mode="idle" onDifficulty={onDifficulty} onAutoMine={onAutoMine} />);
    fireEvent.click(screen.getByRole('button', { name: 'Raise difficulty' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lower difficulty' }));
    expect(onDifficulty.mock.calls).toEqual([[3], [1]]);
    const autoMine = screen.getByRole('button', { name: 'Auto-mine' });
    expect(autoMine.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(autoMine);
    expect(onAutoMine).toHaveBeenCalledWith(true);
    for (const difficulty of [5, 9]) {
      rerender(<NextBlockCard {...base} difficulty={difficulty} mode="idle" onDifficulty={onDifficulty} />);
      const raise = screen.getByRole('button', { name: 'Raise difficulty' });
      expect(raise.disabled).toBe(false);
      fireEvent.click(raise);
      expect(onDifficulty).toHaveBeenLastCalledWith(difficulty + 1);
    }
    rerender(<NextBlockCard {...base} difficulty={10} mode="idle" onDifficulty={onDifficulty} />);
    expect(screen.getByRole('button', { name: 'Raise difficulty' }).disabled).toBe(true);
  });

  it('keeps Play and Repeat together, with repeat off by default', () => {
    render(<NextBlockCard {...base} mode="idle" />);
    const controls = screen.getByRole('group', { name: 'Mining controls' });
    expect(within(controls).getByRole('button', { name: 'Mine block' })).toBeTruthy();
    expect(within(controls).getByRole('button', { name: 'Auto-mine' }).getAttribute('aria-pressed')).toBe('false');
  });

  it.each([['fresh', 'Start demo'], ['idle', 'Mine block']])('Auto-mine on in %s is a setting: Play still starts', (mode, label) => {
    const onMine = vi.fn();
    const onStartDemo = vi.fn();
    render(<NextBlockCard {...base} mode={mode} autoMine onMine={onMine} onStartDemo={onStartDemo} />);
    expect(screen.getByRole('button', { name: 'Auto-mine' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(onMine.mock.calls.length + onStartDemo.mock.calls.length).toBe(1);
  });

  it.each([['idle', true], ['mining', false]])('a repeating run in %s stays visibly on and can be paused', (mode, repeating) => {
    const onPause = vi.fn();
    const onAutoMine = vi.fn();
    render(<NextBlockCard {...base} mode={mode} autoMine repeating={repeating} onPause={onPause} onAutoMine={onAutoMine} />);
    const repeat = screen.getByRole('button', { name: 'Auto-mine' });
    expect(repeat.getAttribute('aria-pressed')).toBe('true');
    expect(repeat.textContent).toBe('Auto');
    expect(screen.queryByRole('button', { name: 'Mine block' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(onPause).toHaveBeenCalledTimes(1);
    fireEvent.click(repeat);
    expect(onAutoMine).toHaveBeenCalledWith(false);
  });

  it('preserves keyboard focus when Play becomes Pause and back', () => {
    const { rerender } = render(<NextBlockCard {...base} mode="idle" />);
    const play = screen.getByRole('button', { name: 'Mine block' });
    play.focus();
    rerender(<NextBlockCard {...base} mode="mining" race={race} />);
    expect(screen.getByRole('button', { name: 'Pause' })).toBe(play);
    expect(document.activeElement).toBe(play);
    rerender(<NextBlockCard {...base} mode="idle" />);
    expect(screen.getByRole('button', { name: 'Mine block' })).toBe(play);
    expect(document.activeElement).toBe(play);
  });

  it('holds a delivered peak for one second and settles to the highest newer sample', () => {
    vi.useFakeTimers();
    try {
      const sample = (peakZeros, iterations) => ({ ...race, perMiner: { ...race.perMiner,
        Minas: { hash: 'f'.repeat(64), nonce: iterations, zeros: 0, peakZeros, iterations } } });
      const { rerender } = render(<NextBlockCard {...base} difficulty={4} mode="mining" race={sample(3, 100)} />);
      expect(screen.getByRole('img', { name: 'Minas recent peak 3 of 4 leading zeros' })).toBeTruthy();
      act(() => vi.advanceTimersByTime(600));
      rerender(<NextBlockCard {...base} difficulty={4} mode="mining" race={sample(2, 200)} />);
      expect(screen.getByRole('img', { name: 'Minas recent peak 3 of 4 leading zeros' })).toBeTruthy();
      expect(screen.getByText('Peak 3/4')).toBeTruthy();
      act(() => vi.advanceTimersByTime(400));
      expect(screen.getByRole('img', { name: 'Minas recent peak 2 of 4 leading zeros' })).toBeTruthy();
      expect(screen.getByText('Peak 2/4')).toBeTruthy();
      act(() => vi.advanceTimersByTime(600));
      expect(screen.getByRole('img', { name: 'Minas recent peak 0 of 4 leading zeros' })).toBeTruthy();
    } finally { cleanup(); vi.useRealTimers(); }
  });

  it('mining in slow motion: the header says so and offers Normal speed', () => {
    const onSlowMotion = vi.fn();
    const { rerender } = render(<NextBlockCard {...base} mode="mining" race={race} slowMotion onSlowMotion={onSlowMotion} />);
    expect(card().textContent).toContain('Slow motion · 4 tries/s');
    expect(card().textContent).not.toContain('Mining block #5…');
    fireEvent.click(screen.getByRole('button', { name: 'Normal speed' }));
    expect(onSlowMotion).toHaveBeenCalledWith(false);
    rerender(<NextBlockCard {...base} mode="mining" race={race} onSlowMotion={onSlowMotion} />);
    expect(card().textContent).toContain('Mining block #5…');
    expect(screen.queryByRole('button', { name: 'Normal speed' })).toBeNull();
  });

  it('mining: Play becomes Pause, the live race shows checked hashes and time', () => {
    const onPause = vi.fn();
    render(<NextBlockCard {...base} mode="mining" race={race} backedMiner="Minas" onPause={onPause} />);
    expect(filledPrimaries()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Mine block' })).toBeNull();
    expect(card().textContent).toContain('Mining block #5…');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Raise difficulty' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /^Back / })).toBeNull();
    const text = card().textContent;
    expect(text).toContain('Live round #5');
    expect(text).toContain('nonce 3,218');
    expect(text).toContain('Peak 0/2');
    expect(text).toContain('Peak 1/2');
    expect(text).not.toContain('close');
    expect(text).toContain('backed');
    expect(text).toContain('148 attempts · 3.4\u00a0s of the 10\u00a0s target');
    const minasHash = screen.getByLabelText(/^Current hash 0b7e41c9/);
    expect(minasHash.querySelectorAll('.next-block-hx-c.is-hit')).toHaveLength(1);
    expect(minasHash.textContent).toBe(race.perMiner.Minas.hash);
    expect(minasHash.lastElementChild.textContent).toBe('cafe');
    expect(minasHash.getAttribute('aria-label')).toContain('0b7e41c9…cafe');
    expect(screen.getByRole('img', { name: '3.4 of 10 seconds' })).toBeTruthy();
  });

  it('mining: a found winner reads 2/2 zeros', () => {
    const won = { ...race, winner: 'Minas', perMiner: { ...race.perMiner, Minas: { nonce: 1050, hash: '00aa11bb', zeros: 2, iterations: 80 } } };
    render(<NextBlockCard {...base} mode="mining" race={won} />);
    const lane = document.querySelector('[data-miner="Minas"]');
    expect(lane.classList.contains('is-winner')).toBe(true);
    expect(lane.textContent).toContain('2/2 zeros');
  });

  it('repair: Re-mine block #K is the one primary, Mine is paused while the chain is invalid', () => {
    const onRemine = vi.fn();
    const onMine = vi.fn();
    render(<NextBlockCard {...base} mode="repair" repair={{ next: 3, order: [2, 3, 4] }} onRemine={onRemine} onMine={onMine}
      coach={{ target: 'workbench.remine', label: 'Step 2 · re-mine #3' }} />);
    expect(filledPrimaries()).toHaveLength(1);
    expect(card().textContent).toContain('Paused while the chain is invalid');
    const mine = screen.getByRole('button', { name: 'Mine block' });
    expect(mine.disabled).toBe(true);
    expect(mine.classList.contains('btn-primary')).toBe(false);
    expect(screen.getByRole('button', { name: 'Auto-mine' }).disabled).toBe(true);
    expect(screen.getByLabelText('Re-mine order, 1 of 3 done')).toBeTruthy();
    expect(card().textContent).toContain('Then #4.');
    const remine = screen.getByRole('button', { name: 'Re-mine block #3' });
    const mark = document.querySelector('[data-coach-target="workbench.remine"]');
    expect(mark.classList.contains('is-active')).toBe(true);
    expect(mark.contains(remine)).toBe(true);
    fireEvent.click(remine);
    expect(onRemine).toHaveBeenCalledWith(3);
  });

  it('repair with a forged signature: Undo edit is the one primary, there is no re-mine', () => {
    const onUndo = vi.fn();
    const onRemine = vi.fn();
    render(<NextBlockCard {...base} mode="repair" repair={{ next: 2, order: [2], undoOnly: true, onUndo }} onRemine={onRemine} />);
    expect(filledPrimaries()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Re-mine/ })).toBeNull();
    expect(card().textContent).toContain('no longer matches its signature');
    expect(card().textContent).toContain('Re-mining leaves transactions unchanged');
    // Only Undo helps, so nothing talks about an order or a race to come.
    expect(card().textContent).not.toContain('Each re-mine is a full race');
    expect(screen.queryByLabelText(/^Re-mine order/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo edit in block #2' }));
    expect(onUndo).toHaveBeenCalledWith(2);
    expect(onRemine).not.toHaveBeenCalled();
  });

  it('paused: Mine block #N starts a new search and the paused race stays visible', () => {
    const onMine = vi.fn();
    render(<NextBlockCard {...base} mode="paused" race={race} onMine={onMine} />);
    expect(filledPrimaries()).toHaveLength(1);
    expect(card().textContent).toContain('Paused after 148 attempts · 3.4\u00a0s. Mining again starts a fresh search.');
    fireEvent.click(screen.getByRole('button', { name: 'Mine block' }));
    expect(onMine).toHaveBeenCalledTimes(1);
  });

  it('places coach marks on the mine button, difficulty and the lanes', () => {
    const { rerender } = render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} coach={{ target: 'workbench.mine', label: 'Mine' }} />);
    let mark = document.querySelector('[data-coach-target="workbench.mine"].is-active');
    expect(within(mark).getByRole('button', { name: 'Mine block' })).toBeTruthy();
    rerender(<NextBlockCard {...base} mode="idle" lastRound={lastRound} coach={{ target: 'workbench.difficulty', label: 'Difficulty' }} />);
    mark = document.querySelector('[data-coach-target="workbench.difficulty"].is-active');
    expect(within(mark).getByRole('button', { name: 'Raise difficulty' })).toBeTruthy();
    rerender(<NextBlockCard {...base} mode="idle" lastRound={lastRound} coach={{ target: 'workbench.back-miner', label: 'Step 3 · back Minas' }} />);
    mark = document.querySelector('[data-coach-target="workbench.back-miner"].is-active');
    expect(within(mark).getByRole('button', { name: 'Back Minas' })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('Step 3 · back Minas');
    rerender(<NextBlockCard {...base} mode="mining" race={race} coach={{ target: 'workbench.mine', label: 'Watch the race' }} />);
    const marks = document.querySelectorAll('[data-coach-target="workbench.mine"]');
    expect(marks).toHaveLength(1);
    expect(marks[0].contains(screen.getByRole('button', { name: 'Pause' }))).toBe(false);
    expect(marks[0].textContent).toContain('nonce 3,218');
  });

  it('has exactly one filled primary in every mode', () => {
    for (const mode of ['fresh', 'idle', 'mining', 'repair', 'paused']) {
      render(<NextBlockCard {...base} mode={mode} race={race} lastRound={lastRound} repair={{ next: 2, order: [2, 3] }} />);
      expect(filledPrimaries(), mode).toHaveLength(1);
      cleanup();
    }
  });

  it('shows a free-play suggestion below the race with a quiet button that opens the missions', () => {
    const onOpen = vi.fn();
    const { rerender } = render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} />);
    expect(card().querySelector('.next-block-suggestion')).toBeNull();
    rerender(<NextBlockCard {...base} mode="idle" lastRound={lastRound} suggestion={{ title: 'Send your first coin', onOpen }} />);
    const line = card().querySelector('.next-block-suggestion');
    expect(line.textContent).toContain('Want a goal? Next mission: Send your first coin.');
    // Below the race, never a second filled primary, and it explains itself.
    expect(card().querySelector('.next-block-body').compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filledPrimaries()).toHaveLength(1);
    const open = within(line).getByRole('button', { name: 'Start mission' });
    expect(open.classList.contains('btn-primary')).toBe(false);
    expect(open.getAttribute('data-hint')).toContain('Send your first coin');
    fireEvent.click(open);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('NextBlockCard miner details', () => {
  it.each([
    ['idle', 'Lars: hashpower, attempts and name'],
    ['mining', 'Lars: hashpower and attempts']
  ])('opens the full drawer in one click when %s', (mode, label) => {
    const onOpenMiner = vi.fn();
    const props = { ...base, mode, race, onOpenMiner };
    const { rerender } = render(<NextBlockCard {...props} />);
    const button = screen.getByRole('button', { name: label });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(onOpenMiner).toHaveBeenCalledExactlyOnceWith('Lars');
    rerender(<NextBlockCard {...props} openMinerName="Lars" />);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('slider')).toBeNull();
    rerender(<NextBlockCard {...props} openMinerName="Minas" />);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the attempts of every miner side by side with All streams', async () => {
    const live = { ...race, perMiner: { Lars: { ...race.perMiner.Lars, stream: [{ nonce: 3218, hash: '00ffee', zeros: 2 }] },
      Minas: { ...race.perMiner.Minas, stream: [{ nonce: 1048, hash: 'abcdef', zeros: 0 }] } } };
    render(<NextBlockCard {...base} mode="mining" race={live} onShare={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: 'All streams' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    const wall = await screen.findByLabelText('Attempts of every miner');
    expect(within(wall).getByRole('table', { name: 'Newest attempts of Lars' }).textContent).toContain('00ffee');
    expect(within(wall).getByRole('table', { name: 'Newest attempts of Minas' }).textContent).toContain('abcdef');
    expect(screen.getByRole('button', { name: 'Hide streams' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('offers no details button without a handler', () => {
    const { rerender } = render(<NextBlockCard {...base} mode="mining" race={race} />);
    expect(screen.queryByRole('button', { name: /hashpower and attempts/ })).toBeNull();
    rerender(<NextBlockCard {...base} mode="idle" lastRound={lastRound} />);
    expect(screen.queryByRole('button', { name: /hashpower, attempts and name/ })).toBeNull();
  });
});

describe('NextBlockCard from one search to the next', () => {
  // Every control and line of the card, without what a round counts.
  const shape = () => [...card().querySelectorAll('button, .next-block-summary, .next-block-foot, .next-block-lane')]
    .map(element => `${element.tagName} ${element.className} ${element.tagName === 'BUTTON' ? element.textContent : ''}`);

  it.each([['with details', true], ['without details', false]])('between automatic blocks nothing comes or goes, %s', (_, detailsOpen) => {
    const props = { ...base, panorama: true, detailsOpen, nextBlock: { challenge: false, bits: 0x1f00ffff, difficulty: 2 }, repeating: true, lastRound };
    const { rerender } = render(<NextBlockCard {...props} mode="mining" race={{ ...race, winner: 'Lars' }} />);
    const running = shape();
    rerender(<NextBlockCard {...props} mode="idle" race={{ ...lastRound, targetSeconds: 10, over: true }} />);
    expect(shape()).toEqual(running);
    expect(document.querySelector('[data-round="last"] .next-block-lane.is-winner').dataset.miner).toBe('Lars');
  });

  it('keeps the line under the round, and switches off what needs a search', () => {
    const { rerender } = render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} />);
    const streams = () => screen.getByRole('button', { name: 'All streams' });
    expect(streams().disabled).toBe(true);
    rerender(<NextBlockCard {...base} mode="mining" race={race} />);
    expect(streams().disabled).toBe(false);
  });

  it('leads the keyboard through a repair, from block to block and on to Mine block', () => {
    const repair = next => ({ next, order: [2, 3] });
    const { rerender } = render(<NextBlockCard {...base} mode="repair" repair={repair(2)} />);
    const focused = () => document.activeElement.textContent;
    const remine = screen.getByRole('button', { name: 'Re-mine block #2' });
    remine.focus();
    fireEvent.click(remine);
    rerender(<NextBlockCard {...base} mode="mining" race={race} />);
    expect(focused()).toBe('Pause');
    rerender(<NextBlockCard {...base} mode="repair" repair={repair(3)} />);
    expect(focused()).toBe('Re-mine block #3');
    fireEvent.click(document.activeElement);
    rerender(<NextBlockCard {...base} mode="mining" race={race} />);
    rerender(<NextBlockCard {...base} mode="idle" lastRound={lastRound} />);
    expect(focused()).toBe('Mine block');
  });

  it('does not take the focus from somebody who went on to something else', () => {
    const { rerender } = render(<><NextBlockCard {...base} mode="repair" repair={{ next: 2, order: [2] }} /><input aria-label="Elsewhere" /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Re-mine block #2' }));
    screen.getByRole('textbox').focus();
    rerender(<><NextBlockCard {...base} mode="idle" lastRound={lastRound} /><input aria-label="Elsewhere" /></>);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });
});

describe('NextBlockCard M key', () => {
  it('can disable single-letter mining shortcuts while retaining the button', () => {
    localStorage.setItem('proofofwork-mining-shortcut', '0');
    try {
      const onMine = vi.fn();
      render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} onMine={onMine} />);
      const button = screen.getByRole('button', { name: 'Mine block' });
      expect(button.hasAttribute('aria-keyshortcuts')).toBe(false);
      fireEvent.keyDown(document.body, { key: 'm' });
      expect(onMine).not.toHaveBeenCalled();
      fireEvent.click(button);
      expect(onMine).toHaveBeenCalledTimes(1);
    } finally { localStorage.removeItem('proofofwork-mining-shortcut'); }
  });
  const pressM = (target = document.body, options = {}) => fireEvent.keyDown(target, { key: 'm', ...options });
  it('mines between races, like the button that announces it', () => {
    const onMine = vi.fn();
    render(<NextBlockCard {...base} mode="idle" lastRound={lastRound} onMine={onMine} />);
    expect(screen.getByRole('button', { name: 'Mine block' }).getAttribute('aria-keyshortcuts')).toBe('M');
    pressM();
    pressM(document.body, { key: 'M' });
    expect(onMine).toHaveBeenCalledTimes(2);
  });
  it.each(['top-bar-menu', 'hint-help-banner'])('does nothing behind an open %s', kind => {
    const onMine = vi.fn();
    const card = <NextBlockCard {...base} mode="idle" lastRound={lastRound} onMine={onMine} />;
    const { rerender } = render(<>{card}<aside className={kind}><button type="button">Beside it</button></aside></>);
    pressM(screen.getByRole('button', { name: 'Beside it' }));
    expect(onMine).not.toHaveBeenCalled();
    rerender(card);
    pressM();
    expect(onMine).toHaveBeenCalledTimes(1);
  });
  it('re-mines the next block of a repair', () => {
    const onRemine = vi.fn();
    const onMine = vi.fn();
    render(<NextBlockCard {...base} mode="repair" repair={{ next: 3, order: [2, 3, 4] }} onRemine={onRemine} onMine={onMine} />);
    pressM();
    expect(onRemine).toHaveBeenCalledWith(3);
    expect(onMine).not.toHaveBeenCalled();
  });
  it('does nothing where no button announces it: demo, race, undo-only repair', () => {
    const onMine = vi.fn();
    const onStartDemo = vi.fn();
    const onRemine = vi.fn();
    const { rerender } = render(<NextBlockCard {...base} mode="fresh" index={1} onMine={onMine} onStartDemo={onStartDemo} />);
    pressM();
    rerender(<NextBlockCard {...base} mode="mining" race={race} onMine={onMine} />);
    pressM();
    rerender(<NextBlockCard {...base} mode="idle" repeating onMine={onMine} />);
    pressM();
    rerender(<NextBlockCard {...base} mode="repair" repair={{ next: 2, order: [2], undoOnly: true, onUndo: vi.fn() }} onRemine={onRemine} />);
    pressM();
    expect(onMine).not.toHaveBeenCalled();
    expect(onStartDemo).not.toHaveBeenCalled();
    expect(onRemine).not.toHaveBeenCalled();
  });
  it('stays off while typing, with a modifier, on key repeat and under an open dialog', () => {
    const onMine = vi.fn();
    render(<><input aria-label="Some field" /><NextBlockCard {...base} mode="idle" lastRound={lastRound} onMine={onMine} /></>);
    pressM(screen.getByRole('textbox', { name: 'Some field' }));
    for (const modifier of ['metaKey', 'ctrlKey', 'altKey', 'repeat']) pressM(document.body, { [modifier]: true });
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    pressM();
    dialog.remove();
    expect(onMine).not.toHaveBeenCalled();
    pressM();
    expect(onMine).toHaveBeenCalledTimes(1);
  });
});
