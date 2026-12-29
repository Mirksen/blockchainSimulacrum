import { locale, t } from '../../i18n.js';
import { LanguageSwitch } from '../LanguageSwitch';
import { useFlights } from './useFlights';
import { followBlocks, incomingPayments } from './walletFeedback';
import { Activity, Component, createRef, lazy, Suspense, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChainBand } from './ChainBand';
import { ChainViewSwitch } from './ChainViewSwitch';
import { NextBlockCard } from './NextBlockCard';
import { WalletsCard } from './WalletsCard';
import { loadMinerName, MinerName } from './nameLine';
import { MempoolCard } from './MempoolCard';
import { buildBlockViews, checkFor, formatAmount } from './blockView';
import { ChevronIcon } from './blockParts';
import { hint } from '../../lib/hints';
import { readChainView, storeChainView } from '../../lib/chainView';
import { lazyPart } from '../../lib/lazyPart';
import { useSessionSnapshot } from '../../hooks/useWorkbenchSession';
import { media } from '../../hooks/media';
import { chainEventsOf, keyFiguresOf, repairOf } from './workbenchModel';
import { rateOf } from './minerDetailsModel';
import { focusIsFree } from '../../lib/keepFocus';
import { KeyFigureBar, KeyFigures } from './KeyFigures';
import { colorOf } from './minerColors';
import { late } from './lateMotion';
import { afterMoment } from './momentClock';
import './Workbench.css';
import './WalletFeedback.css';

// Keep diagnostic strings out of the session's language-independent state.
function miningFailure(error) {
  if (locale() === 'en') return error;
  const repair = /^Re-mine block #(\d+) first\.$/.exec(error);
  if (repair) return t('Re-mine block #{index} first.', { index: repair[1] });
  switch (error) {
    case 'Mining is already running.': return t('Mining is already running.');
    case 'Restart the chain to start a new demo.': return t('Restart the chain to start a new demo.');
    case 'The reward is too small to share. Restart the chain.': return t('The reward is too small to share. Restart the chain.');
    case 'Enable at least one miner in its wallet details.': return t('Enable at least one miner in its wallet details.');
    case 'Choose a mined block after the genesis block to re-mine.': return t('Choose a mined block after the genesis block to re-mine.');
    default: return t('Mining could not finish. Restart the chain and try again.');
  }
}

// Panorama needs the editor only in Welcome, the name dialog or Step by step.
const [ChainEvidence, openEvidence] = lazyPart(() => import('./ChainEvidence'));
const SelectedBlockCard = lazy(() => import('./SelectedBlockCard').then(module => ({ default: module.SelectedBlockCard })));
const BlockTransactions = lazy(() => import('./BlockTransactions').then(module => ({ default: module.BlockTransactions })));
const BlockHeader = lazy(() => import('./BlockHeader'));
const NetworkReplay = lazy(() => import('../../lessons/NetworkReplay').then(module => ({ default: module.NetworkReplay })));
const ChangeNotes = lazy(() => import('./ChangeNotes'));
const [ChainTimeline, openTimeline] = lazyPart(() => import('./ChainTimeline').then(module => ({ default: module.ChainTimeline })));
// The secondary activity panel is only visible on tall desktop screens.
const ActivityCard = lazy(() => import('./ActivityCard').then(module => ({ default: module.ActivityCard })));

// The workbench view (web/DESIGN.md, "Information architecture"): chain band and
// card grid; App frames it with the mission rail. It turns the snapshot of the workbench
// session (lib/workbenchSession.js) into the view models of the presentational components,
// whose controls call the session's actions. It owns only view state: the selected or held
// block, the block a repair is about, the open chain checks, dismissed notes, the arrival of
// a found block and the chain view. `onOpen({ kind: 'proof' | 'transaction' | 'wallet' |
// 'miner', ... })` opens details, `onNavigate(view, lesson)` another view. `suggestion` ({ title,
// onOpen } or null) is App's free-play pointer to the next mission, shown in the Next block card.

// Below 1024 px, and in a window under 800 px tall, the chain band turns compact. Below
// 1024 px it can also switch to a vertical list; either scrolls with the page under the ticker.
const NARROW = media('(max-width: 1023.98px)');
const SHORT = media('(max-height: 799.98px)');

// View state that outlives a visit to a lab, for as long as its session: a reset forgets it.
const memories = new WeakMap();
function memoryOf(session) {
  let memory = memories.get(session);
  if (!memory) {
    memory = new Map();
    memories.set(session, memory);
    session.subscribe(events => { if (events.some(event => event.type === 'reset')) memory.clear(); });
  }
  return memory;
}
function useViewState(session, key, initial) {
  const memory = memoryOf(session);
  const [value, setValue] = useState(() => (memory.has(key) ? memory.get(key) : typeof initial === 'function' ? initial() : initial));
  useEffect(() => { memory.set(key, value); }, [memory, key, value]);
  return [value, setValue];
}

// A signed coinbase names its miner in the memo and commits to it in a last output.
const signerOf = coinbase => (coinbase.outputs.some(output => output.kind === 'commitment') ? coinbase.memo : null);

// Only a class sees the page right before a change, whatever caused it, and right after.
class Band extends Component {
  node = createRef();
  getSnapshotBeforeUpdate({ view, open }) {
    const now = this.props;
    const band = this.node.current;
    return late(band, moves => view !== now.view ? moves.turnChain(band)
      : open !== now.open ? moves.toggleChecks(band, now.open) : null) ?? null;
  }
  componentDidUpdate(_props, _state, move) { move?.(); }
  render() {
    const { list, children } = this.props;
    return <div ref={this.node} className={`wb-band${list ? ' is-list' : ''}`} data-tour="chain">{children}</div>;
  }
}

/** @param {Omit<Parameters<typeof import('./ChangeNotes').default>[0], 'events' | 'known'> & { events: ReturnType<typeof chainEventsOf> }} props */
function WorkbenchNotes({ events, blocks, ...props }) {
  // Restore only recent explanations, then keep each new one for its own lifetime.
  // The first block keys this component, so a reset starts a fresh notice window.
  const all = Object.values(events).flat();
  const [after] = useState(() => blocks.length - 4);
  const [known] = useState(() => all.map(event => event.kind + event.index));
  const recent = all.filter(event => event.index > after);
  return recent.length > 0 && <Suspense fallback={null}><ChangeNotes events={recent} known={known} blocks={blocks} {...props} /></Suspense>;
}

/**
 * @import { ReactNode, Ref } from 'react'
 * @import { MempoolProps } from './MempoolCard'
 * @import { PublicKey } from '../../lib/secp256k1'
 * @import { Transaction } from '../../lib/blockchain'
 * @import { Navigate } from '../../lib/learningLinks'
 * @import { Leaderboard } from '../../../../shared/pool-proof.mjs'
 * @import { TxView } from '../../lib/tx/describe'
 * @import { Session } from '../../lib/workbenchSession'
 * What a click opens: a mined transaction by its view, a waiting one by itself, a followed one by its ID.
 * @typedef {{ kind: 'proof', blockIndex: number, transactionIndex: number } | { kind: 'wallet' | 'miner', name: string }
 *   | { kind: 'transaction', blockIndex: number, view: TxView, txid?: undefined, tx?: undefined, origin?: undefined }
 *   | { kind: 'transaction', blockIndex: null, tx: Transaction, txid?: undefined, view?: undefined, origin?: object }
 *   | { kind: 'transaction', txid: string, blockIndex?: undefined, tx?: undefined, view?: undefined, origin?: undefined }} Opened
 * A found block while its payments and coins move. `replay` shows an earlier one again.
 * @typedef {{ index: number, hash: string, payments: TxView[], winnerKey: PublicKey | undefined, movements: Map<PublicKey, object>,
 *   changes: { kind: string, index: number }[], replay?: boolean }} Moment
 * What Panorama puts in place of the steps: its mempool with the receipt of a found block and its block window.
 * @typedef {{ Pool: (props: Omit<MempoolProps, 'settled'> & { moment?: Moment | null, onOpen?: (opened: Opened) => void }) => ReactNode,
 *   Inspector: (props: { block: object, onClose: () => void, children: ReactNode }) => ReactNode,
 *   index: number | null, inspect: (index: number | null) => void, introducing: boolean }} FreePlay
 * @param {{ title: ReactNode, panorama: FreePlay | null,
 *   showFailure: Ref<() => void>, showPayment: Ref<(index?: number, txid?: string) => void>, openMinerName: string | undefined,
 *   session: Session, coinName: string, identity: import('../../hooks/useMinerIdentity').MinerIdentity, boardRows: Leaderboard['allTime'] | null, coach: import('./CoachMark').Coach | null,
 *   suggestion: { title: string, onOpen: () => void } | null, onOpen: (opened: Opened) => void, onNavigate: Navigate }} props
 */
export function Workbench({ title, panorama, showFailure, showPayment, openMinerName, session, coinName, identity, boardRows, coach, suggestion = null, onOpen, onNavigate }) {
  const { actions } = session;
  const { blocks, blockStatus, participants, memPool, balances, tamperedEdits, describeTx, previewTransaction, blockTemplate: template, difficulty, blockReward,
    halvingInterval, targetSeconds, nextBlock, loweringStartsNewChain, canAddMiner, chainValid, run, progress, raceWinner, backedMiner, settings, repeating,
    lastRound, followedPayment, error } = useSessionSnapshot(session);
  const busy = run.kind !== 'idle';
  // A new block is being mined (Play, Auto-mine or the demo), not a historical one re-mined.
  const minesNew = run.kind === 'mining' || run.kind === 'setup';
  const remining = run.kind === 'remining' ? run.index : null;
  const [selectedIndex, setSelectedIndex] = useViewState(session, 'selected', null);
  const [paymentFocus, setPaymentFocus] = useState(null);
  const paymentMarker = useRef(null);
  // The block a repair is about: shown while the chain is invalid, never held.
  const [repairFocus, setRepairFocus] = useViewState(session, 'repair', null);
  const [healthOpen, setHealthOpen] = useViewState(session, 'health', false);
  const [inspection, storeInspection] = useViewState(session, 'inspection', null);
  // Another check, or none, also replaces one whose evidence is still loading.
  const setInspection = useCallback(next => { openEvidence(); storeInspection(next); }, [storeInspection]);
  useEffect(() => { loadMinerName(() => {}); return () => { openEvidence(); openTimeline(); }; }, []);
  const origin = useRef(null);
  const [detailsOpen, setDetailsOpen] = useViewState(session, 'chainDetails', false);
  const detailsId = useId();
  // Acknowledged or expired notes stay gone when the learner returns from a lab.
  const [dismissedNotes, setDismissedNotes] = useViewState(session, 'dismissed', () => new Set());
  // A live accepted block, distinct from restored history and historical repairs.
  const [blockMoment, setBlockMoment] = useState(/** @type {Moment | null} */ (null));
  const [lastFind, setLastFind] = useState(/** @type {Moment | null} */ (null));
  const [traced, traceWallet] = useState(null);
  const [restarts, setRestarts] = useState(0);
  const inspectPayment = useFlights(session, blockMoment, !!panorama);
  useEffect(() => followBlocks(session, (events, movements) => {
    for (const event of events) {
      if (event.type === 'block-accepted') {
        const winnerKey = session.getSnapshot().balances.find(row => row.isMiner && row.name === event.winner)?.publicKey;
        const payments = event.block.transactions.slice(1).map(session.getSnapshot().describeTx);
        const found = { payments, hash: event.block.hash, index: event.index, winnerKey, movements,
          changes: event.demo ? [] : [event.retarget && { kind: 'difficulty', index: event.index + 1 },
            event.halved && { kind: 'halving', index: event.index }].filter(Boolean) };
        setLastFind(found);
        setBlockMoment(found);
      } else if (event.type === 'block-tampered' && event.applied) {
        // Only an edit the chain applied opens the repair and the chain checks.
        setLastFind(null);
        setBlockMoment(null);
        setRepairFocus(event.blockIndex);
        setHealthOpen(true);
        setInspection({ index: event.blockIndex });
      } else if (event.type === 'block-remined' || event.type === 'edit-undone') {
        setLastFind(null);
        setBlockMoment(null);
        const failed = session.getSnapshot().blockStatus.find(check => check.status !== 'valid');
        setRepairFocus(failed?.index ?? null);
        setInspection(failed ? { index: failed.index } : null);
      } else if (event.type === 'reset') {
        setInspection(null);
        setHealthOpen(false);
        setSelectedIndex(null);
        setPaymentFocus(null);
        setDetailsOpen(false);
        setRepairFocus(null);
        setBlockMoment(null);
        setLastFind(null);
        traceWallet(null);
        setRestarts(count => count + 1);
        setDismissedNotes(new Set());
      }
    }
  }), [session, setSelectedIndex, setDetailsOpen, setRepairFocus, setHealthOpen, setInspection, setDismissedNotes]);
  useEffect(() => {
    if (!blockMoment) return;
    return afterMoment(2400, () => setBlockMoment(null));
  }, [blockMoment]);
  // Nothing clicked follows the newest block; a click holds a block until it is clicked again.
  const onSelect = index => {
    setRepairFocus(null);
    setSelectedIndex(current => (current === index ? null : index));
  };
  const inspect = index => {
    openEvidence();
    (panorama?.inspect ?? onSelect)(index);
  };
  const onToggleHealth = () => {
    setInspection(null);
    setHealthOpen(open => !open);
  };
  const onDismissNote = key => setDismissedNotes(current => new Set(current).add(key));
  const openChainLab = () => onNavigate?.('chain-lab', 'repair');
  const openMiner = name => onOpen?.({ kind: 'miner', name });
  // A repair shows its block only while the chain is invalid; a click on a tile outranks it.
  const shownIndex = panorama ? panorama.index : !chainValid && repairFocus !== null ? repairFocus : selectedIndex;
  const held = shownIndex !== null && shownIndex === selectedIndex;
  const narrow = useSyncExternalStore(...NARROW);
  const compact = useSyncExternalStore(...SHORT) || narrow;
  const [chainView, setChainView] = useState(readChainView);
  // The introduction draws the link between two blocks, and only the row shows them side by side.
  const showList = narrow && chainView === 'list' && !panorama?.introducing;
  const [network, setNetwork] = useState(null);
  // Switching representation is no new block (returning to the workbench mounts without one).
  const [momentCompact, setMomentCompact] = useState(compact);
  if (momentCompact !== compact) {
    setMomentCompact(compact);
    setBlockMoment(null);
  }
  const height = blocks.length - 1;
  const fresh = height === 0 && memPool.length === 0 && !busy;
  const views = useMemo(() => buildBlockViews({ blocks, blockStatus, participants, tamperedEdits }),
    [blocks, blockStatus, participants, tamperedEdits]);
  const repair = repairOf(blockStatus, tamperedEdits);
  // The existing re-mine API accepts this block, but correctly refuses any
  // descendants of an invalid signature. Test only the tip; validity never changes.
  const signatureTest = repair?.undoOnly && repair.reason === 'signature' && repair.stuck === height &&
    blockStatus.slice(0, height).every(check => check.status === 'valid') &&
    blockStatus[height]?.status === 'hash-mismatch' ? height : null;
  const keyFigures = keyFiguresOf({ blocks, difficulty, blockReward, nextBlock, halvingInterval, targetSeconds });
  const events = useMemo(() => chainEventsOf({ blocks, difficulty }), [blocks, difficulty]);
  const nextIndex = blocks.length;
  const repairIndex = busy ? remining : repair?.next;
  const nextCardCount = repairIndex != null ? Math.max(0, blocks[repairIndex].transactions.length - 1) : template.included.length;

  const mode = busy ? 'mining' : repair ? 'repair' : fresh && !panorama ? 'fresh' : 'idle';
  /** @type {import('./blockView').Candidate} */
  const candidate = {
    index: nextIndex, difficulty, txCount: template.included.length,
    state: minesNew ? 'mining' : repair ? 'paused' : mode,
    repeating,
    start: busy || repeating || repair || !chainValid ? null : mode === 'fresh' ? startDemo : actions.mine,
    elapsedMs: progress.total?.elapsedMs, attempts: progress.total?.iterations, slow: busy && settings.slowMotion
  };
  const miners = participants.filter(p => p.isMiner && p.minerEnabled)
    .map(p => ({ name: p.name, hashpower: p.hashpower, color: colorOf(p.colorKey) ?? undefined }));
  const race = busy ? {
    perMiner: progress.perMiner, attempts: progress.total?.iterations ?? 0, elapsedMs: progress.total?.elapsedMs ?? 0,
    targetSeconds, winner: raceWinner
  } : repeating && !repair && lastRound ? { ...lastRound, targetSeconds, over: true } : null;
  // One rate rule (minerDetailsModel.rateOf): a miner's smoothed rate of the running race, else
  // of the last round; none before its first race.
  const rateFor = name => {
    const last = progress.perMiner[name] ?? lastRound?.perMiner?.[name];
    return last ? rateOf(last) : undefined;
  };

  const selected = shownIndex !== null && blocks[shownIndex] ? shownIndex : height;
  const pinned = panorama ? panorama.index !== null : held && selected === shownIndex;
  const block = blocks[selected];
  // Both virtual windows keep the selected block. Wait for its number to mount
  // in the new view (the list loads on demand), then consume the switch once.
  const anchorHash = narrow && !busy && !repeating && block?.hash;
  const switched = useRef(null);
  const switchView = view => {
    storeChainView(view);
    const show = () => {
      switched.current = anchorHash;
      setBlockMoment(null);
      setChainView(view);
    };
    openTimeline(view === 'list' ? show : undefined);
    if (view !== 'list') show();
  };
  // The switch sits in another place in each view. Hand on the focus it has at the moment it is replaced.
  const switchFocus = useRef(false);
  const switchRef = useCallback(node => {
    if (switchFocus.current && focusIsFree()) node.focus({ preventScroll: true });
    switchFocus.current = false;
    return () => { switchFocus.current = document.activeElement === node; };
  }, []);
  // A wider window takes the switch away: a later one has nothing to do with it.
  useLayoutEffect(() => { if (!narrow) switchFocus.current = false; }, [narrow]);
  const numberRef = useCallback(node => {
    if (!node || !switched.current) return;
    const same = switched.current === anchorHash;
    switched.current = null;
    const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!same || reduced()) return;
    const mark = () => node.animate?.([{ color: 'var(--blue)', scale: '1.15', boxShadow: '0 0 0 2px var(--blue-line)' }, {}], 360);
    if (!globalThis.IntersectionObserver) { mark(); return; }
    // A held block can be hundreds of rows below the fold. Leave scrolling
    // to the reader and mark it only when its number actually comes into view.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (!reduced()) mark();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [anchorHash]);
  const selectedView = views[selected];
  const selectedBlock = block ? {
    index: selected, hash: block.hash, previousHash: block.previousHash, txRoot: block.txRoot, anchor: selectedView?.anchor ?? null, nonce: block.nonce, bits: block.bits, difficulty: block.difficulty,
    isNewest: selected === height && selected > 0, miner: selectedView?.isGenesis ? null : selectedView?.minerName, minerKey: selectedView?.minerKey,
    volume: selectedView.volume, fees: selectedView.fees, time: selectedView.time,
    seconds: selectedView?.seconds, tries: lastRound?.index === selected ? lastRound.attempts : undefined,
    reward: describeTx(block.transactions[0]).amount, signedBy: signerOf(describeTx(block.transactions[0])),
    transactions: block.transactions.map(tx => {
      const view = describeTx(tx);
      return { from: view.from, to: view.to, amount: view.amount, reference: view.memo, spentIn: view.outputs[0]?.spentIn };
    })
  } : null;
  const edits = tamperedEdits.filter(edit => edit.blockIndex === selected);

  // Miners first, then the other wallets in their creation order.
  const wallets = [...balances].sort((a, b) => Number(b.isMiner) - Number(a.isMiner)).map(wallet => {
    const participant = participants.find(p => p.publicKey === wallet.publicKey);
    return { won: Boolean(blockMoment?.winnerKey && blockMoment.winnerKey === wallet.publicKey),
      shift: blockMoment?.movements.get(wallet.publicKey), name: wallet.name, balance: wallet.balance, isMiner: wallet.isMiner, blocksWon: participant?.blocksWon ?? 0, colorKey: participant?.colorKey,
      hashrate: wallet.isMiner ? rateFor(wallet.name) : undefined };
  });
  // The mempool as the next block's miner sees it: what fits first, in block order, then
  // what waits, the highest fee rate first (blockTemplate in lib/blockchain.js).
  const pending = [...template.included, ...template.waiting].map(index => {
    const tx = memPool[index];
    const view = describeTx(tx);
    const entry = template.entries[index];
    return { id: view.txid, tx, from: view.from, to: view.to, amount: view.amount, reference: view.memo, inputs: view.inputs.length,
      change: view.change, fee: view.fee, size: view.size, rate: entry?.rate ?? null, waits: template.reasons[index] ?? null };
  });
  const incoming = panorama ? null : incomingPayments(pending);
  const replay = !busy && chainValid && !blockMoment && lastFind && lastFind.hash === blocks.at(-1)?.hash
    ? () => setBlockMoment({ ...lastFind, changes: [], replay: !!panorama }) : null;
  const space = { bytes: template.bytes, capacity: template.space, included: template.included.length, total: memPool.length };
  const openFollowed = () => onOpen?.({ kind: 'transaction', txid: followedPayment.txid });
  let payment = null;
  if (lastRound?.manualTxid) {
    const blockIndex = lastRound.index;
    const included = blocks[blockIndex]?.transactions.find(tx => tx.createHash() === lastRound.manualTxid);
    if (included) {
      const view = describeTx(included);
      payment = { to: view.to, blockIndex, open: followedPayment?.txid === view.txid
        ? openFollowed : () => onOpen?.({ kind: 'transaction', view, blockIndex }) };
    } else {
      const waiting = pending.find(row => row.id === lastRound.manualTxid);
      if (waiting) payment = { to: waiting.to, blockIndex: null };
    }
  }
  const nextReward = (nextBlock.subsidy + template.fees) / 1e8;
  const confirmed = useMemo(() => {
    const recent = [];
    for (let index = blocks.length - 1; index > 0 && recent.length < 12; index--) {
      for (const tx of blocks[index].transactions) {
        const view = describeTx(tx);
        recent.push({ blockIndex: index, tx: view, amount: view.amount });
        if (recent.length === 12) break;
      }
    }
    return recent;
  }, [blocks, describeTx]);
  const blockTimes = useMemo(() => {
    const recent = [];
    for (let index = views.length - 1; index > 0 && recent.length < 8; index--) {
      const view = views[index];
      if (view.seconds !== null) recent.push({ index: view.index, seconds: view.seconds });
    }
    return recent;
  }, [views]);
  const workbenchCoach = coach?.view === 'workbench' ? coach : null;
  const firstPaymentReady = Boolean(lastRound?.demo && workbenchCoach?.mission === 'send-first-coin' &&
    workbenchCoach.target === 'workbench.new-transaction');
  async function startDemo(button) {
    const origin = document.activeElement;
    const result = await actions.startDemo();
    if (!result.ok || workbenchCoach?.target !== 'workbench.start-demo') return;
    requestAnimationFrame(() => {
      // WebKit can focus the workbench instead of a clicked button. Keep any later focus change.
      const focused = document.activeElement;
      // The candidate's start button unmounts while mining, which leaves the focus without a place.
      if (focused !== origin && focused !== button && !(focusIsFree() && !button.isConnected)) return;
      const next = document.querySelector('[data-coach-target="workbench.new-transaction"].is-active button');
      if (!next) return;
      // Focusing alone can put the button at the bottom of a phone, with the explanation below the viewport.
      const recap = document.getElementById(next.getAttribute('aria-describedby')?.split(' ')[0] ?? '');
      const top = next.getBoundingClientRect().top;
      const bottom = (recap ?? next).getBoundingClientRect().bottom;
      if (top < 0 || bottom > window.innerHeight) next.scrollIntoView?.({ block: 'center' });
      next.focus({ preventScroll: true });
    });
  }
  const selectedTransactions = selectedBlock ? (blocks[selected]?.transactions ?? []).map(describeTx) : [];
  const repairOrder = repair && !repair.undoOnly ? repair.order : [];

  // One comparison across row, list and block details. This is not a pinned
  // block: reading a check must not open the inspector or change a lesson.
  const checked = views[inspection?.index];
  const checks = {
    index: checked?.index, kind: checked && (inspection.kind ?? checkFor(checked)), inspection,
    open(index, kind) {
      if (!index || !views[index]) return;
      if (!document.activeElement?.closest('.chain-evidence')) origin.current = document.activeElement;
      openEvidence(() => {
        if (pinned && selected !== index) inspect(index);
        setHealthOpen(true);
        setInspection({ index, kind, focus: true });
      });
    },
    payment(tx) {
      const blockIndex = checked.index;
      onOpen?.({ kind: 'transaction', blockIndex, view: describeTx(blocks[blockIndex].transactions[tx]) });
    },
    choose(kind) {
      if (kind !== checks.kind) setInspection({ index: checked.index, kind });
    },
    close() {
      setInspection(null);
      const button = origin.current;
      const fallback = document.querySelector('.pan-inspector .selected-block-jumps button') ?? document.querySelector('.wb-band .chain-band-health-sum');
      (button?.isConnected && button !== document.body ? button : fallback)?.focus();
    }
  };
  useImperativeHandle(showFailure, () => () => checks.open(blockStatus.findIndex(check => check.status !== 'valid')));
  useImperativeHandle(showPayment, () => (index, txid) => {
    if (document.querySelector('dialog[open]')) return;
    const temporary = followedPayment?.blockIndex != null && document.activeElement?.closest('.mempool-card-list, .next-block-payment');
    if (index != null || temporary || focusIsFree()) paymentMarker.current?.focus({ preventScroll: index != null });
    if (index == null || followedPayment?.txid !== txid || followedPayment.blockIndex !== index) return;
    setRepairFocus(null);
    if (panorama) panorama.inspect(index);
    else setSelectedIndex(index);
    setPaymentFocus({ index, txid });
  });
  const evidence = healthOpen && checked && !checked.isGenesis && <Suspense fallback={null}>
    <ChainEvidence key={checked.index} views={views} checks={checks} focus={inspection.focus} />
  </Suspense>;
  const inInspector = panorama?.index != null && selected === checked?.index;

  // Free play shares one disclosure across the chain and the race. Lessons keep their inline figures.
  const details = panorama && {
    open: detailsOpen,
    panel: (
      <div className="chain-fold" inert={!detailsOpen}>
        <div>
          <div id={detailsId} className="chain-details">
            <KeyFigures keyFigures={keyFigures} />
            {!repair && <span>{t('#{n} reward incl. fees', { n: nextIndex })} · <b>{formatAmount(nextReward)}</b></span>}
          </div>
        </div>
      </div>
    )
  };
  // Keep the experiment outside the responsive band so rotating a phone or
  // returning to the desk never remounts it. No ledger data enters the model.
  const bandTools = <>
    {narrow && <ChainViewSwitch ref={switchRef} view={chainView} onChange={switchView} />}
    {panorama && <button className="chain-details-toggle" aria-label={t('Details for the chain')} aria-controls={detailsId}
      aria-expanded={detailsOpen} onClick={() => setDetailsOpen(open => !open)} {...!detailsOpen && hint('chain.details')}
      onKeyDown={event => { if (event.key === 'Escape') setDetailsOpen(false); }}>
      <ChevronIcon />{t('Details')}
    </button>}
    <button className="wb-network" aria-haspopup="dialog" {...hint('chain.network')} onClick={() => {
      if (busy || repeating) actions.pause();
      setNetwork('visible');
    }}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M6 4h8M5 6l4 8M15 6l-4 8" /><circle cx="4" cy="4" r="2.5" /><circle cx="16" cy="4" r="2.5" /><circle cx="10" cy="16" r="2.5" />
      </svg>{t('Network')}
    </button>
  </>;
  const Inspector = panorama?.Inspector;
  const Pool = panorama?.Pool ?? MempoolCard;
  const txHeading = useRef(null);
  const headerHeading = useRef(null);
  const selection = (
    <SelectedBlockCard checks={checks}
      evidence={inInspector && evidence} block={selectedBlock} status={blockStatus[selected]} prevHash={blocks[selected - 1]?.hash ?? null}
      edit={edits.length ? edits : null} onOpenChainLab={openChainLab} txHeading={txHeading} headerHeading={headerHeading}
      onTamper={actions.tamper} onUndo={actions.undo} coach={workbenchCoach}>
      <BlockTransactions headingRef={txHeading} people={wallets} onInspect={inspectPayment} key={`transactions-${selected}`} transactions={selectedTransactions} issue={selectedView.issue} editedTx={edits.map(edit => edit.txIndex)}
        focusPayment={paymentFocus?.index === selected ? paymentFocus : null} onFocused={setPaymentFocus}
        onProve={transactionIndex => onOpen?.({ kind: 'proof', blockIndex: selected, transactionIndex })}
        onOpenDetails={view => onOpen?.({ kind: 'transaction', view, blockIndex: selected })} />
      <BlockHeader headingRef={headerHeading} block={block} isGenesis={selected === 0} />
    </SelectedBlockCard>
  );
  return (
    <>
    {error && <div role="alert" className="wb-error">{miningFailure(error)}</div>}
    {network && <Activity mode={network}>
      <Suspense fallback={<p role="status" data-loading className="card-kit-sr">{t('Loading network…')}</p>}>
        <NetworkReplay panorama demo de={locale() === 'de'} languageSwitch={<LanguageSwitch />} close={() => setNetwork('hidden')} />
      </Suspense>
    </Activity>}
    {!panorama && <KeyFigureBar keyFigures={keyFigures} height={height} />}
    <Band list={showList} view={chainView} open={healthOpen}>
      {showList ? (
        <Suspense fallback={<p role="status" data-loading>{t('Loading blocks…')}</p>}><ChainTimeline numberRef={numberRef} evidence={!inInspector && evidence} checks={checks} details={details} views={fresh ? views.slice(0, 1) : views} candidate={candidate} selectedIndex={selected} pinned={pinned} onSelect={inspect}
          onOpenChainLab={openChainLab} keyFigures={keyFigures} foundHash={blockMoment?.replay ? null : blockMoment?.hash} healthOpen={healthOpen} onToggleHealth={onToggleHealth}
          coach={workbenchCoach} repairOrder={repairOrder} viewSwitch={bandTools} /></Suspense>
      ) : (
        <ChainBand numberRef={numberRef} evidence={!inInspector && evidence} checks={checks} title={title} details={details} views={fresh ? views.slice(0, 1) : views} candidate={candidate} selectedIndex={selected} pinned={pinned} onSelect={inspect}
          keyFigures={keyFigures} events={fresh ? {} : events} foundHash={blockMoment?.replay ? null : blockMoment?.hash} healthOpen={healthOpen} onToggleHealth={onToggleHealth}
          coach={workbenchCoach} repairOrder={repairOrder} compact={compact}
          viewSwitch={bandTools} />
      )}
    </Band>
    <div className={panorama ? 'wb-grid' : 'wb-grid is-stepped'}>
      {Inspector && panorama.index === selected && <Inspector block={selectedBlock} onClose={() => panorama.inspect(null)}>{selection}</Inspector>}
      <div className="wb-next" data-tour="next" data-win={!busy && lastRound?.index === blockMoment?.index ? blockMoment?.hash : undefined}>
        <NextBlockCard nextBlock={nextBlock} panorama={!!panorama} detailsOpen={detailsOpen} mode={mode} index={repairIndex ?? nextIndex} txCount={nextCardCount}
          reward={panorama ? nextReward : nextBlock.subsidy / 1e8} difficulty={difficulty} onDifficulty={actions.setDifficulty} loweringStartsNewChain={loweringStartsNewChain} autoMine={settings.autoMine} onAutoMine={actions.setAutoMine} repeating={repeating}
          onStartDemo={startDemo} onMine={actions.mine} onPause={actions.pause} onRemine={actions.remine}
          repair={repair ? { ...repair, onUndo: actions.undo, signatureTest, explain: () => checks.open(repair.stuck ?? repair.next) } : null} miners={miners} race={race} lastRound={lastRound} payment={payment}
          backedMiner={backedMiner} onBack={actions.backMiner} coach={workbenchCoach} suggestion={suggestion}
          onCreateMiner={actions.createMiner} participants={participants} restarts={restarts} openMinerName={openMinerName} onShare={actions.setMinerShare} onOpenMiner={openMiner} slowMotion={busy && settings.slowMotion} onSlowMotion={actions.setSlowMotion} minersFull={!canAddMiner}
          signature={!panorama && <MinerName identity={identity} rows={boardRows} locked={busy} />} />
      </div>
      <div className="wb-mempool" data-tour="mempool">
        <Pool paused={!!repair} onExplain={repair ? () => checks.open(repair.next) : null} {...(panorama && { moment: blockMoment, onOpen, replay: lastFind?.payments.length ? replay : null })} traced={traced} people={wallets} transactions={pending} space={space} showSpace={!panorama || detailsOpen} nextIndex={nextIndex} mining={minesNew} remining={remining}
          participants={participants.map(({ publicKey, name }) => ({ publicKey, name }))}
          coinName={coinName} reward={nextReward} onCreateTransaction={actions.createTransaction}
          onPreviewTransaction={previewTransaction} onOpenTransaction={(/** @type {Transaction} */ tx, origin) => onOpen?.({ kind: 'transaction', tx, origin, blockIndex: null })}
          followed={followedPayment && { payment: followedPayment, openRef: paymentMarker,
            onOpen: openFollowed,
            onStop: () => actions.followPayment(null) }}
          autoTransact={settings.autoTransact} onAutoTransact={actions.setAutoTransact}
          newTxGlow={!busy && !repair && !fresh} firstPaymentReady={firstPaymentReady} coach={workbenchCoach} />
      </div>
      <div className="wb-wallets" data-tour="wallets">
        <WalletsCard onReplay={panorama ? null : replay} trace={traceWallet} incoming={incoming} pulse={blockMoment?.hash}
          wallets={wallets} coinName={coinName} onOpenWallet={name => onOpen?.({ kind: 'wallet', name })} onCreateWallet={actions.createWallet} />
      </div>
      {!panorama && <div className="wb-selected" data-tour="block">
        <Suspense fallback={<p role="status" data-loading>{t('Loading block details…')}</p>}>{selection}</Suspense>
      </div>}
      {!panorama && <div className="wb-activity">
        <Suspense fallback={null}><ActivityCard people={wallets} confirmed={confirmed} blockTimes={blockTimes} targetSeconds={targetSeconds} /></Suspense>
      </div>}
    </div>
    <WorkbenchNotes key={blocks[1]?.hash ?? 'fresh'} events={events} blocks={blocks} halvingInterval={halvingInterval}
      targetSeconds={targetSeconds} coinName={coinName} blockMoment={blockMoment} dismissed={dismissedNotes} onDismiss={onDismissNote} />
    </>
  );
}
