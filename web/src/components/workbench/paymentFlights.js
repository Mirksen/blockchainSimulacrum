import { t } from '../../i18n.js';
import { sparkScale, lightTrail } from './spark';
import { walletTrail } from './walletTrail';
import { clock, momentNow } from './momentClock';
// A destination belongs to the wallet, even across overlapping animation batches.
// Each particle train owns its pulse. The shared label lives until the final flight ends.
function walletTargets() {
  const targets = new Map();
  function acquire(dest, to) {
    let entry = targets.get(dest);
    if (!entry) {
      const label = document.createElement('div');
      label.className = 'pending-badge';
      label.setAttribute('aria-hidden', 'true');
      label.hidden = true;
      label.dataset.to = to;
      const mark = document.createElement('span');
      mark.className = 'pending-initial';
      mark.textContent = dest.textContent;
      const style = getComputedStyle(dest);
      mark.style.backgroundColor = style.backgroundColor;
      mark.style.color = style.color;
      label.style.setProperty('--ink', style.backgroundColor);
      const title = document.createElement('span');
      const who = document.createElement('b');
      who.textContent = to;
      label.append(mark, title, who);
      document.body.append(label);
      entry = { label, title, dest, users: 0, slot: null, time: -1, opacity: 0 };
      targets.set(dest, entry);
    }
    entry.users++;
    return entry;
  }
  function release(entry) {
    if (--entry.users) return;
    entry.label.remove();
    targets.delete(entry.dest);
  }
  function locate(entry, now, real, u, v, alpha, confirmed) {
    const { label, title, dest } = entry;
    if (entry.time !== now) {
      entry.time = now;
      entry.opacity = 0;
      label.hidden = real;
      if (real) entry.slot = null;
    }
    if (!real) {
      if (entry.slot == null) {
        const occupied = new Set([...targets.values()].map((item) => item.slot));
        let slot = 0;
        while (occupied.has(slot)) slot++;
        entry.slot = slot;
      }
      v = innerHeight - 30 - entry.slot * 37;
      label.style.left = u - 15 + 'px';
      label.style.top = v - 16 + 'px';
      const count = Number(dest.closest('.wallets-card-row')?.dataset.incoming || 0);
      const text = count ? (count > 1 ? count + ' pending' : t('Pending')) : confirmed ? t('Confirmed') : 'Wallet';
      if (title.textContent !== text) title.textContent = text;
      label.dataset.status = count ? 'pending' : 'settled';
      entry.opacity = Math.max(entry.opacity, alpha);
      label.style.opacity = entry.opacity;
    }
    return v;
  }
  return { acquire, release, locate };
}

export function paymentFlights(flights) {
  const root = document.documentElement;
  const targets = walletTargets();
  const rows = () => Array.from(document.querySelectorAll('.mempool-card-tx[data-txid]'));
  function play(transfers, delay, confirmedRow = null, settled = !!confirmedRow) {
    if (!transfers.length || flights.motion.matches) return;
    const started = momentNow() + (settled ? 104 : 0);
    let active;
    const jobs = [];
    const origins = new Map();
    const element = (parent, tag, attrs) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, val] of Object.entries(attrs)) n.setAttribute(key, val);
      parent.append(n);
      return n;
    };
    function init() {
      active = document.createElement('div');
      active.className = 'pending-flights';
      active.setAttribute('aria-hidden', 'true');
      const svg = element(active, 'svg', {
        width: '100%',
        height: '100%',
        fill: 'none',
        'stroke-linecap': 'round',
      });
      const wallets = new Map(
        [...document.querySelectorAll('.wallets-card-row')].map((e) => [
          e.querySelector('.wallets-card-nm').textContent,
          e.querySelector('.card-kit-av'),
        ]),
      );
      const sources = new Map(rows().map((row) => [row.dataset.txid, row]));
      const color = (av) =>
        av ? getComputedStyle(av).backgroundColor : getComputedStyle(root).getPropertyValue('--text-2').trim();
      for (const { txid, from, to, coinbase, amount } of transfers) {
        const row = confirmedRow ?? sources.get(txid);
        const dest = wallets.get(to);
        if (!dest) continue;
        const payer = wallets.get(from);
        const ink = coinbase ? 'var(--nova-ember)' : color(payer);
        const job = element(svg, 'g', {
          'data-from': coinbase ? 'Coinbase' : from,
          'data-to': to,
          'data-txid': txid,
          'data-ink': ink,
        });
        if (settled) job.dataset.confirmed = 'true';
        const shade = lightTrail(job);
        const trail = walletTrail(active, coinbase ? null : ink, jobs.length);
        const halo = element(job, 'circle', {
          r: 13,
          stroke: ink,
          'stroke-width': 2,
          'stroke-dasharray': settled ? 'none' : '4 4',
        });
        const target = targets.acquire(dest, to);
        const ripple = element(svg, 'circle', {
          fill: 'none',
          'stroke-width': 1.7,
          stroke: ink,
          opacity: 0,
          class: 'tx-hit',
        });
        jobs.push({
          row,
          dest,
          from,
          payer,
          coinbase,
          ink,
          job,
          scale: sparkScale(amount),
          shade,
          trail,
          halo,
          target,
          ripple,
        });
      }
    }
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const rect = (e) => e.getBoundingClientRect();
    function visible(e) {
      if (!e || !e.isConnected || !e.getClientRects().length) return false;
      const b = rect(e),
        y = b.y + b.height / 2;
      // While the page is dark nothing covers its upper edge.
      if (y < (clock.sky ? 8 : 55) || y > innerHeight - 12) return false;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflowY === 'visible') continue;
        const r = rect(p);
        if (y < r.top + 6 || y > r.bottom - 6) return false;
      }
      return b.width > 0;
    }
    function draw() {
      const now = momentNow(),
        ms = now - started - delay;
      if (ms < 0) return;
      if (!active) init();
      if (!active.isConnected) (clock.sky ?? document.body).append(active);
      // Bound the stagger even for a full block. Keep all confirmed rows
      // through the last arrival and the beginning of its fade.
      const spacing = settled ? 200 / Math.max(1, jobs.length - 1) : jobs.length > 5 ? 290 : 158;
      if (!jobs.length || ms > 1450 + spacing * (jobs.length - 1)) return false;
      const coords = jobs.map((item, index) => {
        const { row, dest, coinbase, payer } = item;
        if (!dest.isConnected) return null;
        const b = rect(dest),
          real = visible(dest);
        const endpoint = {
          u: real ? b.x + b.width / 2 : innerWidth - 127,
          v: real ? b.y + b.height / 2 : 0,
          real,
        };
        const connected = row?.isConnected;
        if (item.launch) return { ...item.launch, ...endpoint };
        const badge = connected && row.querySelector(coinbase ? '.tx-cube' : '.tx-from .card-kit-av');
        const name = connected && row.querySelector('.tx-from .tx-name');
        // In the introduction a payment whose row is out of sight flies from wallet to wallet.
        const home = clock.sky && payer && visible(payer) ? payer : null;
        // On a phone the payments beyond the first five are behind one line (MempoolCard.jsx) and start there.
        const more = !row && !coinbase && document.querySelector('.mempool-card-more svg');
        const source = visible(badge) ? badge : visible(name) ? name : home ?? (visible(more) ? more : null);
        if (!source) return { ...endpoint, source: null };
        const a = rect(source);
        item.launch = { x: a.x + a.width / 2, y: a.y + a.height / 2, source };
        const launch = item.launch;
        if (ms < index * spacing) item.launch = null;
        return { ...launch, ...endpoint };
      });
      // An off-screen transaction still has an identifiable sender. Share one
      // compact launch badge for all payments by the same participant.
      for (const entry of origins.values()) entry.alpha = 0;
      jobs.forEach(
        ({ from, payer, coinbase, ink, job, scale, shade, trail, halo, target, ripple }, i) => {
          const c = coords[i],
            age = ms - i * spacing;
          if (!c) {
            job.style.opacity = ripple.style.opacity = 0;
            trail.clear();
            return;
          }
          let { x, y, u, v, real, source } = c;
          const opacity = clamp(age / 100) * clamp((1410 - age) / 450);
          v = targets.locate(target, now, real, u, v, opacity, settled);
          if (!source && age >= 0) {
            const key = coinbase ? 'Coinbase' : from;
            if (!origins.has(key)) {
              const label = document.createElement('span');
              label.className = 'pending-source';
              const av = document.createElement('b');
              av.textContent = coinbase ? '◆' : payer?.textContent || key?.charAt(0) || '?';
              av.style.backgroundColor = coinbase
                ? 'var(--nova-ember)'
                : payer
                  ? getComputedStyle(payer).backgroundColor
                  : ink;
              av.style.color = payer ? getComputedStyle(payer).color : 'var(--polar-ink)';
              label.append(av, document.createTextNode(key + ' →'));
              active.append(label);
              label.style.left = (real ? Math.max(12, u - 250) : 12) + 'px';
              const base = real ? Math.min(innerHeight - 48, Math.max(62, v - 65)) : innerHeight - 47;
              const occupied = [...origins.values()].map(({ label }) => label.offsetTop);
              const slots = Array.from({ length: Math.floor(innerHeight / 36) }, (_, i) => [
                base - i * 36,
                base + i * 36,
              ]).flat();
              const top = slots.find(
                (y) => y >= 62 && y <= innerHeight - 35 && occupied.every((t) => Math.abs(t - y) >= 34),
              );
              label.style.top = (top ?? base) + 'px';
              origins.set(key, { label, av, alpha: 0 });
            }
            const entry = origins.get(key);
            entry.alpha = Math.max(entry.alpha, clamp(age / 70) * clamp((870 - age) / 340));
            const a = rect(entry.av);
            source = entry.av;
            x = a.x + a.width / 2;
            y = a.y + a.height / 2;
            jobs[i].launch = { x, y, source, entry };
          }
          if (c.entry) c.entry.alpha = Math.max(c.entry.alpha, clamp(age / 70) * clamp((870 - age) / 340));
          job.style.opacity = opacity;
          const hit = clamp((age - 735) / 455);
          ripple.style.opacity = hit > 0 ? 0.94 * (1 - hit) ** 2 : 0;
          if (hit > 0 && hit < 1) {
            ripple.setAttribute('cx', u);
            ripple.setAttribute('cy', v);
            ripple.setAttribute('r', 11 + 15 * (1 - (1 - hit) ** 2));
          }
          if (!opacity) return trail.clear();
          if (source && !job.dataset.lit) {
            job.dataset.lit = 'yes';
            job.dataset.origin = [x, y].join(',');
            source.animate(
              [
                { boxShadow: '0 0 0 1px ' + ink + ',0 0 12px 3px ' + ink, filter: 'brightness(1.35)' },
                { boxShadow: '0 0 0 0 transparent', filter: 'brightness(1)' },
              ],
              { duration: 420, easing: 'ease-out' },
            );
          }
          const t = clamp(age / 735),
            q = t * t * (3 - 2 * t);
          const sign = u < x ? -1 : 1,
            dx = u - sign * 14 - x,
            dy = v - y;
          const arch = Math.min(36, Math.abs(dx) * 0.095);
          // Straight down the list it would cover the names.
          const bow = source === payer && Math.abs(dx) < 40 ? 128 : 0;
          const pos = (f) => [x + dx * f + bow * Math.sin(f * Math.PI), y + dy * f * f * (3 - 2 * f) - arch * Math.sin(f * Math.PI)];
          if (clock.sky) job.dataset.head = pos(q).join();
          trail.render(pos, q, age, 735, scale);
          shade(q, pos, Math.max(0, age - 735), ink);
          halo.setAttribute('cx', u);
          halo.setAttribute('cy', v);
          halo.style.opacity = clamp((age - 590) / 140) * clamp((1410 - age) / 420);
          halo.setAttribute('stroke-dashoffset', -age / 25);
        },
      );
      for (const { label, alpha } of origins.values()) label.style.opacity = alpha;
    }
    flights.add(draw, () => {
      active?.remove();
      for (const item of jobs) targets.release(item.target);
    });
  }
  return play;
}
