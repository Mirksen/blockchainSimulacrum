// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import './fixtures/patience';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HintLayer } from '../components/HintLayer';
import { StartChoice } from '../components/StartChoice';
import { initialProgress, MISSIONS } from '../lib/missions';
import { setHelpMode } from '../lib/hints/helpMode';

afterEach(cleanup);

const options = () => within(screen.getAllByRole('list')[0]).getAllByRole('button');

describe('StartChoice', () => {
  it('gives each choice its picture and shows an unsealed, idle block for Panorama', async () => {
    render(<StartChoice />);
    const [coin, hash, play] = options();
    expect(coin.querySelector('.start-choice-coins')).toBeTruthy();
    expect(hash.querySelector('.seal-disc')).toBeTruthy();
    await waitFor(() => expect(play.querySelector('.block-assembly .block-lid')).toBeTruthy());
    expect(play.querySelector('.block-stamp, .block-display')).toBeNull();
    expect([...document.querySelectorAll('.start-choice-picture')].every(picture => picture.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('links straight to the fee experiment unless Resume has priority', () => {
    const { rerender } = render(<StartChoice />);
    const fees = () => screen.queryByRole('link', { name: 'Why is my Bitcoin payment still waiting?' });
    expect(fees().getAttribute('href')).toBe('/lessons/fees/');
    expect(fees().getAttribute('data-hint')).toContain('fees experiment');
    rerender(<StartChoice resume="Guess a fingerprint" />);
    expect(fees()).toBeNull();
  });

  it('previews the next open mission and counts only unfinished skips without changing progress', () => {
    const progress = { ...initialProgress(), completed: ['copy-problem', 'send-first-coin'] };
    const { rerender } = render(<StartChoice progress={progress} />);
    expect(options()[2].textContent).toContain('mission 10. Return to 7 skipped missions');
    expect(progress.skipped).toEqual([]);
    rerender(<StartChoice progress={{ ...progress, completed: MISSIONS.map(item => item.id).filter(id => id !== 'copy-problem') }} />);
    expect(options()[2].textContent).toContain('Return to the skipped mission');
    expect(options()[2].textContent).not.toContain('start at');
    rerender(<StartChoice progress={{ ...progress, completed: MISSIONS.map(item => item.id) }} />);
    expect(options()[2].textContent).toContain('You’ve finished the course.');
    expect(options()[2].textContent).not.toContain('skipped');
  });

  it('lists the questions as plain links', () => {
    render(<StartChoice />);
    const questions = within(screen.getByRole('region', { name: 'Try a question without changing your starting point' })).getAllByRole('link');
    expect(questions.map(link => link.getAttribute('href'))).toEqual([
      '#/basics/copy-problem', '#/chain-lab/repair', '#/chain-lab/nodes', '#/chain-lab/confirmations', '/lessons/'
    ]);
  });

  it('explains every choice and question by itself, and explain mode chooses nothing', () => {
    const onChoose = vi.fn(), follow = vi.fn(event => event.preventDefault());
    render(<div onClick={follow}><HintLayer /><StartChoice onChoose={onChoose} /></div>);
    const questions = within(screen.getByRole('region', { name: 'Try a question without changing your starting point' })).getAllByRole('link');
    const all = [...options(), ...questions];
    act(() => setHelpMode(true));
    const texts = all.map(control => {
      fireEvent.keyDown(control, { key: 'Enter' });
      fireEvent.click(control);
      return screen.getByRole('tooltip').querySelector('.hint-layer-text').textContent;
    });
    expect(new Set(texts).size).toBe(8);
    for (const text of texts.slice(0, 3)) expect(text).toMatch(/stay completed.*Change this any time under “Choose a starting point”/);
    for (const text of texts.slice(3, 7)) expect(text).toContain('Your starting point and completed missions stay as they are.');
    expect([onChoose.mock.calls.length, follow.mock.calls.length]).toEqual([0, 0]);
    act(() => setHelpMode(false));
    fireEvent.click(all[2]);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('play');
  });

  it('asks one question with three choices, each with a title and one line', () => {
    render(<StartChoice onChoose={() => {}} />);
    expect(screen.getByRole('region', { name: 'Where do you want to start?' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Where do you want to start?' })).toBeTruthy();
    expect(options().map(button => ['.start-choice-title', '.start-choice-text'].map(part => button.querySelector(part).textContent))).toEqual([
      ['Bitcoin is new to me', 'Start with a coin Alice can copy. In six short scenes, discover how a blockchain keeps track of who spent it. About five minutes.'],
      ['I know what a hash is', 'Know why a small change usually gives a very different hash? Start with the copy problem, use technical terms and skip two hash exercises.'],
      ['Just let me play', 'Play freely in Panorama. Your course starts at mission 9. Return to the first 8 missions via “Choose a starting point”.']
    ]);
    expect(screen.getByText('You can change your choice under “Choose a starting point” in the menu.')).toBeTruthy();
  });

  it('fills only the beginner choice and takes no focus', () => {
    render(<StartChoice onChoose={() => {}} />);
    expect(options().map(button => button.classList.contains('is-primary'))).toEqual([true, false, false]);
    expect(options().every(button => button.type === 'button')).toBe(true);
    expect(document.activeElement).toBe(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves the only primary action to Resume Basics when a scene is available', () => {
    const onResume = vi.fn();
    render(<StartChoice resume="Guess a fingerprint" current="new" onResume={onResume} />);
    const resume = screen.getByRole('button', { name: 'Resume Basics · Guess a fingerprint' });
    expect(screen.getAllByRole('button').filter(button => button.classList.contains('is-primary'))).toEqual([resume]);
    expect(resume.getAttribute('data-hint')).toBeTruthy();
    fireEvent.click(resume);
    expect(onResume).toHaveBeenCalledOnce();
  });

  it.each([
    ['Bitcoin is new to me', 'new'],
    ['I know what a hash is', 'hash'],
    ['Just let me play', 'play']
  ])('"%s" chooses %s', (title, choice) => {
    const onChoose = vi.fn();
    render(<StartChoice onChoose={onChoose} />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${title}`) }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(choice);
  });

  it('marks nothing as current before a first answer', () => {
    render(<StartChoice onChoose={() => {}} />);
    expect(screen.queryByText('current')).toBeNull();
    expect(options().some(button => button.hasAttribute('aria-current'))).toBe(false);
  });

  it('marks the current choice with a word', () => {
    render(<StartChoice current="hash" onChoose={() => {}} />);
    const current = screen.getByRole('button', { name: /^I know what a hash is current/ });
    expect(within(current).getByText('current')).toBeTruthy();
    expect(current.getAttribute('aria-current')).toBe('true');
    expect(screen.getAllByText('current')).toHaveLength(1);
  });

  it('is keyboard operable: every choice is a native button in reading order', () => {
    const onChoose = vi.fn();
    render(<StartChoice onChoose={onChoose} />);
    const [, second] = options();
    second.focus();
    expect(document.activeElement).toBe(second);
    // A native button turns Enter and Space into a click; jsdom only dispatches the click.
    fireEvent.click(document.activeElement);
    expect(onChoose).toHaveBeenCalledWith('hash');
  });
});
