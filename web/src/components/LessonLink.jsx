import { t } from '../i18n.js';
import { useState } from 'react';
import { hint } from '../lib/hints';
import { telemetry } from '../lib/telemetry';
import { lessonHash } from '../lib/learningLinks';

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
    <button className="btn btn-transparent" type="button" onClick={copy}
      {...hint('lesson.copy')}>
      {copied ? t('Link copied') : t('Copy link')}
    </button>
    {copied === false && <input readOnly aria-label={t('Link to copy')} value={url} onFocus={event => event.target.select()} />}
  </span>;
}
