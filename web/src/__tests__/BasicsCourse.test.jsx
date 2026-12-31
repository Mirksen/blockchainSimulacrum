// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BasicsCourse } from '../components/basics/BasicsCourse';
import { BASICS_HINTS } from '../lib/hints/basics';
import { PAGE_TEXTS } from '../lib/sealedPages';
import { MISSIONS, activeMission, initialProgress, missionStatus, reduce, textOf } from '../lib/missions';

const digest = text => createHash('sha256').update(text).digest('hex');
const BASICS = MISSIONS.filter(mission => mission.view === 'basics').map(mission => mission.id);
const ORIGINAL = 'Alice pays Bob 10';

// Progress whose active mission is `id`: every Basics mission before it completed.
const progressAt = id => ({ ...initialProgress(), completed: BASICS.slice(0, BASICS.indexOf(id)) });
const allBasicsDone = () => ({ ...initialProgress(), completed: [...BASICS] });

// Holds progress like the shell does: every lesson event goes through missions.reduce.
function renderCourse({ progress = initialProgress(), tone = 'plain', coach = null, ...props } = {}) {
  const events = [];
  const state = { progress };
  function Harness() {
    const [current, setCurrent] = useState(progress);
    useEffect(() => { state.progress = current; }, [current]);
    const next = activeMission(current);
    return <BasicsCourse nextMission={next} destination={next?.view === 'hash-lab' ? 'Hash lab' : 'Basics'} progress={current} tone={tone} coach={coach} onContinue={props.onContinue}
      onLessonEvent={event => { events.push(event); setCurrent(previous => reduce(previous, event)); }} />;
  }
  const view = render(<Harness />);
  return { ...view, events, state };
}

const click = name => fireEvent.click(screen.getByRole('button', { name }));
const heading = () => screen.getByRole('heading', { level: 2 }).textContent;
const filled = () => [...document.querySelectorAll('.btn-emphasized')];

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('BasicsCourse host', () => {
  it('lists the six scenes with status words and opens the active Basics scene', () => {
    renderCourse({ progress: progressAt('see-a-fingerprint') });
    const nav = screen.getByRole('navigation', { name: 'Basics scenes' });
    const steps = within(nav).getAllByRole('button', { name: /^Scene / });
    expect(steps).toHaveLength(6);
    expect(steps.map(step => step.textContent)).toEqual([
      '✓ The copy problem', '2 Take a fingerprint', '3 One letter, everything changes',
      '4 Guess a fingerprint', '5 Why would anyone guess?', '6 Sealed pages'
    ]);
    const names = ['Scene 1: The copy problem, done', 'Scene 2: Take a fingerprint, now', 'Scene 3: One letter, everything changes, later',
      'Scene 4: Guess a fingerprint, later', 'Scene 5: Why would anyone guess?, later', 'Scene 6: Sealed pages, later'];
    names.forEach((name, at) => expect(within(nav).getByRole('button', { name })).toBe(steps[at]));
    expect(heading()).toBe('Take a fingerprint');
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    expect(screen.getByText('A hash is a fingerprint of data. Type anything and watch.')).toBeTruthy();
    fireEvent.click(steps[4]);
    expect(steps.map(step => step.getAttribute('aria-current'))).toEqual([null, null, null, null, 'step', null]);
    // The mission's scene stays marked while another one is open.
    expect(steps[1].classList.contains('is-now')).toBe(true);
  });

  it('opens the first scene when the active mission is outside Basics and marks skipped scenes', () => {
    renderCourse({ progress: { ...initialProgress(), skipped: [...BASICS] } });
    expect(heading()).toBe('The copy problem');
    const nav = screen.getByRole('navigation', { name: 'Basics scenes' });
    expect(within(nav).getAllByRole('button', { name: /^Scene / }).every(step => step.getAttribute('aria-label').endsWith(', skipped'))).toBe(true);
    expect(within(nav).getByRole('button', { name: 'Scene 3: One letter, everything changes, skipped' })).toBeTruthy();
  });

  it('opens any scene from the stepper and never switches scenes by itself', () => {
    const { events } = renderCourse();
    click(/Scene 6: Sealed pages/);
    expect(heading()).toBe('Sealed pages');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
    click(/Scene 1: The copy problem/);
    click('Send photo to Bob');
    click('Send coin to Bob');
    click('Send same coin to Carol');
    fireEvent.click(screen.getByRole('switch', { name: 'Shared list' }));
    click('Send coin to Bob');
    click('Send same coin to Carol');
    expect(events.at(-1)).toEqual({ type: 'copy_tried', kind: 'rejected' });
    // Mission 2 is now active, but the course stays on the finished scene.
    expect(heading()).toBe('The copy problem');
    expect(screen.getByRole('heading', { name: 'What you learned' })).toBeTruthy();
  });

  it('uses the tone for ledes and results', () => {
    renderCourse({ progress: allBasicsDone(), tone: 'technical' });
    expect(screen.getByText('Sending digital data creates a copy. How can a digital coin change hands without being spent twice?')).toBeTruthy();
    expect(screen.getByText(/Without a shared, ordered ledger the same coin can be spent twice/)).toBeTruthy();
  });

  it('walks from scene to scene, then the Bridge, then leaves with onContinue', () => {
    const onContinue = vi.fn();
    renderCourse({ progress: allBasicsDone(), onContinue });
    const titles = MISSIONS.filter(mission => mission.view === 'basics').map(mission => textOf(mission.title, 'plain'));
    for (const [at, title] of titles.entries()) {
      const way = titles[at + 1] ? `Next: ${titles[at + 1]}` : 'See the recap';
      expect(heading()).toBe(title);
      expect(screen.getByRole('heading', { name: 'What you learned' })).toBeTruthy();
      expect(filled().map(button => button.textContent)).toEqual([way]);
      click(way);
    }
    expect(heading()).toBe("Your words, Bitcoin's words");
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
    const rows = screen.getAllByRole('row').slice(1).map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent));
    expect(rows).toEqual([['Shared list, notebook', 'Blockchain'], ['Page', 'Block'], ['Fingerprint', 'Hash'], ['Seal', 'Block hash'],
      ['Lucky number', 'Nonce'], ['The draw', 'Mining'], ['Postage', 'Work'], ['Winning number', 'Proof of work'],
      ['Guessing: 3 zeros', 'Difficulty'], ['Writer', 'Miner']]);
    expect(screen.getByText(/short summary \(the header\).*change the nonce.*one more zero/)).toBeTruthy();
    expect(onContinue).not.toHaveBeenCalled();
    click('Next: Hash lab');
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('resets a scene with lesson_reset', () => {
    const { events, state } = renderCourse();
    click('Send photo to Bob');
    expect(state.progress.step).toBe(1);
    click('Reset scene');
    expect(events.at(-1)).toEqual({ type: 'lesson_reset' });
    expect(state.progress.step).toBe(0);
    expect(screen.getByRole('button', { name: 'Send photo to Bob' }).disabled).toBe(false);
    // The top bar leads back to Panorama; the course has no second way out.
    expect(screen.queryByRole('button', { name: 'Back to Panorama' })).toBeNull();
  });

  it('works for free viewing without onLessonEvent', () => {
    render(<BasicsCourse progress={initialProgress()} tone="plain" coach={null} />);
    click('Send photo to Bob');
    click('Reset scene');
    click(/Scene 4: Guess a fingerprint/);
    fireEvent.change(screen.getByLabelText('Your text'), { target: { value: 'Learner A' } });
    click('Roll');
    expect(screen.getByText('Rolls: 1 · 16 on average')).toBeTruthy();
  });

  it('shows the coach mark of the active step', () => {
    renderCourse({ coach: { mission: 'copy-problem', view: 'basics', target: 'basics.copy-photo', label: 'Step 1 · send the photo' } });
    expect(screen.getByRole('note').textContent).toBe('Step 1 · send the photo');
    expect(document.querySelector('[data-coach-target="basics.copy-photo"]').classList.contains('is-active')).toBe(true);
  });
});

describe('Basics scenes complete their missions', () => {
  it('1 the copy problem: photo, double spend, rejection by the shared list', () => {
    const { events, state } = renderCourse();
    const people = within(screen.getByRole('list', { name: 'People' })).getAllByRole('listitem');
    const routes = () => people.slice(1).map(person => person.querySelector('[data-transfer]').dataset.transfer);
    expect(routes()).toEqual(['empty', 'empty']);
    expect(filled().map(button => button.textContent)).toEqual(['Send photo to Bob']);
    click('Send photo to Bob');
    expect(routes()).toEqual(['received', 'empty']);
    expect(screen.getByText('Bob got a copy. Alice still has hers.')).toBeTruthy();
    expect(screen.getAllByText('Holds: Photo, Coin')).toHaveLength(1);
    expect(screen.getByText('Holds: Photo')).toBeTruthy();
    click('Send coin to Bob');
    expect(filled().map(button => button.textContent)).toEqual(['Send same coin to Carol']);
    click('Send same coin to Carol');
    expect(screen.getByText('Bob and Carol both got a copy, and Alice still has hers. The same coin was spent twice.')).toBeTruthy();
    expect(screen.getByText('Spent twice')).toBeTruthy();
    expect(screen.getAllByText('Holds: Photo, Coin')).toHaveLength(2);
    // The holdings are drawn as chips: one coin became three.
    const chips = kind => document.querySelectorAll(`.basics-person .basics-chip.is-${kind}`);
    expect(chips('coin')).toHaveLength(3);
    expect(chips('photo')).toHaveLength(2);
    expect(routes()).toEqual(['received', 'received']);
    expect([...document.querySelectorAll('.basics-person .basics-chips')].every(row => row.getAttribute('aria-hidden') === 'true')).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Shared list' }));
    expect(screen.getByRole('heading', { name: 'Shared list: who paid whom' })).toBeTruthy();
    expect(routes()).toEqual(['received', 'empty']);
    expect(screen.getByText('Holds: Photo')).toBeTruthy();
    expect(chips('coin')).toHaveLength(1);
    click('Send coin to Bob');
    expect(screen.getByText('Alice → Bob · 1 coin')).toBeTruthy();
    expect(chips('coin')).toHaveLength(1);
    click('Send same coin to Carol');
    expect(screen.getByText('Rejected: the list says Alice already paid this coin to Bob.')).toBeTruthy();
    expect(screen.getByText('Spent once')).toBeTruthy();
    expect(routes()).toEqual(['received', 'blocked']);
    expect(within(people[1]).getByText('Holds: Photo, Coin')).toBeTruthy();
    expect(within(people[2]).getByText('Holds nothing')).toBeTruthy();
    expect(screen.getByText('The list is a shared record, called a ledger. Here everyone sees it instantly.')).toBeTruthy();
    expect(events).toEqual([
      { type: 'copy_tried', kind: 'photo' }, { type: 'copy_tried', kind: 'double-spend' }, { type: 'copy_tried', kind: 'rejected' }
    ]);
    expect(missionStatus(state.progress, 'copy-problem')).toBe('done');
    expect(filled().map(button => button.textContent)).toEqual(['Next: Take a fingerprint']);
  });

  it('recovers when the learner pays both people and flips the list before sending the photo', () => {
    const { state } = renderCourse({ progress: progressAt('copy-problem'), coach: { target: 'basics.copy-photo' } });
    click('Send coin to Bob');
    click('Send same coin to Carol');
    fireEvent.click(screen.getByRole('switch', { name: 'Shared list' }));
    click('Send photo to Bob');
    expect(screen.getByRole('switch', { name: 'Shared list' }).checked).toBe(false);
    expect(screen.getByText(/coin example is ready again/)).toBeTruthy();
    click('Send coin to Bob');
    click('Send same coin to Carol');
    expect(state.progress.step).toBe(2);
  });

  it('2 take a fingerprint: type, change, type the first text again', () => {
    const { events, state } = renderCourse({ progress: progressAt('see-a-fingerprint') });
    const input = screen.getByLabelText('Your text');
    // The scene opens with an example, so its fingerprint is there from the start.
    expect(input.value).toBe('Hello');
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Use this text' }).disabled).toBe(true);
    for (const value of ['H', 'He', 'Hel', 'Hell', 'Hello']) fireEvent.change(input, { target: { value } });
    expect(events).toEqual([]);
    click('Use this text');
    expect(screen.getByRole('img', { name: `Fingerprint (SHA-256 hash): ${digest('Hello')}` })).toBeTruthy();
    expect(screen.getAllByRole('img', { name: `Drawn fingerprint of the hash starting ${digest('Hello').slice(0, 8)}` })).toHaveLength(2);
    expect(screen.getByText('Your first fingerprint')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'Hello!' } });
    expect(screen.queryByText('Same text, same fingerprint.')).toBeNull();
    expect(screen.getByText('Different fingerprint')).toBeTruthy();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: 'Hello' } });
    expect(screen.getByText('Same text, same fingerprint.')).toBeTruthy();
    expect(screen.getByText('Same fingerprint')).toBeTruthy();
    expect(screen.getByText('Always 64 characters, for one letter or a whole book.')).toBeTruthy();
    expect(events).toEqual([
      { type: 'fingerprint_made', baseline: true, hash: digest('Hello') },
      { type: 'fingerprint_made', hash: digest('Hello!') },
      { type: 'fingerprint_made', hash: digest('Hello') }
    ]);
    expect(missionStatus(state.progress, 'see-a-fingerprint')).toBe('done');
  });

  it('counts only single edits to the original and ignores repeated variants', () => {
    const { events, state } = renderCourse({ progress: progressAt('change-one-letter') });
    const input = screen.getByLabelText('Your copy · change one character here');
    expect(screen.queryByText('Restore original')).toBeNull();
    const edit = value => fireEvent.change(input, { target: { value } });
    for (const suffix of ['1', '12', '123', '1234']) edit(ORIGINAL + suffix);
    expect(events).toHaveLength(1);
    expect(screen.getByText(/Only one change counts/)).toBeTruthy();
    click('Restore original');
    expect(input.value).toBe(ORIGINAL);
    for (const value of [ORIGINAL + '1', ORIGINAL.slice(1), ORIGINAL + '🌱']) edit(value);
    expect(state.progress.step).toBe(1);
    edit(ORIGINAL.replace('pays', 'pads'));
    expect(missionStatus(state.progress, 'change-one-letter')).toBe('done');
  });

  it('3 one letter: counts differing characters and remembers the lowest', () => {
    const { events, state } = renderCourse({ progress: progressAt('change-one-letter') });
    expect(screen.getByLabelText('Original text · read only').readOnly).toBe(true);
    const input = screen.getByLabelText('Your copy · change one character here');
    expect(input.value).toBe(ORIGINAL);
    expect(document.querySelector('.basics-compare-count').textContent).toBe('0 of 64 characters differ (underlined)');
    const texts = ['Alice pays Bob 11', 'Alice pays Bob 12', 'Alice pays Bob 13', 'Alice pays Bob 14'];
    const differ = text => [...digest(text)].filter((character, index) => character !== digest(ORIGINAL)[index]).length;
    for (const text of texts) fireEvent.change(input, { target: { value: text } });
    const counts = texts.map(differ);
    expect(document.querySelector('.basics-count').textContent).toBe(`${counts.at(-1)} of 64 characters differ (underlined)`);
    expect(screen.getByText(`Lowest so far: ${Math.min(...counts)} of 64`)).toBeTruthy();
    expect(document.querySelectorAll('.basics-hash-grid .is-changed')).toHaveLength(counts.at(-1) * 2);
    expect(events).toEqual(texts.map(text => ({ type: 'fingerprints_compared', changed: differ(text), left: digest(ORIGINAL), right: digest(text) })));
    expect(missionStatus(state.progress, 'change-one-letter')).toBe('done');
  });

  it('4 guess a fingerprint: rolls until a later roll starts with 0', () => {
    const { events, state } = renderCourse({ progress: progressAt('change-fingerprint') });
    const input = screen.getByLabelText('Your text');
    expect(input.placeholder).toBe('e.g. Hello');
    expect(BASICS_HINTS['basics.guess.input'].text).toContain('Hello 1, Hello 2, Hello 3');
    expect(BASICS_HINTS['basics.guess.input'].text).not.toMatch(/your name/i);
    expect(screen.getByRole('button', { name: 'Roll' }).disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'Learner A' } });
    expect(screen.getByRole('img', { name: `Die shows ${digest('Learner A')[0]}` })).toBeTruthy();
    // SHA-256 of "Learner A 3" is the first of these rolls to start with 0.
    for (let roll = 0; roll < 3; roll++) click('Roll');
    expect(input.value).toBe('Learner A 3');
    expect(digest('Learner A 3').startsWith('0')).toBe(true);
    expect(screen.getByText('Rolls: 3 · 16 on average')).toBeTruthy();
    expect(screen.getByText('“Learner A 3” is a hit after 3 rolls. Watch the first character as you edit.')).toBeTruthy();
    expect(screen.getByText('Your first proof')).toBeTruthy();
    expect(document.querySelector('.basics-proof').textContent).toContain('The changing number is called a nonce. Computers that search for valid block hashes are called miners.');
    expect(events).toEqual([{ type: 'manual_hash_found', hash: digest('Learner A 3') }]);
    expect(missionStatus(state.progress, 'change-fingerprint')).toBe('done');
    fireEvent.change(input, { target: { value: 'Learner A' } });
    expect(screen.getByText('No hit')).toBeTruthy();
    expect(screen.getByText(`The hash now starts with “${digest('Learner A')[0]}”. Your first hit for “Learner A 3” is below for comparison.`)).toBeTruthy();
    fireEvent.change(input, { target: { value: 'Learner A 3' } });
    expect(screen.getByText('Back to “Learner A 3”, back to the same zero. The same input gives the same hash.')).toBeTruthy();
    expect(missionStatus(state.progress, 'change-fingerprint')).toBe('done');
    // Further rolls never report a second find.
    click('Roll');
    expect(events).toHaveLength(1);
  });

  it('4 guess a fingerprint: a text that already starts with 0 is luck, not a find', () => {
    const { events, state } = renderCourse({ progress: progressAt('change-fingerprint') });
    const input = screen.getByLabelText('Your text');
    fireEvent.change(input, { target: { value: 'Learner' } });
    expect(digest('Learner').startsWith('0815')).toBe(true);
    expect(screen.getByText('Lucky roll: 1 in 16 texts starts with 0. Roll again and find another one.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Die shows 0' })).toBeTruthy();
    expect(events).toEqual([]);
    expect(screen.queryByText('Your first proof')).toBeNull();
    let rolls = 0;
    let text;
    do { click('Roll'); rolls++; text = input.value; } while (!digest(text).startsWith('0'));
    expect(text).toBe(`Learner ${rolls}`);
    expect(screen.getByText(`“${text}” is a hit after ${rolls} rolls. Watch the first character as you edit.`)).toBeTruthy();
    expect(events).toEqual([{ type: 'manual_hash_found', hash: digest(text) }]);
    expect(missionStatus(state.progress, 'change-fingerprint')).toBe('done');
  });

  it('4 guess a fingerprint: rolls automatically for 00 after the find', async () => {
    renderCourse({ progress: progressAt('change-fingerprint') });
    fireEvent.change(screen.getByLabelText('Your text'), { target: { value: 'Learner A' } });
    for (let roll = 0; roll < 3; roll++) click('Roll');
    const automatic = screen.getByRole('button', { name: 'Roll automatically for 00' });
    expect(automatic.className).toContain('btn-default');
    fireEvent.click(automatic);
    await waitFor(() => expect(screen.getByText(/^Found 00 after [\d,]+ attempts · 256 on average\.$/)).toBeTruthy(), { timeout: 30000 });
    const value = screen.getByLabelText('Your text').value;
    expect(value).toMatch(/^Learner A \d+$/);
    expect(digest(value).startsWith('00')).toBe(true);
    fireEvent.change(screen.getByLabelText('Your text'), { target: { value: 'Learner A' } });
    expect(screen.queryByText(/^Found 00 after/)).toBeNull();
    expect(screen.getByText('No hit')).toBeTruthy();
    expect(document.querySelector('.basics-proof pre').textContent).toBe('Learner A 3');
  });

  it('5 why guess: three draws, each won by the first fingerprint starting with 00', () => {
    const { events, state } = renderCourse({ progress: progressAt('why-guess') });
    expect(screen.getByText('Page 1: Alice pays Bob 10')).toBeTruthy();
    const writers = ['Hal', 'Dorian', 'Laszlo'];
    const expected = [1, 2, 3].map(page => {
      const order = writers.map((_, index) => writers[(index + page - 1) % 3]);
      for (let counter = 0, rolls = 0; ; counter++) {
        for (const writer of order) {
          rolls++;
          if (digest(`Page ${page}: ${PAGE_TEXTS[page - 1]} · ${writer} · ${counter}`).startsWith('00')) return { winner: writer, rolls };
        }
      }
    });
    expected.forEach(({ winner, rolls }, index) => {
      click('Run the draw');
      expect(screen.getByText(`${winner} wins page ${index + 1} after ${rolls} rolls in total and writes it. Reward: 1 new coin.`)).toBeTruthy();
      // The page just won stays in view until the next draw.
      expect(screen.getByText(`Page ${index + 1}: ${PAGE_TEXTS[index]}`)).toBeTruthy();
    });
    expect(events).toEqual(expected.map(draw => ({ type: 'draw_finished', ...draw })));
    const postage = expected.reduce((sum, draw) => sum + draw.rolls, 0);
    expect(document.querySelector('.basics-count').textContent).toBe(`Postage paid: ${postage} rolls in total`);
    const wins = writers.map(writer => expected.filter(draw => draw.winner === writer).length);
    expect([...document.querySelectorAll('.basics-writer-wins')].map(node => node.textContent)).toEqual(wins.map(count => `Wins: ${count}`));
    expect(missionStatus(state.progress, 'why-guess')).toBe('done');
  });

  it('5 why guess: plays the draw back over time unless reduced motion is requested', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const { events } = renderCourse({ progress: progressAt('why-guess') });
    click('Run the draw');
    expect(screen.getByText('Choosing a writer for page 1…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run the draw' }).disabled).toBe(true);
    expect(events).toEqual([]);
    act(() => { vi.advanceTimersByTime(3500); });
    expect(events).toHaveLength(1);
    expect(screen.getByText(/wins page 1 after \d+ rolls in total and writes it\. Reward: 1 new coin\./)).toBeTruthy();
  });

  it('6 sealed pages: break, repair without and with guessing', () => {
    const { events, state } = renderCourse({ progress: progressAt('sealed-pages') });
    expect(screen.getAllByText('Seal fits')).toHaveLength(3);
    // Each seal goes into the next page; the tie is stated in words on pages 2 and 3.
    const ties = () => [...document.querySelectorAll('.basics-tie')].map(node => node.textContent);
    expect(ties()).toEqual(['Matches the seal of page 1', 'Matches the seal of page 2']);
    fireEvent.change(screen.getByLabelText('Page 1 text'), { target: { value: 'Alice pays Bob 100' } });
    expect(screen.getAllByText('Seal no longer fits')).toHaveLength(1);
    expect(screen.getByText('Notebook broken')).toBeTruthy();
    // Page 2 still stores page 1's stored seal; it is page 1's text that no longer fits.
    expect(ties()).toEqual(['Matches the seal of page 1', 'Matches the seal of page 2']);
    expect(screen.getAllByText('Earlier page broken')).toHaveLength(2);
    expect(events.at(-1)).toEqual({
      type: 'seals_checked', valid: false, edited: true, page: 1, zeros: 0, pageOneBroken: true
    });
    click('Re-seal');
    expect(events.at(-1)).toEqual({
      type: 'seals_repaired', zeros: 0, hashes: 3, valid: true, pageOneWasBroken: true
    });
    expect(screen.getAllByText('Re-sealed')).toHaveLength(3);
    expect(screen.getByText('Re-sealed: 3 tries in total (1 + 1 + 1). Your copy fits again, but everyone else still has the original.')).toBeTruthy();
    // A forged notebook is never called valid; Bitcoin's answer stands under the stage.
    expect(screen.queryByText('Notebook valid')).toBeNull();
    expect(screen.getByText('Fits only in your copy')).toBeTruthy();
    const answer = screen.getByRole('region', { name: 'Would Bitcoin accept this?' });
    expect(answer.textContent).toContain('Alice pays Bob 100');
    expect(answer.textContent).toMatch(/Everyone else’s copyAlice pays Bob 10[^0]/);
    expect(answer.textContent).toContain('checks it for itself and stays with the valid chain that holds the most work');
    expect(answer.textContent).toContain('Only a forger would re-seal them: the changed page and every later one');
    expect(answer.compareDocumentPosition(screen.getByLabelText('Page 1 text')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: '3 zeros' }));
    expect(screen.queryByRole('region', { name: 'Would Bitcoin accept this?' })).toBeNull();
    expect(screen.getAllByText('Seal fits')).toHaveLength(3);
    expect(screen.getByLabelText('Page 1 text').value).toBe(ORIGINAL);
    fireEvent.change(screen.getByLabelText('Page 1 text'), { target: { value: 'Alice pays Bob 100' } });
    expect(events.at(-1)).toMatchObject({ type: 'seals_checked', page: 1, zeros: 3, pageOneBroken: true });
    click('Re-seal');
    const repaired = events.at(-1);
    expect(repaired).toMatchObject({ type: 'seals_repaired', zeros: 3, valid: true, pageOneWasBroken: true });
    expect(repaired.hashes).toBeGreaterThan(3);
    expect(screen.getByText(`Guessing off: re-sealed in 3 tries. With guessing: ${repaired.hashes.toLocaleString('en-US')} tries.`)).toBeTruthy();
    const seals = [...document.querySelectorAll('.basics-seal')].filter(row => row.querySelector('dt').textContent === 'Seal');
    expect(seals).toHaveLength(3);
    expect(seals.every(row => row.querySelector('code').title.startsWith('000'))).toBe(true);
    expect(missionStatus(state.progress, 'sealed-pages')).toBe('done');
    expect(state.progress.completed).toEqual(BASICS);
  });
});

describe('Basics in free play', () => {
  const free = (scene, props = {}) => render(<BasicsCourse scene={scene} progress={initialProgress()} onSceneChange={() => {}} {...props} />);
  const rings = () => [...document.querySelectorAll('.coach-mark.is-active')].map(node => node.dataset.coachTarget);
  const step = number => screen.getByText(`Step ${number} of 3`);

  it('describes practice before each scene and gives storage problems priority', () => {
    const view = free('copy-problem');
    const description = () => view.container.querySelector('.basics').getAttribute('aria-describedby')
      ?.split(' ').map(id => document.getElementById(id).textContent).join(' ');
    for (const scene of BASICS) {
      view.rerender(<BasicsCourse scene={scene} progress={initialProgress()} />);
      expect(description()).toMatch(/^Free practice.*This exercise is not saved\. Open Missions/);
    }
    view.rerender(<BasicsCourse scene="copy-problem" progress={initialProgress()} saved={false} />);
    expect(description()).toContain('Only for this visit. Your browser couldn’t save mission progress.');
    expect(description()).not.toContain('Open Missions');
    view.rerender(<BasicsCourse scene="copy-problem" progress={initialProgress()} onLessonEvent={vi.fn()} />);
    expect(description()).toBeUndefined();
    expect(screen.queryByText('Free practice')).toBeNull();
  });

  it('only suggests a block a free visitor can open and follows the current course destination', () => {
    const view = free('bridge', { welcomePending: true });
    expect(screen.getByText(/Close the welcome first/).textContent).toContain('Open the first block, number 0.');
    expect(screen.getByRole('button', { name: 'Next: Panorama' })).toBeTruthy();
    expect(screen.queryByText(/one more zero/)).toBeNull();
    view.rerender(<BasicsCourse scene="bridge" block={140} />);
    expect(screen.getByText(/Open block 140/).textContent).not.toContain('welcome');
    const mission = MISSIONS.find(item => item.id === 'send-first-coin');
    view.rerender(<BasicsCourse scene="bridge" nextMission={mission} onLessonEvent={vi.fn()} />);
    expect(screen.getByText(`Continue with “${textOf(mission.title, 'plain')}”.`)).toBeTruthy();
    expect(screen.queryByText(/Open block/)).toBeNull();
  });

  it('says which step is next, then lights the way on as the only filled action', () => {
    const onSceneChange = vi.fn();
    free('copy-problem', { onSceneChange });
    expect(step(1)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip scene' }).classList.contains('btn-emphasized')).toBe(false);
    click('Send photo to Bob');
    expect(step(2)).toBeTruthy();
    click('Send coin to Bob');
    click('Send same coin to Carol');
    expect(step(3)).toBeTruthy();
    expect(rings()).toEqual(['basics.copy-list']);
    fireEvent.click(screen.getByRole('switch', { name: 'Shared list' }));
    click('Send coin to Bob');
    click('Send same coin to Carol');
    expect(rings()).toEqual([]);
    const result = screen.getByRole('region', { name: 'What you learned' });
    expect(result.classList.contains('is-arriving')).toBe(true);
    expect(filled().map(button => button.textContent)).toEqual(['Next: Take a fingerprint']);
    expect(screen.getByRole('button', { name: 'Scene 1: The copy problem, done' })).toBeTruthy();
    click('Next: Take a fingerprint');
    expect(onSceneChange).toHaveBeenCalledWith('see-a-fingerprint');
  });

  it('keeps a finished scene finished without lighting it up again, and starts an unfinished one over', () => {
    const view = free('copy-problem');
    const show = scene => view.rerender(<BasicsCourse scene={scene} progress={initialProgress()} onSceneChange={() => {}} />);
    click('Send photo to Bob');
    click('Reset scene');
    expect(step(1)).toBeTruthy();
    click('Send photo to Bob');
    click('Send coin to Bob');
    click('Send same coin to Carol');
    fireEvent.click(screen.getByRole('switch', { name: 'Shared list' }));
    click('Send coin to Bob');
    click('Send same coin to Carol');
    show('see-a-fingerprint');
    expect(screen.getByRole('button', { name: 'Scene 2: Take a fingerprint, now' })).toBeTruthy();
    show('copy-problem');
    expect(screen.getByRole('region', { name: 'What you learned' }).classList.contains('is-arriving')).toBe(false);
  });

  it('points at Guessing, then at page 1, and quiets Re-seal once the seals fit', () => {
    free('sealed-pages');
    const edit = value => fireEvent.change(screen.getByLabelText('Page 1 text'), { target: { value } });
    expect(rings()).toEqual(['basics.page-1']);
    edit('Alice pays Bob 100');
    expect(filled().map(button => button.textContent)).toEqual(['Re-seal']);
    click('Re-seal');
    expect(filled()).toEqual([]);
    expect(rings()).toEqual(['basics.guessing']);
    fireEvent.click(screen.getByRole('radio', { name: '3 zeros' }));
    expect(rings()).toEqual(['basics.page-1']);
    edit('Alice pays Bob 100');
    click('Re-seal');
    expect(filled().map(button => button.textContent)).toEqual(['See the recap']);
    // Bitcoin's answer stays while the text is edited again; the original text brings everyone back together.
    edit(ORIGINAL);
    expect(screen.getByRole('region', { name: 'Would Bitcoin accept this?' })).toBeTruthy();
    click('Re-seal');
    expect(screen.queryByRole('region', { name: 'Would Bitcoin accept this?' })).toBeNull();
    expect(screen.getByText('Notebook valid')).toBeTruthy();
    expect(screen.getByText(/Your copy matches everyone else’s again\.$/)).toBeTruthy();
  });

  it('jumps to the open question of a guided scene', () => {
    render(<>
      <BasicsCourse scene="copy-problem" progress={{ ...initialProgress(), review: 'copy-problem' }} onSceneChange={() => {}} onLessonEvent={() => {}} />
      <div className="mission-question"><button type="button">Hidden copy</button></div>
      <div className="mission-question"><button type="button">First answer</button></div>
    </>);
    Object.defineProperty(screen.getByRole('button', { name: 'First answer' }), 'offsetWidth', { value: 120 });
    expect(filled().map(button => button.textContent)).toEqual(['Answer the question']);
    click('Answer the question');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First answer' }));
  });
});
