import { useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/clipboard';

/**
 * Copies `text` and remembers how it ended, for this text only: a late answer or a changed
 * text never says "copied" about something else.
 * @param {string} text
 * @returns {[result: 'copied' | 'failed' | null, copy: () => Promise<boolean>]}
 */
export function useCopy(text) {
  const [last, setLast] = useState(/** @type {{ text: string, result: 'copied' | 'failed' } | null} */ (null));
  const latest = useRef(/** @type {object | null} */ (null));
  useEffect(() => () => { latest.current = null; }, []);
  async function copy() {
    const request = {};
    latest.current = request;
    const copied = await copyText(text);
    if (latest.current === request) setLast({ text, result: copied ? 'copied' : 'failed' });
    return copied;
  }
  return [last && last.text === text ? last.result : null, copy];
}
