import { t } from '../../i18n.js';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useSessionSnapshot } from '../../hooks/useWorkbenchSession';
import { hint } from '../../lib/hints';
import { telemetry } from '../../lib/telemetry';
import { ThemeButton } from '../ThemeButton';
import { CloseButton } from '../CloseButton';
import { Modal } from '../Modal';
import { Workbench } from './Workbench';
import { BlockInspector } from './BlockInspector';
import { PencilIcon } from './blockParts';
import { PanelBlock } from './PanelBlock';
import { late } from './lateMotion';
import { afterMoment } from './momentClock';
import { MempoolCard } from './MempoolCard';
import { sparks, slide } from './panoramaMotion';
import './Panorama.css';

const NameDialog = lazy(() => import('./NameDialog'));
const Welcome = lazy(() => import('./Welcome'));

function Inspector({ block, onClose, children }) {
  return <BlockInspector label={`Block #${block.index}`} onClose={onClose}
    origin={`:is(.chain-band-item,.chain-timeline-row)[data-index="${block.index}"] .block-assembly`}
    model={<PanelBlock index={block.index} hash={block.hash} miner={block.miner} count={block.transactions.length} />}>
    {children}
  </BlockInspector>;
}

// Retain the mined transactions as a short receipt. The ledger, including
// any transfers queued during mining, always advances immediately.
/** @type {import('./Workbench').FreePlay['Pool']} */
function Pool({ moment, onOpen, replay, ...props }) {
  const [finished, setFinished] = useState(null);
  useEffect(() => {
    if (!moment?.payments.length) return;
    return afterMoment(1495, () => setFinished(moment));
  }, [moment]);
  const receipt = moment?.payments.length && finished !== moment;
  const rows = receipt ? moment.payments.map(tx => ({
    ...tx, tx, id: tx.txid, inputs: tx.inputs.length, reference: tx.memo
  })) : props.transactions;
  return <MempoolCard {...props} queue={props} transactions={rows} replay={replay}
    settled={receipt ? moment.index : null} space={receipt ? null : props.space} mining={!receipt && props.mining}
    onOpenTransaction={receipt ? (/** @type {import('../../lib/tx/describe').TxView} */ view) => onOpen({ kind: 'transaction', view, blockIndex: moment.index }) : props.onOpenTransaction} />;
}

export function RestartDialog({ onClose, onRestart }) {
  return <Modal label={t('Restart chain')} onClose={onClose}>
    <div className="pan-dialog">
      <h2>{t('Restart the Panorama chain?')}</h2>
      <p>{t('This deletes the chain, all balances, pending payments and the wallets and miners you added. You start again at the genesis block. Your settings stay, and your leaderboard results stay public.')}</p>
      <div className="pan-buttons pan-restart">
        <button onClick={onClose}>{t('Keep chain')}</button>
        <button onClick={event => {
          const play = late(event.currentTarget, moves => moves.prepareRestart());
          flushSync(onRestart);
          play?.();
        }}>{t('Restart chain')}</button>
      </div>
      <CloseButton className="pan-x" aria-label={t('Close')} onClick={onClose} />
    </div>
  </Modal>;
}

/**
 * What is not named here goes on to the Workbench.
 * @param {Omit<Parameters<typeof Workbench>[0], 'title' | 'panorama'> & { dock: Element | null, theme: string, onTheme: (theme: string) => void,
 *   muted: boolean, onMuted: (muted: boolean) => void, onSettings: () => void, onRestart: () => void,
 *   stepByStep: boolean, introducing: boolean, welcome: boolean, introDue?: boolean, direct?: boolean, onWelcomeClose: (hide: boolean, choice?: string) => void, onCourse: () => void,
 *   children: import('react').ReactNode }} props  children: what has to find the cards on the page, such as the focus on a step.
 */
export default function Panorama({ session, dock, identity, boardRows, theme, onTheme, muted, onMuted, onSettings, onRestart,
  stepByStep, introducing, welcome, introDue, direct, onWelcomeClose, onCourse, children, ...props }) {
  const { actions } = session;
  const snapshot = useSessionSnapshot(session);
  const { blocks, run, repeating, chainValid } = snapshot;
  const busy = run.kind !== 'idle';
  const [editingName, setEditingName] = useState(false);
  const [index, inspect] = useState(null);
  const [skip, setSkip] = useState(false);
  const prepareExit = useRef(null);
  const last = useRef(blocks.length);
  const owner = identity.generated || !identity.valid ? t('Your chain') : t('{p0}’s chain', { p0: identity.signingName });
  useEffect(() => {
    const initial = session.getSnapshot();
    if (stepByStep || initial.run.kind !== 'idle' || initial.repeating) return;
    actions.setAutoMine(true, { source: 'auto' });
    actions.setAutoTransact(true, { source: 'auto' });
    return () => {
      const current = session.getSnapshot();
      if (current.repeating || current.run.kind !== 'idle') actions.pause();
      actions.setAutoMine(initial.settings.autoMine, { source: 'auto' });
      actions.setAutoTransact(initial.settings.autoTransact, { source: 'auto' });
    };
  }, [actions, session, stepByStep]);
  useEffect(() => session.subscribe(events => {
    for (const event of events) {
      if (event.type === 'reset') {
        inspect(null);
      }
    }
  }), [session]);
  useLayoutEffect(() => {
    const grown = last.current + 1 === blocks.length;
    last.current = blocks.length;
    if (grown) return slide(blocks.length - 1);
  }, [blocks.length]);
  useEffect(() => sparks(), []);
  function close() {
    setEditingName(false);
  }
  function name() {
    if (busy || repeating) actions.pause();
    setEditingName(true);
  }
  const dismiss = choice => {
    const mine = choice === 'mine';
    const course = choice === 'course';
    void telemetry.track('welcome_closed', { choice: mine || course ? choice : 'close' });
    // The course replaces the desk, so no block lands there.
    if (course) {
      onWelcomeClose(skip, choice);
      return onCourse();
    }
    const launch = prepareExit.current?.();
    const enter = () => {
      onWelcomeClose(skip, choice);
      if (mine) actions.mine();
    };
    if (!launch) return enter();
    // Closing can move the usage notice above the chain. Start the race
    // in the same click and measure the desk after both changes.
    flushSync(enter);
    launch();
  };
  const title = <h2><button className="pan-name" onClick={name} {...hint('chain.edit-name')}
    aria-label={`${owner}: ${t('Edit your miner name')}`}>
    <span>{owner}</span><PencilIcon />
  </button></h2>;
  const controls = <div className="pan-tools">
    <button className="pan-identity" {...hint('next.your-name')} onClick={name}>{!identity.valid ? t('Check name') : identity.generated ? t('Enter your name') : identity.signingName}</button>
    <div className="pan-actions">
      <button type="button" className="round-button" aria-label={t('Settings')} {...hint('menu.settings')} onClick={onSettings}>
        <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="currentColor" aria-hidden="true">
          <path d="M3 7h8m6 0h4M3 17h4m6 0h8" /><circle cx="14" cy="7" r="2.6" /><circle cx="10" cy="17" r="2.6" />
        </svg>
      </button>
      <button type="button" className="round-button" id="restart-chain" aria-label={t('Restart chain')} {...hint('menu.reset')} onClick={onRestart}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 10a9 9 0 1 1 1.6 7M3 4v6h6" />
        </svg>
      </button>
      <button type="button" className="round-button" aria-label={t('Sound')} aria-pressed={!muted} {...hint('menu.sound', muted)} onClick={() => onMuted(!muted)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3Z" fill="currentColor" /><path d={muted ? 'M16 9l6 6m0-6-6 6' : 'M16 7q5 5 0 10'} />
        </svg>
      </button>
      <ThemeButton theme={theme} onTheme={onTheme} />
    </div>
  </div>;
  return <>
    {dock ? createPortal(controls, dock) : controls}
    {/* Nothing under the bar shows before the name line of Step by step (nameLine.js) is there. */}
    <Suspense fallback={<p role="status" data-loading className="wb-view">{t('Loading blocks…')}</p>}>
      <Workbench {...props} session={session} identity={identity} boardRows={boardRows}
        title={title} panorama={stepByStep ? null : { Pool, Inspector, index, inspect, introducing }} />
      {children}
    </Suspense>
    {/* The window opens with its content: an empty one would grow in front of the visitor. */}
    {welcome && <Suspense fallback={<p role="status" data-loading className="card-kit-sr">{t('Loading Panorama…')}</p>}><Modal label={t('Welcome to Panorama')} onClose={dismiss}>
      <div className="pan-welcome">
        <CloseButton className="pan-x" aria-label={t('Close')} onClick={dismiss} />
        <Welcome introDue={introDue} direct={direct} snapshot={snapshot} identity={identity} boardRows={boardRows} canMine={chainValid && !busy} prepareExit={prepareExit}
          onClose={dismiss} theme={theme} onTheme={onTheme} skip={skip} onSkip={setSkip} />
      </div>
    </Modal></Suspense>}
    {editingName && <Suspense fallback={null}><NameDialog identity={identity} rows={boardRows} busy={busy} close={close} /></Suspense>}
  </>;
}
