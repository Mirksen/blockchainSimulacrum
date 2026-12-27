import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n.js';
import { eventNote } from './eventNote';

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

/**
 * The notes of the workbench for its recent rule changes, without the dismissed ones.
 * @param {{ events: import('./workbenchModel').ChainEvent[], blocks: readonly { hash: string }[], halvingInterval: number, targetSeconds: number,
 *   coinName: string, blockMoment: { changes: { kind: string, index: number }[] } | null, dismissed: Set<string> | null, onDismiss: (key: string) => void }} props
 */
export default function ChangeNotes({ events, blocks, halvingInterval, targetSeconds, coinName, blockMoment, dismissed, onDismiss }) {
  const notes = events.map(event => {
    // A past check names the target block time it used; the current one is only the fallback
    // for a check saved before that was recorded.
    const note = eventNote(event, { halvingInterval, targetSeconds, coinName });
    return note && { ...note, change: event, motion: blockMoment?.changes.find(change => change.kind === event.kind && change.index === event.index), key: `${note.key}@${blocks[event.index - 1]?.hash}` };
  }).filter(note => note && !dismissed?.has(note.key));
  return notes.length > 0 && <aside className="wb-notes" aria-label={t('What changed')}><ChainEventNotes notes={notes} onDismiss={onDismiss} /></aside>;
}
