import { nodes, pending, tip } from './network.js';
import { payload, seconds } from './networkTime.js';

function describe(event, state, de) {
  const { type, at, message, before, after } = event;
  if (type === 'isolate') {
    if (!at) return de ? 'Wieder verbunden. Die zurückgehaltenen Nachrichten gehen auf die Reise.' : 'Reconnected. Held messages can travel again.';
    return de ? `${at} ist getrennt. Nachrichten von und zu ${at} warten.` : `${at} is isolated. Messages to and from ${at} wait.`;
  }
  if (type === 'delay') return de ? `${event.link}: ${seconds(event.ticks, de)}\u00a0s pro Nachricht. Die Strecke startet neu.`
    : `${event.link}: ${seconds(event.ticks)}\u00a0s per message. This link restarts.`;
  if (type === 'send') return de ? `Nur ${at} kennt die neue Zahlung ${event.tx}. Sie wartet im lokalen Mempool.`
    : `Only ${at} knows the new payment ${event.tx}. It waits in the local mempool.`;
  if (type === 'mine') {
    const block = event.block;
    const rival = nodes.map(id => state.peers[id].chain.at(-1)).find(b => b?.parent === block.parent && b.id !== block.id);
    if (rival) return de ? `${block.id} und ${rival.id} bauen beide auf ${block.parent} auf. Zwei Spitzen, gleich viel Arbeit.`
      : `${block.id} and ${rival.id} both build on ${block.parent}. Two tips, equal work.`;
    if (state.isolated && at !== state.isolated && state.peers[at].chain.length > state.peers[state.isolated].chain.length) {
      return de ? `${at} verlängert die Kette mit ${block.id}. ${state.isolated} sieht die zusätzliche Arbeit noch nicht.`
        : `${at} extends the chain with ${block.id}. ${state.isolated} cannot see the extra work yet.`;
    }
    return de ? `${at} findet ${block.id} auf ${block.parent}${block.tx ? ` mit Zahlung ${block.tx}` : ' ohne Zahlung'}.`
      : `${at} finds ${block.id} on ${block.parent}${block.tx ? ` with payment ${block.tx}` : ' with no payment'}.`;
  }
  const { from, to, tx } = message;
  const label = `${from} → ${to} · ${payload(message)}: `;
  if (tx) {
    const waiting = pending(state.peers[to]).includes(tx);
    return label + (de ? (waiting ? `${tx} wartet jetzt bei ${to}.` : `${tx} ist bei ${to} schon bestätigt.`)
      : (waiting ? `${tx} is pending at ${to}.` : `${tx} is already confirmed at ${to}.`));
  }
  if (event.reorg) {
    const back = event.returned.join(', ');
    return label + (de ? `Reorganisation. ${to} wechselt von ${before} zu ${after}: mehr Arbeit.${back ? ` Zurück im Mempool: ${back}.` : ''}`
      : `Reorg. ${to} switches from ${before} to ${after}: more work.${back ? ` Back in the mempool: ${back}.` : ''}`);
  }
  if (event.tie) return label + (de ? `Gleiche Arbeit. ${to} bleibt bei ${before}.` : `Equal work. ${to} keeps ${before}.`);
  if (!event.changed) return label + (de ? `Keine zusätzliche Arbeit. ${to} bleibt bei ${after}.` : `No extra work. ${to} keeps ${after}.`);
  return label + (de ? `${to} verlängert die Kette bis ${after}.` : `${to} extends its chain to ${after}.`);
}

export function caption(frame, de) {
  if (!frame.events.length) return de ? 'Alle starten mit demselben Block G. Jeder Rechner führt seine eigene Liste wartender Zahlungen (Mempool).' : 'Everyone starts with the same block G. Each computer keeps its own list of waiting payments (mempool).';
  return frame.events.map(event => describe(event, frame.state, de)).join(' ');
}

export function summary(peer) {
  return `${tip(peer)} · ${pending(peer).join(' ') || '–'}`;
}
