import { Component, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { t } from '../../i18n.js';
import { media } from '../../hooks/media';
import { onResize } from '../../lib/onResize';
import { eventNote } from './eventNote';
import './ChangeNotes.css';

/* ---------- what changed: 30 seconds per note, paused while reading ---------- */

function ChainEventNote({ note, onDismiss }) {
  const remaining = useRef(30_000);
  const dismiss = useRef(onDismiss);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  const paused = hovered || focused;
  useEffect(() => {
    if (paused) return undefined;
    const started = Date.now();
    const timer = setTimeout(() => dismiss.current?.(note.key), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - started));
    };
  }, [paused, note.key]);

  return (
    <div className={`kf-note is-${note.kind}${note.motion ? ' is-live' : ''}`} role="status"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <span className="kf-note-icon" aria-hidden="true">
        {note.kind === 'halving' ? <span className="kf-coin"><i /><i /></span> : <span className="kf-arrow">{note.icon}</span>}
        <span className="kf-sparks">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</span>
      </span>
      <span className="kf-note-body">
        {note.change?.kind === 'difficulty' && note.change.from !== note.change.to && <span className="kf-zero-change" aria-hidden="true">
          <span>{'0'.repeat(Math.min(note.change.from, note.change.to))}</span>
          <b className={note.kind === 'down' ? 'is-removed' : ''}>0</b>
        </span>}
        <b>{note.title}</b> {note.lead}
        <span className="kf-note-text">{note.text}</span>
      </span>
      {onDismiss && <button type="button" className="kf-note-ok" onClick={() => onDismiss(note.key)}>{t('Got it')}</button>}
    </div>
  );
}

export function ChainEventNotes({ notes = [], onDismiss }) {
  if (!notes.length) return null;
  return (
    <div className="kf-notes">
      {notes.map(note => <ChainEventNote key={note.key} note={note} onDismiss={onDismiss} />)}
    </div>
  );
}

/** On an upright phone the race is at the lower edge in either view. */
const UPRIGHT = media('(max-width: 767.98px) and (orientation: portrait)');

/** In Step by step: does the race stand across the whole page, and not in a column beside Mempool? */
const isAcross = () => {
  const [race, mempool] = ['.wb-next', '.wb-mempool'].map(card => document.querySelector(`.is-stepped > ${card}`)?.getBoundingClientRect());
  return !!race && !!mempool && mempool.left < race.right;
};
const onDesk = (/** @type {() => void} */ notify) => onResize(document.querySelectorAll('.wb-grid'), notify);

/**
 * Whoever is about to press Pause finds it where it was: the page scrolls by the height that comes or goes.
 * It counts from where the page stood before the change, and only a class sees that. Afterwards the browser
 * may have moved the page already: a shorter page ends earlier, and some correct the position by themselves.
 * `apart`: do the notes have a place of their own (ChangeNotes.css)?
 * @typedef {{ box: import('react').RefObject<HTMLElement | null>, apart: boolean, fresh: boolean }} SteadyProps
 */
/** @augments {Component<SteadyProps>} */
class SteadyPage extends Component {
  held = { apart: this.props.apart, height: 0 };
  getSnapshotBeforeUpdate() { return window.scrollY; }
  componentDidMount() { this.hold(window.scrollY); }
  componentDidUpdate(_props, _state, /** @type {number} */ top) { this.hold(top); }
  hold(/** @type {number} */ top) {
    const { box, apart, fresh } = this.props;
    const height = apart && fresh ? box.current?.offsetHeight ?? 0 : 0;
    // A turned phone or another view lays out the whole page again: nothing to hold on to.
    const change = this.held.apart === apart ? height - this.held.height : 0;
    this.held = { apart, height };
    if (change) window.scrollTo({ top: top + change, behavior: 'instant' });
  }
  render() { return null; }
}

/**
 * The notes of the workbench for its recent rule changes, without the dismissed ones.
 * `known` names the changes from before this visit. The others are fresh.
 * @param {{ events: import('./workbenchModel').ChainEvent[], known: string[], blocks: readonly { hash: string }[], halvingInterval: number, targetSeconds: number,
 *   coinName: string, blockMoment: { changes: { kind: string, index: number }[] } | null, dismissed: Set<string> | null, onDismiss: (key: string) => void }} props
 */
export default function ChangeNotes({ events, known, blocks, halvingInterval, targetSeconds, coinName, blockMoment, dismissed, onDismiss }) {
  const notes = events.map(event => {
    // A past check names the target block time it used; the current one is only the fallback
    // for a check saved before that was recorded.
    const note = eventNote(event, { halvingInterval, targetSeconds, coinName });
    return note && { ...note, change: event, motion: blockMoment?.changes.find(change => change.kind === event.kind && change.index === event.index), key: `${note.key}@${blocks[event.index - 1]?.hash}` };
  }).filter(note => note && !dismissed?.has(note.key)).reverse(); // The newest first: a place of its own shows only that one.
  const box = useRef(/** @type {HTMLElement | null} */ (null));
  const fresh = notes.some(note => !known.includes(note.change.kind + note.change.index));
  const upright = useSyncExternalStore(...UPRIGHT);
  const across = useSyncExternalStore(onDesk, isAcross);
  const apart = upright || across;
  return <>
    {notes.length > 0 && <aside ref={box} className={`wb-notes${apart ? ' is-apart' : ''}${fresh ? ' is-fresh' : ''}`} aria-label={t('What changed')}><ChainEventNotes notes={notes} onDismiss={onDismiss} /></aside>}
    <SteadyPage box={box} apart={apart} fresh={fresh} />
  </>;
}
