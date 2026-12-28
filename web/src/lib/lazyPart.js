import { lazy, startTransition } from 'react';

/**
 * A part that loads on demand and takes room in the page. `open` waits for its code and then lets `show`
 * change the state. So the page moves once, not for the placeholder first and then again for the part.
 * The last wish counts: another `open` replaces one that still waits, and `open()` forgets it. Whatever
 * closes the part or shows something else instead calls that. If the code cannot be loaded, `show` runs
 * all the same and the error boundary answers. Once its code is there, a part is drawn at once, without a placeholder.
 * @template {import('react').ComponentType<any>} Part
 * @param {() => Promise<{ default: Part }>} load
 * @returns {[import('react').LazyExoticComponent<Part>, (show?: () => void) => void]}
 */
export function lazyPart(load) {
  /** @type {{ default: Part } | undefined} */
  let loaded;
  /** @type {(() => void) | undefined} */
  let wish;
  const get = () => load().then(part => { loaded = part; return part; });
  const draw = () => {
    const show = wish;
    wish = undefined;
    if (show) startTransition(show);
  };
  const open = (/** @type {(() => void) | undefined} */ show = undefined) => {
    wish = show;
    if (loaded) draw();
    else if (show) get().then(draw, draw);
  };
  // React asks a promise only later, even a settled one, and shows the placeholder until then.
  const ready = () => loaded ? /** @type {Promise<{ default: Part }>} */ (/** @type {unknown} */ ({ then: (/** @type {(part: any) => void} */ settle) => settle(loaded) })) : get();
  return [lazy(ready), open];
}
