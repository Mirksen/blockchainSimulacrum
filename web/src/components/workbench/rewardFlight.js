import { emberAt, setEmber, lightTrail } from './spark';
export function rewardFlight(flights) {
  const lane = document.querySelector('[data-win] [data-round=last] .next-block-lane.is-winner');
  const target = document.querySelector('.wallets-card-row[data-won]');
  if (!lane || !target) return;
  const name = lane.dataset.miner;
  if (target.querySelector('.wallets-card-nm')?.textContent !== name) return;
  const source = lane.querySelector('.next-block-who')?.firstElementChild;
  const dest = target.querySelector('.card-kit-av');
  if (!dest || !source) return;
  const host = document.createElement('div');
  host.className = 'nova-flight';
  host.setAttribute('aria-hidden', 'true');
  host.dataset.winner = name;
  host.dataset.block = lane.closest('[data-win]').dataset.win;
  const el = (tag, attrs, parent) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, val] of Object.entries(attrs)) n.setAttribute(key, val);
    parent.append(n);
    return n;
  };
  const svg = el('svg', { width: '100%', height: '100%', fill: 'none', 'stroke-linecap': 'round' }, host);
  const miniSource = document.createElement('div');
  miniSource.className = 'nova-receipt';
  miniSource.hidden = true;
  host.append(miniSource);
  const receipt = document.createElement('div');
  receipt.className = 'nova-receipt';
  host.append(receipt);
  const track = el('path', { stroke: 'var(--nova-ember)', 'stroke-width': 1.4 }, svg);
  const shade = lightTrail(svg);
  const points = Array.from({ length: 50 }, (_, i) =>
    el(
      'circle',
      { fill: i % 3 === 0 ? 'var(--nova-glint)' : 'var(--nova-ember)', r: i % 3 === 0 ? 2.45 : 1.55, class: 'nova-particle' },
      svg,
    ),
  );
  const token = el('g', { class: 'nova-token' }, svg);
  el('circle', { r: 8, fill: 'var(--nova-ember)', opacity: 0.65 }, token);
  el('circle', { r: 4.3, fill: 'var(--nova-glint)', stroke: 'var(--nova-rim)', 'stroke-width': 1.25 }, token);
  const halo = el('circle', { stroke: 'var(--nova-ember)', 'stroke-width': 2.4, class: 'nova-lit' }, svg);
  const pin = el('circle', { stroke: 'var(--nova-rim)', 'stroke-width': 1.2, r: 13.6 }, svg);
  const clamp = (n, l = 0, h = 1) => Math.max(l, Math.min(n, h));
  const rect = (e) => e.getBoundingClientRect();
  const center = (e) => {
    const b = rect(e);
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const visible = (e, [x, y]) => {
    if (y < 52 || y > innerHeight - 10 || x < 10 || x > innerWidth - 10) return false;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowY)) continue;
      const b = rect(p);
      if (y < b.top + 4 || y > b.bottom - 4) return false;
    }
    return true;
  };
  // Remember the launch point before the live race replaces the winning lane.
  const panel = lane.closest('.wb-next');
  const launch = rect(panel),
    startPoint = center(source),
    A = rect(lane);
  let length,
    old = '',
    start = performance.now();
  let offset = null,
    sideBefore,
    arrived = false;
  const pulses = [];
  function layout() {
    const anchor = rect(panel);
    let x = startPoint[0] + anchor.x - launch.x,
      y = startPoint[1] + anchor.y - launch.y;
    let [u, v] = center(dest);
    const from = visible(panel, [x, y]),
      to = visible(dest, [u, v]);
    const B = rect(target);
    let side = 'both';

    host.hidden = false;
    if (!from && !to) {
      side = 'pair';
      x = 32;
      y = innerHeight - 97;
      u = innerWidth - 134;
      v = innerHeight - 36;
    } else if (!to) {
      side = 'wallet';
      u = clamp(A.right - 135, 25, innerWidth - 144);
      v = clamp(y + 104, 74, innerHeight - 33);
      if (v - y < 55) v = y - 80;
    } else if (!from) {
      side = 'miner';
      x = clamp(B.right - 133, 24, innerWidth - 144);
      y = clamp(v - 106, 77, innerHeight - 45);
      if (v - y < 53) y = v + 80;
    }
    // Reserve separate slots for simultaneous compact receipts, without moving earlier ones.
    if (side !== sideBefore) {
      offset = null;
      sideBefore = side;
    }
    if (side !== 'both') {
      // Only move the offscreen label. A visible wallet remains the exact endpoint.
      if (side === 'wallet') {
        u = Math.min(u, innerWidth - 266);
        v = Math.min(v, innerHeight - 78);
      }
      const preferred = side === 'miner' ? y : side === 'pair' ? innerHeight - 217 : v;
      const bottom = innerHeight - (side === 'pair' ? 215 : 76);
      if (offset === null) {
        const occupied = [...document.querySelectorAll('.nova-receipt:not([hidden])')]
          .filter((e) => e !== receipt && e !== miniSource)
          .map((e) => rect(e).top + 20);
        const options = Array.from({ length: Math.floor(innerHeight / 45) }, (_, i) => [i * 46, -i * 46]).flat();
        offset = options.find((d) => {
          const center = preferred + d;
          return center >= 74 && center <= bottom && occupied.every((c) => Math.abs(center - c) >= 43);
        }) ?? 0;
      }
      const position = clamp(preferred + offset, 74, innerHeight - 30);
      if (side !== 'wallet') y = position;
      if (side !== 'miner') v = position;
    }
    const key = [side, x, y, u, v].join();
    if (key === old) return true;
    old = key;
    host.dataset.target = side;
    miniSource.hidden = side !== 'pair';
    if (!miniSource.hidden) {
      miniSource.style.left = x - 17 + 'px';
      miniSource.style.top = y - 20 + 'px';
      const icon = document.createElement('b'),
        label = document.createElement('span'),
        who = document.createElement('strong');
      icon.textContent = dest.textContent;
      icon.style.background = getComputedStyle(dest).backgroundColor;
      label.textContent = 'Miner';
      who.textContent = name;
      label.append(who);
      miniSource.replaceChildren(icon, label);
    }
    receipt.hidden = side === 'both';
    if (!receipt.hidden) {
      const wallet = side !== 'miner';
      receipt.style.left = (wallet ? u : x) - 17 + 'px';
      receipt.style.top = (wallet ? v : y) - 20 + 'px';
      const icon = document.createElement('b'),
        label = document.createElement('span'),
        who = document.createElement('strong');
      icon.textContent = dest.textContent;
      icon.style.background = getComputedStyle(dest).backgroundColor;
      label.textContent = wallet ? 'Wallet' : 'Miner';
      who.textContent = name;
      label.append(who);
      receipt.replaceChildren(icon, label);
    }
    const dy = v - y,
      dx = u - x;
    const outer = side === 'both' && Math.abs(dx) < 120;
    const a = side === 'miner' ? x - 16 : x + 16;
    const end = u - 15;
    let d;
    if (outer) {
      const sideX = Math.max(7, B.left - 7);
      d = `M ${x-12} ${y} Q ${sideX} ${y} ${sideX} ${y+22} V ${v-22} Q ${sideX} ${v} ${end} ${v}`;
    } else if (side === 'wallet' && dx < 110) {
      const bend = Math.min(innerWidth - 16, Math.max(a, end) + 76);
      d = `M ${a} ${y} C ${bend} ${y+dy*.12} ${bend} ${v-dy*.12} ${end} ${v}`;
    } else {
      d = `M ${a} ${y} C ${a+dx*.72} ${y+dy*.06} ${end-dx*.10} ${v-dy*.02} ${end} ${v}`;
    }
    track.setAttribute('d', d);
    length = track.getTotalLength();
    for (const n of [halo, pin]) {
      n.setAttribute('cx', u);
      n.setAttribute('cy', v);
    }
    return true;
  }
  function draw(now) {
    if (!dest.isConnected) return false;
    const ms = now - start;
    if (ms > 2190) return false;
    if (ms < 355 || !layout()) return;
    if (!host.isConnected) document.body.append(host);
    const t = clamp((ms - 420) / 790),
      q = t * t * (3 - 2 * t),
      land = clamp((ms - 1190) / 650);
    const at = (f) => track.getPointAtLength(length * clamp(f));
    const pos = at(q);
    const visibility = clamp((ms - 355) / 140) * clamp((1310 - ms) / 130);
    const receiptOn = host.dataset.target === 'miner' ? clamp((ms - 355) / 100) : clamp((ms - 750) / 250);
    miniSource.style.opacity = visibility;
    receipt.style.opacity = receiptOn * clamp((1910 - ms) / 250);
    token.setAttribute('transform', 'translate(' + pos.x + ' ' + pos.y + ')');
    token.style.opacity = visibility;
    track.style.opacity = 0;
    const age = Math.max(0, ms - 1210);
    const glow = clamp((ms - 420) / 180);
    const along = (f) => {
      const v = at(f);
      return [v.x, v.y];
    };
    shade(q, along, age, 'var(--nova-ember)');
    points.forEach((dot, i) => {
      setEmber(dot, emberAt(i, points.length, q, ms, age / 980, along, Math.min(1, length / 280), 1), glow);
    });
    if (!arrived && ms >= 1190) {
      arrived = true;
      const timing = { duration: 970, easing: 'ease-out' };
      const label = target.querySelector('.wallets-card-nm');
      pulses.push(
        dest.animate([{ boxShadow: '0 0 0 2px var(--nova-rim),0 0 12px 3px var(--nova-ember)' }, { boxShadow: 'none' }], timing),
      );
      if (label)
        pulses.push(
          label.animate([{ textShadow: '0 0 6px var(--nova-ember),0 0 19px var(--nova-ember)' }, { textShadow: 'none' }], timing),
        );
    }
    halo.setAttribute('r', 13 + 22 * (1 - (1 - land) ** 3));
    halo.style.opacity = land > 0 ? (1 - land) ** 2 : 0;
    pin.style.opacity = land > 0 ? 1 - land : 0;
  }
  flights.add(draw, () => {
    host.remove();
    for (const pulse of pulses) pulse.cancel();
  });
}
