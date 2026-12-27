// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepFocus } from '../lib/keepFocus';

// jsdom lays nothing out: every element that is there counts as visible.
beforeEach(() => { vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue(/** @type {any} */ ([{}])); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const frames = () => act(() => new Promise(resolve => { setTimeout(resolve, 120); }));

function Page({ children }) {
  useEffect(() => keepFocus(), []);
  return <main tabIndex={-1} aria-label="Content">{children}</main>;
}
function Notes() {
  const [notes, setNotes] = useState(['One', 'Two', 'Three']);
  return <ul>{notes.map(note => <li key={note}><button type="button" onClick={() => setNotes(notes.filter(other => other !== note))}>{note}</button></li>)}</ul>;
}
function Once({ then = null }) {
  const [state, setState] = useState('ready');
  return state === 'gone' ? then : <button type="button" disabled={state === 'off'} onClick={() => setState(then === 'off' ? 'off' : 'gone')}>Start</button>;
}
const press = async name => { const button = screen.getByRole('button', { name }); act(() => button.focus()); fireEvent.click(button); await frames(); };

describe('keepFocus', () => {
  it('goes to the control that takes the place of the removed one', async () => {
    render(<Page><button type="button">Before</button><Notes /></Page>);
    await press('Two');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Three' }));
    await press('Three');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'One' }));
  });

  it('goes to the content when nothing is left around it', async () => {
    render(<Page><Once /></Page>);
    await press('Start');
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('does not offer a button that deletes something', async () => {
    render(<Page><div><Once /><button type="button" className="btn-danger">Restart</button></div></Page>);
    await press('Start');
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('leaves the focus alone where a component moves it itself', async () => {
    const Next = () => { useEffect(() => { document.getElementById('heading').focus(); }, []); return <h2 id="heading" tabIndex={-1}>Result</h2>; };
    render(<Page><button type="button">Before</button><Once then={<Next />} /></Page>);
    await press('Start');
    expect(document.activeElement).toBe(screen.getByRole('heading'));
  });

  it('gives a button its focus back that was switched off for a moment', async () => {
    render(<Page><button type="button">Before</button><button type="button">Mine</button></Page>);
    const button = screen.getByRole('button', { name: 'Mine' });
    button.focus();
    button.disabled = true;
    await Promise.resolve();
    button.disabled = false;
    button.blur(); // browsers drop the focus with the next frame, also when the button is back by then
    expect(document.activeElement).toBe(document.body);
    await frames();
    expect(document.activeElement).toBe(button);
  });

  it('does nothing when the visitor had no focus on what goes away', async () => {
    render(<Page><Once /></Page>);
    fireEvent.click(screen.getByRole('button'));
    await frames();
    expect(document.activeElement).toBe(document.body);
  });
});
