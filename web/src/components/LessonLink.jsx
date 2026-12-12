import { useState } from 'react';
import { lessonHash } from '../lib/learningLinks';

export function LessonLink({ view, id }) {
  const [copied, setCopied] = useState(null);
  const { origin, pathname } = globalThis.location;
  const url = origin + pathname + lessonHash(view, id);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return <span className="lesson-link">
    <button className="btn btn-transparent" type="button" onClick={copy}
      data-hint="Share the starting example. Answers and workbench data stay in this browser.">
      {copied ? 'Link copied' : 'Copy link'}
    </button>
    {copied === false && <input readOnly aria-label="Link to copy" value={url} onFocus={event => event.target.select()} />}
  </span>;
}
