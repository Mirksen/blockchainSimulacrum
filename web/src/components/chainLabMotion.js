import { useCallback, useLayoutEffect, useRef } from 'react';
import { canMove, inertCopy } from './workbench/motion';

// The state of every block is final at once. Only its picture waits until the wave has come that far.
const FIRST = 90;
const STEP = 230;
const COLOR = { intact: 'var(--green)', dependent: 'var(--amber)', broken: 'var(--red)' };
/** The border `Stage.css` gives a card in that state. */
const borderOf = tone => tone === 'intact' ? 'var(--line)' : `color-mix(in srgb, ${COLOR[tone]} 55%, var(--line))`;

/** @typedef {{ tone: string, caption: string }} Shown */
/** @typedef {{ was: Shown, pending: () => boolean, stop: () => void }} Run */

function lightOn(link, color) {
  const light = document.createElement('i');
  Object.assign(light.style, { position: 'absolute', zIndex: '3', top: '0', left: '0', width: '46px', height: '3px',
    marginTop: '-1.5px', borderRadius: '3px', background: `linear-gradient(90deg, transparent, ${color})`, boxShadow: `0 0 10px ${color}` });
  link.append(light);
  return light;
}

function oldCaption(caption, { tone, caption: text }) {
  const old = inertCopy(caption);
  old.textContent = text;
  old.dataset.state = tone;
  Object.assign(old.style, { position: 'absolute', margin: '0', left: `${caption.offsetLeft}px`, top: `${caption.offsetTop}px`, width: `${caption.offsetWidth}px` });
  caption.parentElement.append(old);
  return old;
}

/**
 * One block takes on its new state after `wait`. `linked`: the change came along the link and brings the caption with it.
 * @param {Element} item
 * @param {Element | null | undefined} card
 * @param {{ was: Shown, tone: string, wait: number, linked: boolean, jolt: boolean, last?: Run }} change
 * @returns {Run}
 */
function strike(item, card, { was, tone, wait, linked, jolt, last }) {
  const color = COLOR[tone];
  const block = item.querySelector('.stage-block');
  // A glow that is still there goes over into the next one.
  const { filter } = getComputedStyle(block);
  last?.stop();
  const copies = [];
  const play = (node, frames, options) => node.animate(frames, { delay: wait, easing: 'ease-out', fill: 'backwards', ...options });
  const glow = play(block, [{ filter: filter || 'none' }, { filter: `drop-shadow(0 0 9px ${color})`, offset: .3 }, { filter: 'none' }], { duration: 620 });
  const effects = [glow];
  if (card) effects.push(play(card, [{ borderColor: borderOf(was.tone) }, {}], { duration: 200 }));
  if (linked) {
    const link = item.querySelector('.stage-link');
    const caption = item.querySelector('.stage-caption');
    const light = lightOn(link, color);
    const old = oldCaption(caption, was);
    copies.push(light, old);
    effects.push(
      play(light, [{ transform: 'translateX(-30px)', opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .8 },
        { transform: `translateX(${link.offsetWidth}px)`, opacity: 0 }],
      { duration: STEP + 40, delay: wait - STEP + 40, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'both' }),
      play(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'both' }),
      play(caption, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 170, delay: wait + 40 }));
  }
  if (jolt) {
    effects.push(play(block, [{ transform: 'none' }, { transform: 'translateX(3px) rotate(.5deg)', offset: .25 },
      { transform: 'translateX(-2px) rotate(-.3deg)', offset: .6 }, { transform: 'none' }], { duration: 260 }));
  }
  function stop() {
    for (const effect of effects) effect.cancel();
    for (const copy of copies) copy.remove();
  }
  glow.onfinish = stop;
  return { was, pending: () => glow.playState !== 'idle' && Number(glow.currentTime) < wait, stop };
}

/**
 * A change runs through the chain along its links, one block after the other. Put `trace` on the list of
 * blocks and `cards` on the list of their editors.
 * @param {Shown[]} blocks  what each block says now
 */
export function useChainWave(blocks) {
  const list = useRef(null);
  const cards = useRef(null);
  const before = useRef(blocks);
  const runs = useRef(/** @type {Run[]} */ ([]));
  // Another experiment takes the list away while the lab stays.
  const trace = useCallback(node => {
    list.current = node;
    return () => {
      list.current = null;
      for (const run of runs.current) run?.stop();
      runs.current = [];
    };
  }, []);
  // After every commit: typing on without a new state must neither start a wave nor end the one that runs.
  useLayoutEffect(() => {
    const last = before.current;
    before.current = blocks;
    if (blocks.every(({ tone }, i) => tone === last[i].tone)) return;
    const moves = canMove(list.current) && list.current.offsetWidth && !document.hidden;
    const changes = blocks.flatMap(({ tone }, i) => {
      const run = runs.current[i];
      // A block that the last wave has not reached yet still looks as it did before that wave.
      const pending = run?.pending();
      const was = pending ? run.was : last[i];
      if (moves && was.tone !== tone) return [{ i, was, tone, last: run }];
      if (pending) run.stop();
      return [];
    });
    const jolt = changes[0]?.tone !== 'intact';
    changes.forEach(({ i, ...change }, k) => {
      runs.current[i] = strike(list.current.children[i], cards.current?.children[i]?.querySelector('.stage-card'),
        { ...change, wait: FIRST + k * STEP, linked: k > 0, jolt: jolt && k > 0 });
    });
  });
  return { trace, cards };
}
