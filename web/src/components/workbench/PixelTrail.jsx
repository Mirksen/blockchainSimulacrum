import { useId, useLayoutEffect, useRef } from 'react';

// The housing and the row have settled by now. Finish just before Workbench
// clears the 2.4 s highlight; neither mining nor the chain waits for us.
const DELAY = 1550;
const DURATION = 800;
const mix = (a, b, t) => a + (b - a) * t;
function ease(t, from, to) {
  const x = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

// A stable, coarse dissolve rather than new random noise on each frame.
function pixelGroups() {
  const groups = Array(16).fill('');
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 32; x++) {
      const grain = (x * 43 + y * 17 + x * y * 3 + x * x * 5) % 41;
      const step = Math.floor(x / 32 * 6 + (1 - y / 10) * 2 + grain / 41 * 8);
      groups[step] += `M${x / 32},${y / 10}h.0314v.1002h-.0314Z`;
    }
  }
  return groups;
}

function flight(zero, lamp, origin, target, i, count, slope, width) {
  const x = lamp.left + lamp.width / 2 - origin.left;
  const y = lamp.top + lamp.height / 2 - origin.top;
  const fraction = (i + .5) / count;
  const endX = target.left + target.width * fraction - origin.left;
  const endY = target.top + target.height / 2 + target.width * (fraction - .5) * slope - origin.top;
  // Gather on the left before passing the name. A long prefix fans out
  // again only on the hash line, never across the winner's letters.
  const compression = Math.min(1, width * .32 / target.width);
  const lane = target.left - origin.left + target.width * compression * fraction;
  const delay = i * .112 / Math.max(1, count - 1);
  const dots = [...zero.parentElement.querySelectorAll('i')];
  const spread = t => ease(t, .55 + delay, .72 + delay);
  function point(t) {
    const gather = ease(t, .12 + delay * .72, .418 + delay * .55);
    const fall = ease(t, .195 + delay, .585 + delay);
    const left = mix(x, lane, gather) + (endX - lane) * spread(t);
    const top = mix(y - x * slope, endY - endX * slope, fall) + left * slope;
    return `translate(${left}px, ${top}px) translate(-50%, -50%)`;
  }
  return t => {
    const step = Math.round(t * 36) / 36;
    const size = mix(.23, mix(compression, 1, spread(step)), ease(step, .18 + delay, .53 + delay));
    zero.style.transform = `${point(step)} skewY(var(--slant)) scale(${size})`;
    zero.style.opacity = ease(t, .09 + delay, .195 + delay);
    dots.forEach((dot, n) => {
      dot.style.transform = point(step - (n + 1) / 36);
      dot.style.opacity = (n ? .35 : .85) * ease(t, .13 + delay, .20 + delay) * (1 - ease(t, .44 + delay, .66 + delay));
    });
  };
}

function handoff(layer, face, id) {
  const box = el => el.getBoundingClientRect();
  const by = face.querySelector('.chain-band-tile-by');
  const hash = face.querySelector('.chain-band-tile-hash');
  const prefix = hash.querySelector('.chain-band-lz');
  const name = by.querySelector('.chain-band-who');
  const small = face.querySelector('.block-display small');
  const slope = Math.tan(parseFloat(getComputedStyle(face).getPropertyValue('--slant')) * Math.PI / 180);
  const from = box(small), to = box(name), row = box(by);
  const dx = from.left - to.left;
  const dy = from.top - to.top - dx * slope;
  const scale = parseFloat(getComputedStyle(small).fontSize) / parseFloat(getComputedStyle(name).fontSize);
  const origin = box(layer), target = box(prefix);
  const lamps = face.querySelectorAll('.filament i');
  const digits = [...layer.querySelectorAll('.pixel-zero')].slice(0, prefix.textContent.length);
  const flights = digits.map((zero, i) => flight(zero, box(lamps[i]), origin, target, i, digits.length, slope, row.width));
  const groups = pixelGroups();
  const [outgoing, incoming] = layer.querySelectorAll('path');
  face.style.setProperty('--pixel-out', `url(#${id}-out)`);
  face.style.setProperty('--pixel-in', `url(#${id}-in)`);
  layer.classList.add('is-running');
  let out = -1, into = -1;
  return t => {
    const a = Math.round(16 * Math.min(1, t / .4));
    const b = Math.round(16 * Math.max(0, (t - .66) / .34));
    if (out !== a) outgoing.setAttribute('d', groups.slice(a).join(''));
    if (into !== b) incoming.setAttribute('d', groups.slice(0, b).join(''));
    out = a;
    into = b;
    const lift = ease(t, .15, .57), slide = ease(t, .56, .86);
    const size = mix(scale, 1, .6 * lift + .4 * slide);
    const left = dx * (1 - slide);
    name.style.transform = `translate(${left}px, ${dy * (1 - lift)}px) scale(${size})`;
    name.style.maxWidth = `${(row.right - to.left - left) / size}px`;
    face.style.setProperty('--pixel-name', `${(1 - lift) * 100}%`);
    face.style.setProperty('--pixel-details', ease(t, .81, .97));
    flights.forEach(draw => draw(t));
  };
}

export function PixelTrail({ count }) {
  const ref = useRef(null);
  const id = `proof-${useId()}`;
  useLayoutEffect(() => {
    const layer = ref.current;
    const face = layer.closest('.chain-band-tile-face');
    if (!face || !globalThis.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;
    const start = performance.now() + DELAY;
    let frame;
    const timer = setTimeout(() => {
      const draw = handoff(layer, face, id);
      function tick() {
        const t = Math.max(0, Math.min(1, (performance.now() - start) / DURATION));
        draw(t);
        if (t < 1) frame = requestAnimationFrame(tick);
        else layer.classList.add('is-done');
      }
      tick();
    }, DELAY);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      const name = face.querySelector('.chain-band-who');
      name?.style.removeProperty('transform');
      name?.style.removeProperty('max-width');
      for (const prop of ['out', 'in', 'name', 'details']) face.style.removeProperty(`--pixel-${prop}`);
    };
  }, [id]);
  return <span className="pixel-trail" ref={ref}>
    <svg width="0" height="0"><defs>
      <clipPath id={`${id}-out`} clipPathUnits="objectBoundingBox"><path /></clipPath>
      <clipPath id={`${id}-in`} clipPathUnits="objectBoundingBox"><path /></clipPath>
    </defs></svg>
    {Array.from({ length: count }, (_, i) => <span key={i}><span className="pixel-zero">0</span><i /><i /></span>)}
  </span>;
}
