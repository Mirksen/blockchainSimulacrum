import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useSessionSnapshot } from '../../hooks/useWorkbenchSession';
import { Modal } from '../Modal';
import { UsageConsent } from '../UsageConsent';
import { Workbench } from './Workbench';
import { BlockModel } from './BlockModel';
import { MinerName } from './MinerName';
import { MempoolCard } from './MempoolCard';
import { celebrate, sparks, slide } from './panoramaMotion';
import './Panorama.css';

const desktop = () => Boolean(globalThis.matchMedia?.('(min-width: 1280px)').matches);
function subscribe(notify) {
  const media = globalThis.matchMedia?.('(min-width: 1280px)');
  media?.addEventListener?.('change', notify);
  return () => media?.removeEventListener?.('change', notify);
}

function Inspector({ block, onClose, children }) {
  const box = useRef(null);
  const leaving = useRef(false);
  function zoom(reverse) {
    const source = document.querySelector(`.chain-band-item[data-index="${block.index}"] .block-assembly`);
    const model = box.current.querySelector('.pan-model');
    if (!source || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = source.getBoundingClientRect();
    const b = model.getBoundingClientRect();
    const x = a.left - b.left + (a.width - b.width) / 2;
    const y = a.top - b.top + (a.height - b.height) / 2;
    const timing = { duration: reverse ? 390 : 580, easing: 'cubic-bezier(.25,.78,.26,1)', direction: reverse ? 'reverse' : 'normal', fill: 'both' };
    box.current.querySelector('.seal-disc')?.animate([{ rotate: '0deg' }, { rotate: '180deg' }], timing);
    box.current.querySelector('.wb-selected').animate([{ opacity: 0 }, { opacity: 1 }], timing);
    return model.animate([{ transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` }, { transform: 'none' }], timing);
  }
  useEffect(() => { zoom(false); }, [block.index]); // eslint-disable-line react-hooks/exhaustive-deps
  function close() {
    if (leaving.current) return;
    leaving.current = true;
    const animation = zoom(true);
    if (animation) animation.finished.then(onClose, onClose);
    else onClose();
  }
  return <Modal label={`Block #${block.index}`} onClose={close}>
    <div className="pan-inspector" ref={box}>
      <button className="pan-x" aria-label="Close block" onClick={close}>×</button>
      <div className="pan-model"><BlockModel hash={block.hash} />
        <span className="pan-screen"><b>#{block.index} · {block.miner || 'Genesis'}</b>
          <code><strong>{block.hash.match(/^0*/)[0]}</strong>{block.hash.replace(/^0*/, '').slice(0, 7)}…</code>
          <span>{block.transactions.length} tx</span>
        </span>
      </div>
      <div className="wb-selected">{children}</div>
    </div>
  </Modal>;
}

// Retain the mined transactions as a short receipt. The ledger, including
// any transfers queued during mining, always advances immediately.
function Pool({ moment, onOpen, replay, ...props }) {
  const [finished, setFinished] = useState(null);
  useEffect(() => {
    if (!moment?.payments.length) return;
    const timer = setTimeout(() => setFinished(moment), 1495);
    return () => clearTimeout(timer);
  }, [moment]);
  const receipt = moment?.payments.length && finished !== moment;
  const rows = receipt ? moment.payments.map(tx => ({
    ...tx, tx, id: tx.txid, inputs: tx.inputs.length, reference: tx.memo
  })) : props.transactions;
  return <MempoolCard {...props} transactions={rows} replay={replay}
    settled={receipt ? moment.index : null} space={receipt ? null : props.space} mining={!receipt && props.mining}
    onOpenTransaction={receipt ? view => onOpen({ kind: 'transaction', view, blockIndex: moment.index }) : props.onOpenTransaction} />;
}

function Success({ proof, identity, boardRows }) {
  const target = useRef(null);
  const ticker = document.querySelector('.leaderboard-ticker-button');
  const place = boardRows?.findIndex(row => row.name === proof.name) ?? -1;
  const rank = place < 0 ? null : boardRows[place].rank ?? place + 1;
  const verified = identity.entry?.state === 'accepted' && identity.entry.height === proof.index && identity.signingName === proof.name;
  useEffect(() => celebrate(target.current, proof.index), [proof, ticker]);
  const badge = <span ref={target} role="status" className="pan-success">
    <strong>{verified && rank ? `#${rank} · ` : ''}{proof.name}</strong>
    <span>{proof.winner} mined #{proof.index} · {proof.zeros} zeros</span>
  </span>;
  return ticker ? createPortal(badge, ticker) : badge;
}

export default function Panorama({ session, identity, boardRows, theme, onTheme, muted, onMuted, onSettings, onReset, restarting, endRestart,
  stepByStep, welcome, onWelcomeClose, ...props }) {
  const { actions } = session;
  const { blocks, run, chainValid, difficulty, repeating } = useSessionSnapshot(session);
  const busy = run.kind !== 'idle';
  const [panel, setSheet] = useState(null);
  const sheet = welcome ? 'intro' : panel;
  const [index, inspect] = useState(null);
  const [proof, setProof] = useState(null);
  const [skip, setSkip] = useState(false);
  const last = useRef(blocks.length);
  const owner = identity.generated || !identity.valid ? 'Your chain' : `${identity.signingName}’s chain`;
  useEffect(() => {
    const initial = session.getSnapshot();
    if (stepByStep || initial.run.kind !== 'idle' || initial.repeating) return;
    actions.setAutoMine(true);
    actions.setAutoTransact(true);
    return () => {
      const current = session.getSnapshot();
      if (current.repeating || current.run.kind !== 'idle') actions.pause();
      actions.setAutoMine(initial.settings.autoMine);
      actions.setAutoTransact(initial.settings.autoTransact);
    };
  }, [actions, session, stepByStep]);
  useEffect(() => session.subscribe(events => {
    for (const event of events) {
      if (event.type === 'reset') {
        inspect(null);
        setProof(null);
        continue;
      }
      if (event.type !== 'block-accepted') continue;
      const zeros = event.block.hash.match(/^0*/)[0].length;
      setProof({ name: identity.signingName, winner: event.winner, zeros, index: event.index });
    }
  }), [session, identity.signingName]);
  useLayoutEffect(() => {
    const grown = last.current + 1 === blocks.length;
    last.current = blocks.length;
    if (grown) return slide(blocks.length - 1);
  }, [blocks.length]);
  useEffect(() => sparks(), []);
  useEffect(() => {
    if (!proof) return;
    const timer = setTimeout(() => setProof(null), 3600);
    return () => clearTimeout(timer);
  }, [proof]);
  function close() {
    if (sheet === 'intro') onWelcomeClose(skip);
    setSheet(null);
    endRestart();
  }
  function restart() {
    onReset();
    if (!stepByStep) {
      actions.setAutoMine(true);
      actions.setAutoTransact(true);
    }
    close();
  }
  function name() {
    if (busy || repeating) actions.pause();
    setSheet('name');
  }
  const title = <h2><button className="pan-name" onClick={name} title="Edit your miner name">{owner} <span>✎</span></button></h2>;
  const wide = useSyncExternalStore(subscribe, desktop, () => false);
  const dock = wide && document.getElementById('pan-controls');
  const controls = <div className="pan-tools">
      <button onClick={name}>{identity.generated ? 'Enter your name' : identity.signingName}</button>
      <button onClick={onSettings}>Settings</button>
      <button id="restart-chain" onClick={() => setSheet('reset')}>Restart chain</button>
      <button onClick={() => onMuted(!muted)} aria-pressed={!muted}>Sound {muted ? 'off' : 'on'}</button>
      <button onClick={() => onTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? 'Dark' : 'Light'}</button>
    </div>;
  return <>
    {dock ? createPortal(controls, dock) : controls}
    {proof && !stepByStep && <Success proof={proof} identity={identity} boardRows={boardRows} />}
    <Workbench {...props} session={session} identity={identity} boardRows={boardRows}
      title={title} panorama={stepByStep ? null : { Pool, Inspector, index, inspect }} />
    {(sheet || restarting) && <Modal label={sheet === 'intro' ? 'Welcome to Panorama' : restarting || sheet === 'reset' ? 'Restart chain' : 'Your name'} onClose={close}>
      <div className="pan-dialog">
        <button className="pan-x" aria-label="Close" onClick={close}>×</button>
        {sheet === 'reset' || restarting ? <>
          <h2>Restart chain?</h2>
          <p>Clear this chain, balances and pending payments and start again at Genesis. Your leaderboard results stay public.</p>
          <div className="pan-buttons"><button onClick={close}>Cancel</button><button onClick={restart}>Restart chain</button></div>
        </> : <>
          {sheet === 'intro' && <>
            <div className="pan-intro"><BlockModel hash={blocks.at(-1).hash} /></div>
            <h2>Follow a block from hash to wallet</h2>
            <p>Miners race to find a hash starting with <b>{'0'.repeat(difficulty)}</b>. Each light marks one leading zero. When the block seals, watch its payments fly from the mempool to the wallets.</p>
            <p>Mining and transactions repeat automatically. Use Pause or switch off either Auto button. Your name and verified work appear on the public leaderboard.</p>
            <button type="button" className="pan-learn" onClick={() => { close(); props.onNavigate('start'); }}>Choose a starting point →</button>
          </>}
          <MinerName identity={identity} rows={boardRows} locked={busy} />
          <div className="pan-buttons">
            {sheet === 'intro' && <label><input type="checkbox" checked={skip} onChange={event => setSkip(event.target.checked)} /> Don’t show again</label>}
            <button disabled={!identity.valid} onClick={() => {
              close();
              if (sheet === 'intro' && chainValid && !busy) actions.mine();
            }}>{sheet === 'intro' && chainValid ? `Mine block #${blocks.length}` : 'Done'}</button>
          </div>
          {sheet === 'intro' && <UsageConsent />}
        </>}
      </div>
    </Modal>}
  </>;
}
