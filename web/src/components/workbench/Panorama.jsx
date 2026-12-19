import { t } from '../../i18n.js';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useSessionSnapshot } from '../../hooks/useWorkbenchSession';
import { Modal } from '../Modal';
import { Workbench } from './Workbench';
import { BlockInspector } from './BlockInspector';
import { PanelBlock } from './PanelBlock';
import { MinerName } from './MinerName';
import { MempoolCard } from './MempoolCard';
import { celebrate, sparks, slide } from './panoramaMotion';
import './Panorama.css';

const Welcome = lazy(() => import('./Welcome'));
const desktop = () => Boolean(globalThis.matchMedia?.('(min-width: 1280px)').matches);
function subscribe(notify) {
  const media = globalThis.matchMedia?.('(min-width: 1280px)');
  media?.addEventListener?.('change', notify);
  return () => media?.removeEventListener?.('change', notify);
}

function Inspector({ block, onClose, children }) {
  return <BlockInspector label={`Block #${block.index}`} onClose={onClose}
    origin={`.chain-band-item[data-index="${block.index}"] .block-assembly`}
    model={<PanelBlock index={block.index} hash={block.hash} miner={block.miner} count={block.transactions.length} />}>
    {children}
  </BlockInspector>;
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
    <span>{proof.winner} {t('mined #')}{proof.index} · {proof.zeros} {proof.zeros === 1 ? t('zero') : t('zeros')}</span>
  </span>;
  return ticker ? createPortal(badge, ticker) : badge;
}

export default function Panorama({ session, identity, boardRows, theme, onTheme, muted, onMuted, onSettings, onReset, restarting, endRestart,
  stepByStep, welcome, onWelcomeClose, ...props }) {
  const { actions } = session;
  const snapshot = useSessionSnapshot(session);
  const { blocks, run, repeating, chainValid } = snapshot;
  const busy = run.kind !== 'idle';
  const [sheet, setSheet] = useState(null);
  const [index, inspect] = useState(null);
  const [proof, setProof] = useState(null);
  const [skip, setSkip] = useState(false);
  const last = useRef(blocks.length);
  const owner = identity.generated || !identity.valid ? t('Your chain') : t('{p0}’s chain', { p0: identity.signingName });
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
  const dismiss = () => onWelcomeClose(skip);
  const title = <h2><button className="pan-name" onClick={name} title={t('Edit your miner name')}>{owner} <span>✎</span></button></h2>;
  const wide = useSyncExternalStore(subscribe, desktop, () => false);
  const dock = wide && document.getElementById('pan-controls');
  const controls = <div className="pan-tools">
      <button onClick={name}>{identity.generated ? t('Enter your name') : identity.signingName}</button>
      <button onClick={onSettings}>{t('Settings')}</button>
      <button id="restart-chain" onClick={() => setSheet('reset')}>{t('Restart chain')}</button>
      <button onClick={() => onMuted(!muted)} aria-pressed={!muted}>{t('Sound')} {muted ? t('off') : t('on')}</button>
      <button onClick={() => onTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? t('Dark') : t('Light')}</button>
    </div>;
  return <>
    {dock ? createPortal(controls, dock) : controls}
    {proof && !stepByStep && <Success proof={proof} identity={identity} boardRows={boardRows} />}
    <Workbench {...props} session={session} identity={identity} boardRows={boardRows}
      title={title} panorama={stepByStep ? null : { Pool, Inspector, index, inspect }} />
    {welcome && <Modal label={t('Welcome to Panorama')} onClose={dismiss}>
      <div className="pan-welcome">
        <button className="pan-x" aria-label={t('Close')} onClick={dismiss}>×</button>
        <Suspense fallback={<p role="status">{t('Loading Panorama…')}</p>}>
          <Welcome snapshot={snapshot} identity={identity} boardRows={boardRows} onMine={chainValid && !busy ? actions.mine : null}
            onClose={dismiss} onLearn={() => props.onNavigate('start')} theme={theme} onTheme={onTheme} skip={skip} onSkip={setSkip} />
        </Suspense>
      </div>
    </Modal>}
    {(sheet || restarting) && <Modal label={restarting || sheet === 'reset' ? t('Restart chain') : t('Your name')} onClose={close}>
      <div className="pan-dialog">
        <button className="pan-x" aria-label={t('Close')} onClick={close}>×</button>
        {sheet === 'reset' || restarting ? <>
          <h2>{t('Restart chain?')}</h2>
          <p>{t('Clear this chain, balances and pending payments and start again at Genesis. Your leaderboard results stay public.')}</p>
          <div className="pan-buttons"><button onClick={close}>{t('Cancel')}</button><button onClick={restart}>{t('Restart chain')}</button></div>
        </> : <>
          <MinerName identity={identity} rows={boardRows} locked={busy} />
          <div className="pan-buttons"><button disabled={!identity.valid} onClick={close}>{t('Done')}</button></div>
        </>}
      </div>
    </Modal>}
  </>;
}
