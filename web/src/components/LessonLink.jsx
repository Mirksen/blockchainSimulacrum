import { t } from '../i18n.js';
import { useState } from 'react';
import { hint } from '../lib/hints';
import { telemetry } from '../lib/telemetry';
import { lessonHash } from '../lib/learningLinks';
import './RoundButton.css';

export function LessonLink({ view, id }) {
  const [copied, setCopied] = useState(null);
  const { origin, pathname } = globalThis.location;
  const url = origin + pathname + lessonHash(view, id);

  async function copy() {
    const { enabled, visit } = telemetry.getSnapshot();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (enabled && visit === telemetry.getSnapshot().visit) void telemetry.track('lesson_link_copied', { view, lesson: id });
    } catch {
      setCopied(false);
    }
  }

  return <span className="lesson-link">
    {copied === false && <input readOnly aria-label={t('Link to copy')} value={url} onFocus={event => event.target.select()} />}
    <button className="round-button" type="button" onClick={copy} aria-label={copied ? t('Link copied') : t('Copy link')}
      {...hint('lesson.copy')}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {copied ? <path d="m5 13 4.5 4.5L19 7" />
          : <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />}
      </svg>
    </button>
    <span className="card-kit-sr" aria-live="polite">{copied ? t('Link copied') : ''}</span>
  </span>;
}
