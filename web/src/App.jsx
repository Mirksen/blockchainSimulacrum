import { t, useLanguage } from './i18n.js';
import { learningLink, lessonHash } from './lib/learningLinks';
import { captureBlockProof } from './lib/workbenchProof';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useWorkbenchSession } from './hooks/useWorkbenchSession';
import { useMinerIdentity } from './hooks/useMinerIdentity';
import { coinNameFor, DEFAULT_COIN_NAME } from './lib/coinName';
import { useMissionProgress } from './hooks/useMissionProgress';
import { useIntroduction } from './components/introduction/useIntroduction';
import { useTrackedScreen } from './hooks/useTrackedScreen';
import { playMiningSuccessSound, playRecordSound, unlockMiningAudio } from './lib/sound';
import { ownRow, recordOf } from './lib/records';
import { leadingZeros } from './lib/poolProof';
import { telemetry } from './lib/telemetry';
import * as missions from './lib/missions';
import * as startChoice from './lib/startChoice';
import * as tour from './lib/tour';
import { evidenceOf } from './lib/missionEvidence';
import { PHONE } from './hooks/media';
import { TopBar } from './components/workbench/TopBar';
import { LeaderboardTicker } from './components/workbench/LeaderboardTicker';
import { FindNotice } from './components/workbench/FindNotice';
import { UsageConsent } from './components/UsageConsent';
import Panorama, { RestartDialog } from './components/workbench/Panorama';
import { MissionRail } from './components/workbench/MissionRail';
import { focusIsFree, keepFocus } from './lib/keepFocus';
import { showTheme } from './lib/showTheme';
import { hasFlag, RAIL_KEY, readFlag, STEPS_KEY, writeFlag } from './lib/storedFlags';
import { LEADERBOARD_REFRESH_MS, minerProfileHash, POOL_HASH } from './lib/poolApi';
import { colorOf } from './components/workbench/minerColors';
import { HintLayer } from './components/HintLayer';
import './index.css';

// Panorama owns the simulator. Keep the existing mission and telemetry id.
const StartChoice = lazy(() => import('./components/StartChoice').then(module => ({ default: module.StartChoice })));
const MinerDrawer = lazy(() => import('./components/workbench/MinerDetails').then(module => ({ default: module.MinerDrawer })));
const RecordCelebration = lazy(() => import('./components/workbench/RecordCelebration').then(module => ({ default: module.RecordCelebration })));
const LowerDifficultyDialog = lazy(() => import('./components/workbench/LowerDifficultyDialog').then(module => ({ default: module.LowerDifficultyDialog })));
const SettingsDialog = lazy(() => import('./components/workbench/SettingsDialog').then(module => ({ default: module.SettingsDialog })));
const WorkbenchTour = lazy(() => import('./components/workbench/WorkbenchTour').then(module => ({ default: module.WorkbenchTour })));
const TransactionDetailsModal = lazy(() => import('./components/TransactionDetailsModal').then(module => ({ default: module.TransactionDetailsModal })));
const ParticipantDetailsModal = lazy(() => import('./components/ParticipantDetailsModal').then(module => ({ default: module.ParticipantDetailsModal })));
const loadHashLab = () => import('./components/HashLab');
const HashLab = lazy(() => loadHashLab().then(module => ({ default: module.HashLab })));
const ChainLab = lazy(() => import('./components/ChainLab').then(module => ({ default: module.ChainLab })));
const PoolPanel = lazy(() => import('./components/PoolPanel').then(module => ({ default: module.PoolPanel })));
const BasicsCourse = lazy(() => import('./components/basics/BasicsCourse').then(module => ({ default: module.BasicsCourse })));

const PageChallenge = lazy(() => import('./components/basics/PageChallenge').then(module => ({ default: module.PageChallenge })));

const INITIAL_CONFIG = {
  name: DEFAULT_COIN_NAME, miningDifficulty: 4, blockReward: 3.125, halvingEvent: 21,
  participants: ['Alice', 'Bob', 'Chris', 'Hal', 'Dorian', 'Laszlo'], miners: ['Hal', 'Dorian', 'Laszlo']
};
const VIEWS = { panorama: 'workbench', '': 'workbench', start: 'start', basics: 'basics', 'page-challenge': 'page-challenge', 'hash-lab': 'hash-lab', 'chain-lab': 'chain-lab', pool: 'pool' };
const LIGHT_KEY = 'proofofwork-light';
const VIEW_LABELS = { get start() { return t('Start'); }, get basics() { return t('Basics'); }, get 'page-challenge'() { return t('Page challenge'); }, get workbench() { return t('Panorama'); }, get 'hash-lab'() { return t('Hash lab'); }, get 'chain-lab'() { return t('Chain lab'); }, get pool() { return t('Leaderboard'); } };
// Views without the leaderboard ticker: the start question and the beginner course.
const QUIET_VIEWS = ['start', 'basics', 'page-challenge'];

const pathOfHash = () => (globalThis.location?.hash ?? '').replace(/^#\/?/, '');
// `#/pool/<name>` is the Leaderboard tab showing that miner's profile.
function profileFromHash() {
  const match = /^pool\/(.+)$/.exec(pathOfHash());
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}
function viewFromHash() {
  const path = pathOfHash();
  if (profileFromHash() !== null) return 'pool';
  return learningLink(path)?.view ?? (Object.hasOwn(VIEWS, path) ? VIEWS[path] : 'workbench');
}
// Empty: the coin follows the miner name again.
const COIN_NAME_KEY = 'proofofwork-coin-name';
function readCoinName() { try { return browserStorage()?.getItem(COIN_NAME_KEY) || null; } catch { return null; } }
function writeCoinName(name) { try { browserStorage()?.setItem(COIN_NAME_KEY, name ?? ''); } catch { /* storage may be blocked */ } }
const browserStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

// What a mission step's coach mark (or the end of the tour) focuses inside its element.
const STEP_CONTROL = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';

/** @returns {import('./components/workbench/CoachMark').Coach | null} */
function coachOf(active, step) {
  if (!active) return null;
  const label = active.mission.id === 'send-first-coin' || active.target !== active.step.target ? null
    : t('Step {p0} · {p1}', { p0: step + 1, p1: active.step.coach });
  return { mission: active.mission.id, view: active.view, target: active.target, label };
}

/** The view a click on a link opens in this window, or null. */
function followedHash({ target, button, metaKey, ctrlKey, shiftKey, altKey }) {
  const hash = target.closest?.('a[href^="#/"]')?.getAttribute('href');
  return hash && button === 0 && !(metaKey || ctrlKey || shiftKey || altKey) ? hash : null;
}

// A new page starts at its top at once, not when the lab has loaded: that would move what is already there.
// Back and Forward restore their own positions.
function startPage(request) {
  if (!(request?.start || request?.top) || document.querySelector('[data-tour-stop]')) return;
  if (request.start && !document.querySelector('dialog[open]')) document.getElementById('workbench')?.focus({ preventScroll: true });
  if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' });
}

// Mount inside the same Suspense boundary as the lesson. One animation frame
// after navigation is too early on the first load of a lab.
function StepFocus({ request }) {
  useEffect(() => {
    if (!request?.target || document.querySelector('[data-tour-stop]')) return;
    const element = document.querySelector('[data-coach-target="' + request.target + '"].is-active');
    element?.scrollIntoView?.({ block: 'center' });
    // A step that is still switched off waits for what stands before it: the text to roll, say.
    (element?.querySelector(STEP_CONTROL) ?? element?.closest('section')?.querySelector(STEP_CONTROL))?.focus({ preventScroll: true });
  }, [request]);
  return null;
}

function App() {
  useLanguage();
  const [theme, setTheme] = useState(() => readFlag(LIGHT_KEY) ? 'light' : 'dark');
  const [steps, setSteps] = useState(() => readFlag(STEPS_KEY));
  const [welcome, setWelcome] = useState(/** @returns {boolean | 'play'} */ () => {
    try { return browserStorage()?.getItem('proofofwork-panorama-intro') !== 'hide'; } catch { return true; }
  });
  const [muted, setMuted] = useState(false);
  const soundEnabled = useRef(true);
  const { progress, saved, report, choose, seen } = useMissionProgress(browserStorage());
  const [choice, setChoice] = useState(() => startChoice.load(browserStorage()));
  const [railCollapsed, setRailCollapsed] = useState(() => readFlag(RAIL_KEY, true));
  // Browsing missions must not change guidance, restart a lab or write a preference.
  const [previewRail, setPreviewRail] = useState(false);
  const desktopCollapsed = railCollapsed && !previewRail;
  const togglePreview = useCallback(() => setPreviewRail(open => !open), []);
  const resume = !railCollapsed && progress.completed.length > 0 && missions.activeMission(progress)?.view === 'basics';
  const [scene, setScene] = useState(() => {
    const link = learningLink(pathOfHash());
    return link?.view === 'basics' ? link.id : null;
  });
  const [focusRequest, setFocusRequest] = useState(null);
  const clickedLink = useRef(null);
  const [view, setView] = useState(viewFromHash);
  const [profile, setProfile] = useState(profileFromHash);
  const [find, setFind] = useState(null);
  // Null until the visitor names the coin in Settings; until then it follows the miner name.
  const [ownCoinName, setOwnCoinName] = useState(readCoinName);
  const [restarting, setRestarting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  // A manual lowering waits here until the learner confirms the new chain.
  const [lowerTo, setLowerTo] = useState(null);
  const [openPayment, setOpenPayment] = useState(null);
  const [blockTx, setBlockTx] = useState(null);
  const [walletDetails, setWalletDetails] = useState(null);
  // The miner (by public key, so a rename keeps it) whose drawer is open beside the
  // workbench (web/DESIGN.md, "Miner details").
  const [minerKey, setMinerKey] = useState(null);
  const [hasHashText, setHasHashText] = useState(false);
  const [workComparison, setWorkComparison] = useState(null);
  // Whether the learner explicitly started or hid guidance (the rail flag is stored).
  const [railChosen, setRailChosen] = useState(() => hasFlag(RAIL_KEY));
  const [proofSource, setProofSource] = useState(null);
  const [chainExperiment, setChainExperiment] = useState(() => {
    const link = learningLink(pathOfHash());
    return link?.view === 'chain-lab' && link.id ? link.id : missions.experimentOf(missions.activeMission(progress)?.id);
  });
  const [tourSeen, setTourSeen] = useState(() => tour.seen(browserStorage()));
  // 0 while the tour is closed, else the number of its current run.
  const [tourRun, setTourRun] = useState(0);
  const [tourView, setTourView] = useState(view);
  const pageName = view === 'chain-lab' ? missions.CHAIN_TABS.find(tab => tab.id === chainExperiment)?.name
    : view === 'basics' ? scene === 'bridge' ? t("Your words, Bitcoin's words") : missions.MISSIONS.find(m => m.id === scene)?.title
      : null;
  const title = [view === 'pool' ? profile : pageName, VIEW_LABELS[view], 'proofofwork.fyi'].filter(Boolean).join(' · ');
  useEffect(() => { document.title = title; }, [title]);
  useEffect(() => keepFocus(), []);
  // Below 768 px the top bar folds its tabs into the menu.
  const compact = useSyncExternalStore(...PHONE);
  const [panControls, setPanControls] = useState(null);
  const { session, snapshot } = useWorkbenchSession(INITIAL_CONFIG, { storage: browserStorage() });
  const { actions } = session;
  const [boardKey, setBoardKey] = useState(0);
  // The panel shares its answer with the ticker. Elsewhere the ticker reads summaries.
  const [board, setBoard] = useState(undefined);
  const boardRows = board?.allTime ?? null;
  const [record, setRecord] = useState(null);
  // A record is what the board gained between the rows before and after an accepted block of
  // this browser; the ticker's own refreshes and other miners' blocks celebrate nothing.
  const awaitingBoard = useRef(false);
  const lastRows = useRef(null);
  const signingName = useRef(null);
  // Who found which block, for the sentence of a first record.
  const winners = useRef(/** @type {Map<string, string>} */ (new Map()));
  const expectBoard = useCallback(() => { awaitingBoard.current = true; }, []);
  const onBlockAccepted = useCallback(() => { expectBoard(); setBoardKey(key => key + 1); }, [expectBoard]);
  const onBoard = useCallback(answer => {
    const rows = answer?.allTime;
    if (rows && awaitingBoard.current && lastRows.current) {
      const found = recordOf(ownRow(lastRows.current, signingName.current), ownRow(rows, signingName.current));
      if (found) {
        const best = rows.find(row => row.name === signingName.current)?.bestHash;
        const record = { ...found, winner: winners.current.get(best), name: signingName.current, id: Date.now() };
        // One that waits for the end of the introduction still says that somebody is new on the board.
        setRecord(waiting => (waiting?.kind === 'entered' && found.kind !== 'top' ? { ...record, kind: 'entered' } : record));
      }
    }
    // Only this refresh belongs to the acceptance, even if it failed or had no baseline.
    awaitingBoard.current = false;
    lastRows.current = rows ?? null;
    setBoard(answer);
  }, []);
  const identity = useMinerIdentity({ onAccepted: onBlockAccepted });
  const minerCoinName = coinNameFor(identity);
  const coinName = ownCoinName ?? minerCoinName;
  useEffect(() => { signingName.current = identity.signingName; }, [identity.signingName]);
  const { blocks, participants, balances, memPool, difficulty, halvingInterval, targetSeconds, run, progress: raceProgress,
    settings, luck, raceWinner, describeTx, saveState } = snapshot;
  const busy = run.kind !== 'idle';
  const { nextBlock, chainValid, blockStatus, previewTransaction } = snapshot;
  // Count only the uninterrupted valid prefix, including for wallet history.
  const firstFailure = blockStatus.findIndex(check => check.status !== 'valid');
  const validHeight = firstFailure < 0 ? blocks.length - 1 : firstFailure - 1;
  const showFailure = useRef(null);
  const showPayment = useRef(null);
  const followed = snapshot.followedPayment;
  const watching = openPayment !== null && followed?.txid === openPayment.id && !followed.missing;
  const closePayment = (index, txid) => {
    setOpenPayment(null);
    // Let the native dialog restore its opener first. A mined row may have
    // disappeared, in which case the persistent marker is its replacement.
    requestAnimationFrame(() => showPayment.current?.(index, txid));
  };
  const active = missions.activeStep(progress);
  const activeMission = active?.mission;
  const asksForPayment = active?.target === 'workbench.new-transaction';
  // Use the same spend plan as the form, including pending outputs and the fee for a one-satoshi payment.
  const needsFunds = useMemo(() => asksForPayment && chainValid &&
    !participants.some(({ name }) => previewTransaction(name, 1e-8)?.funded),
  [asksForPayment, chainValid, participants, previewTransaction]);
  const guide = missions.guideNewChain(active, { needsFunds, canStartDemo: nextBlock.height === 1 && memPool.length === 0, busy });
  const coach = railCollapsed || progress.review ? null : coachOf(guide, progress.step);
  const tone = startChoice.toneOf(choice);
  // The arrival tour opens by itself once, for a guided learner on the workbench with the
  // missions open and no dialog in the way; the menu starts it any time. It belongs to the
  // workbench: leaving the view ends it. Each run has its own number, so the menu restarts it.
  const dialogOpen = showSettings || lowerTo !== null || watching || Boolean(blockTx) || Boolean(walletDetails);
  if (tourView !== view) {
    setTourView(view);
    if (tourRun && view !== 'workbench') { setTourRun(0); setTourSeen(true); }
  }
  if (!tourRun && !tourSeen && view === 'workbench' && !railCollapsed && ['new', 'hash'].includes(choice) && !dialogOpen) setTourRun(1);
  const touring = tourRun > 0 && view === 'workbench';

  useEffect(() => { showTheme(theme, '--bg-2'); }, [theme]);
  useEffect(() => { actions.setSigner(identity.signer); }, [identity.signer, actions]);
  useEffect(() => startPage(focusRequest), [focusRequest]);
  const popped = useRef(null);
  useEffect(() => {
    const onHash = event => {
      // Browsers report one new address twice, the second time often a frame later. By then the
      // visitor may be typing, and the focus stays with them.
      const { hash } = globalThis.location;
      const again = event.type === 'hashchange' && popped.current === hash;
      popped.current = event.type === 'popstate' ? hash : null;
      if (again) return;
      setPreviewRail(false);
      // A history entry represents a page, never the transient window above it.
      setShowSettings(false);
      setWalletDetails(null);
      setOpenPayment(null);
      setBlockTx(null);
      setMinerKey(null);
      setLowerTo(null);
      setRestarting(false);
      setWelcome(false);
      // A window that closes with the page returns the focus to its opener first. A control
      // the visitor reached in the meantime keeps it.
      const from = document.querySelector('dialog[open]') ? null : document.activeElement;
      globalThis.requestAnimationFrame?.(() => {
        if (from && document.activeElement !== from && !focusIsFree()) return;
        document.getElementById('workbench')?.focus({ preventScroll: true });
      });
      const link = learningLink(pathOfHash());
      setScene(link?.view === 'basics' ? link.id : null);
      // A followed link opens its page at the top; Back and Forward keep their own positions.
      setFocusRequest(clickedLink.current === hash ? { start: true } : null);
      clickedLink.current = null;
      if (link?.view !== 'chain-lab' || !railCollapsed) setProofSource(null);
      if (link?.view === 'chain-lab') {
        const next = link.id ?? (proofSource && railCollapsed ? 'merkle' : missions.experimentOf(activeMission?.id));
        if (!railCollapsed && chainExperiment !== next) report({ type: 'fork_reset' });
        setChainExperiment(next);
      }
      setView(viewFromHash());
      setProfile(profileFromHash());
    };
    globalThis.addEventListener('hashchange', onHash);
    globalThis.addEventListener('popstate', onHash);
    return () => {
      globalThis.removeEventListener('hashchange', onHash);
      globalThis.removeEventListener('popstate', onHash);
    };
  }, [activeMission, chainExperiment, proofSource, railCollapsed, report]);
  useTrackedScreen(profile ? 'miner-profile' : view);
  const matchingExperiment = view !== 'chain-lab' ||
    (!proofSource && chainExperiment === missions.experimentOf(active?.mission.id));
  const visibleMission = !railCollapsed && !progress.review && !touring && active?.view === view && matchingExperiment ? active.mission : null;
  const visibleStep = visibleMission ? active.step : null;
  const { enabled: usageSharing } = useSyncExternalStore(telemetry.subscribe, telemetry.getSnapshot);
  useEffect(() => { if (usageSharing && visibleMission?.view !== 'basics') seen(visibleMission, visibleStep); }, [usageSharing, visibleMission, visibleStep, seen]);
  const tourTracking = useRef(/** @type {{ active: boolean, reason: 'done' | 'skip' | 'empty' | 'left_view' }} */ ({ active: false, reason: 'left_view' }));
  useEffect(() => {
    if (tourTracking.current.active === touring) return;
    tourTracking.current.active = touring;
    if (touring) {
      tourTracking.current.reason = 'left_view';
      void telemetry.track('tour_started');
    } else {
      void telemetry.track('tour_ended', { reason: tourTracking.current.reason });
    }
  }, [touring]);
  useEffect(() => { if (tourSeen) void tour.markSeen(browserStorage()); }, [tourSeen]);
  useEffect(() => {
    if (!find) return;
    const timer = setTimeout(() => setFind(null), 3600);
    return () => clearTimeout(timer);
  }, [find]);

  // What the session did: the notice of a found block with its sound, the lowering dialog and the
  // mission reports, all from its events.
  useEffect(() => session.subscribe((events, after) => {
    for (const event of events) {
      if (event.type === 'block-accepted' || event.type === 'block-remined') {
        const mined = event.type === 'block-accepted';
        winners.current.set(event.block.hash, event.winner);
        setFind({ id: event.block.hash, winner: event.winner, index: mined ? event.index : event.blockIndex, zeros: leadingZeros(event.block.hash), name: signingName.current, mined });
        void playMiningSuccessSound(soundEnabled.current);
      }
      if (event.type === 'reset') { setFind(null); setOpenPayment(null); }
      // A manual lowering waits for the learner to confirm the new chain (ADR 0004).
      if (event.type === 'difficulty-needs-reset') setLowerTo(event);
      if (!railCollapsed || event.type === 'reset' || event.type === 'edit-undone') {
        for (const evidence of evidenceOf(event, after)) report(evidence);
      }
    }
  }), [session, report, railCollapsed]);
  const navigate = useCallback(/** @type {import('./lib/learningLinks').Navigate} */ ((next, lesson) => {
    setPreviewRail(false);
    // The control that was pressed keeps the focus where it stays, as the tabs do.
    setFocusRequest({ top: true });
    setScene(next === 'basics' ? lesson : null);
    // A copied block belongs to this free lab visit. Switching experiments
    // preserves it until the learner leaves, starts guidance or chooses the example.
    if (next !== 'chain-lab' || (lesson && !railCollapsed)) setProofSource(null);
    if (next === 'chain-lab' && lesson) setChainExperiment(lesson);
    const hash = next === 'workbench' ? '#/' : lessonHash(next, lesson);
    if (globalThis.location.hash !== hash) globalThis.history.pushState(null, '', hash);
    setView(next);
    setProfile(null);
  }), [railCollapsed]);
  const openView = (/** @type {Parameters<typeof navigate>[0]} */ next) =>
    next === 'chain-lab' ? navigate(next, chainExperiment) : next === 'basics' ? navigate(next, null) : navigate(next);
  const openProfile = useCallback(name => {
    const hash = minerProfileHash(name);
    if (globalThis.location.hash !== hash) globalThis.history.pushState(null, '', hash);
    setView('pool');
    setProfile(name);
  }, []);
  const closeProfile = useCallback(() => {
    if (globalThis.location.hash !== POOL_HASH) globalThis.history.pushState(null, '', POOL_HASH);
    setProfile(null);
  }, []);

  const changeTheme = next => { writeFlag(LIGHT_KEY, next === 'light'); setTheme(next); void telemetry.track('settings_changed', { setting: 'theme', value: next }); };
  const prepareSound = () => { if (soundEnabled.current) void unlockMiningAudio(); };
  const changeMuted = next => {
    soundEnabled.current = !next; // Also applies to a search already in flight.
    setMuted(next);
    if (!next) void unlockMiningAudio(); // Resume while the Sound click is trusted.
    void telemetry.track('settings_changed', { setting: 'sound', value: !next });
  };
  const showMe = () => {
    if (!guide) return;
    if (railCollapsed) expandRail();
    if (guide.view === 'chain-lab') navigate(guide.view, missions.experimentOf(guide.mission.id));
    else if (guide.view === 'basics') navigate(guide.view, view === 'basics' ? guide.mission.id : null);
    else navigate(guide.view);
    setFocusRequest({ target: guide.target });
  };
  const openTour = () => {
    navigate('workbench');
    setTourRun(run => run + 1);
  };
  // Done, Skip tour or Escape: seen for good, and focus goes where the active step needs the
  // learner, or to the workbench.
  const endTour = reason => {
    tourTracking.current.reason = reason;
    setTourRun(0);
    setTourSeen(true);
    if (reason === 'empty') return;
    const target = coach?.view === 'workbench' ? coach.target : null;
    requestAnimationFrame(() => {
      const control = target ? document.querySelector(`[data-coach-target="${target}"]`)?.querySelector(STEP_CONTROL) : null;
      control?.focus();
      if (!control || document.activeElement !== control) document.getElementById('workbench')?.focus();
    });
  };
  const expandRail = () => {
    setPreviewRail(false);
    setProofSource(null);
    writeFlag(RAIL_KEY, false);
    setRailCollapsed(false);
    setRailChosen(true);
  };
  const hideRail = () => {
    writeFlag(RAIL_KEY, true);
    setRailCollapsed(true);
    setRailChosen(true);
  };
  // The answer to the start question: remembered, its skips replace those of an earlier
  // answer, and the learner lands on the first scene of the course or on the workbench.
  const chooseStart = next => {
    void startChoice.save(browserStorage(), next);
    setChoice(next);
    void telemetry.track('start_chosen', { choice: next });
    choose(next);
    if (next === 'play') {
      // Only this choice changes a pending welcome. Stored choices do not bypass a first introduction.
      if (welcome) setWelcome('play');
      if (!railCollapsed) hideRail();
      navigate('workbench');
    } else {
      expandRail();
      // The course opens its active scene, or its first one for a learner who is past it.
      navigate('basics', null);
    }
    setFocusRequest({ start: true });
  };
  // Continue in the course: on to the step that is active now, or back to free play.
  const afterBasics = railCollapsed ? null : guide;
  const continueFromBasics = () => {
    if (afterBasics) showMe();
    else navigate('workbench');
    // A new mission starts at its title, not at its button.
    setFocusRequest({ start: true });
  };

  const confirmLower = () => {
    setLowerTo(null);
    actions.reset({ difficulty: lowerTo.to, ...(lowerTo.challenge && { challenge: true }) });
  };

  const wallet = walletDetails && participants.find(p => p.name === walletDetails);
  const openMiner = name => setMinerKey(participants.find(p => p.name === name && p.isMiner)?.publicKey ?? null);
  // What the workbench opens: a proof, a transaction, a wallet or a miner's drawer.
  const open = (/** @type {import('./components/workbench/Workbench').Opened} */ target) => {
    if (target.kind === 'proof') {
      const block = blocks[target.blockIndex];
      if (!block?.transactions[target.transactionIndex]) return;
      setProofSource(captureBlockProof(block, target.blockIndex, describeTx, target.transactionIndex));
      setChainExperiment('merkle');
      navigate('chain-lab', null); // The experiment set above; naming it would drop the proof.
    } else if (target.kind === 'transaction') {
      if (target.txid || target.blockIndex === null) {
        const id = target.txid ?? target.tx.createHash();
        if (actions.followPayment(id).ok) setOpenPayment({ id, origin: target.origin });
      } else setBlockTx({ transaction: target.view, blockIndex: target.blockIndex });
    } else if (target.kind === 'wallet') setWalletDetails(target.name);
    else if (target.kind === 'miner') openMiner(target.name);
  };
  const racingMiners = participants.filter(p => p.isMiner && p.minerEnabled)
    .map(p => ({ name: p.name, hashpower: p.hashpower, colorKey: p.colorKey, color: colorOf(p.colorKey) ?? undefined }));
  const shareOfMiner = miner => Math.round(miner.hashpower / racingMiners.reduce((sum, m) => sum + m.hashpower, 0) * 100);
  const found = minerKey && participants.find(p => p.publicKey === minerKey && p.isMiner);
  const drawerMiner = found ? { ...found, color: colorOf(found.colorKey) ?? undefined } : null;
  // Free play suggests the next workbench mission once, after block #1, to a learner who never
  // opened or hid the missions; opening them shows its coach mark.
  const suggestion = railCollapsed && !railChosen && blocks.length > 1 && activeMission?.view === 'workbench'
    ? { title: missions.textOf(activeMission.title, tone), onOpen: expandRail } : null;
  // missions.js names the active mission's screen and lesson. A collapsed rail means free play:
  // the labs open without the mission lesson.
  const activeScreen = missions.screenOf(activeMission?.id);
  const hashLesson = !railCollapsed ? activeScreen.lesson : undefined;
  // Every Chain lab mission takes its coaching and evidence from the lab, which forwards only the
  // evidence of the mission's own experiment.
  const chainLesson = !railCollapsed && !proofSource && activeScreen.view === 'chain-lab';
  // Slow motion is a look at one miner in its drawer: leaving the workbench, closing the drawer
  // or opening another miner ends it.
  const atDesk = view === 'workbench';
  const explainFailure = atDesk && firstFailure >= 0 ? () => {
    setOpenPayment(null);
    setBlockTx(null);
    setWalletDetails(null);
    requestAnimationFrame(() => showFailure.current?.());
  } : null;
  const stepByStep = steps || !railCollapsed || touring;
  const welcomePending = Boolean(welcome && !stepByStep && !busy && !snapshot.repeating);
  const showWelcome = atDesk && welcomePending;
  const { introduction, introducing, due, begin, skip } = useIntroduction(session, {
    free: atDesk && !stepByStep, welcome: showWelcome, newChain: chainValid && blocks.length === 1
  });
  const direct = welcome === 'play' && due;
  // A record found during the introduction waits: two explanations at once explain nothing.
  const celebrated = introducing ? null : record;
  useEffect(() => { if (celebrated) void playRecordSound(soundEnabled.current); }, [celebrated]);
  const toggleSteps = () => {
    writeFlag(STEPS_KEY, !steps);
    setSteps(!steps);
  };
  const lookingAt = atDesk ? drawerMiner?.publicKey ?? null : null;
  useEffect(() => () => { actions.setSlowMotion(false); }, [actions, lookingAt]);

  return (
    <div className={`app-shell${atDesk ? ' is-panorama' : ' is-learning'}${atDesk && drawerMiner ? ' has-miner-drawer' : ''}${desktopCollapsed ? ' is-rail-collapsed' : ' is-rail-expanded'}`}
      onClickCapture={event => { prepareSound(); clickedLink.current = followedHash(event); }} onKeyDownCapture={prepareSound}>
      <a className="skip-link" href="#workbench" onClick={event => { event.preventDefault(); document.getElementById('workbench')?.focus(); }}>{t('Skip to content')}</a>
      <HintLayer />
      <TopBar view={view} controlsRef={setPanControls} onNavigate={openView} coinName={coinName} theme={theme} onTheme={changeTheme}
        muted={muted} onMuted={changeMuted} onReset={() => setRestarting(true)}
        steps={stepByStep} onToggleSteps={atDesk && railCollapsed && !touring ? toggleSteps : null}
        onWelcome={atDesk && !stepByStep ? () => { actions.pause(); setWelcome(true); } : null} onOpenSettings={() => setShowSettings(true)}
        onIntroduction={atDesk && !stepByStep && chainValid ? () => { setMinerKey(null); setRecord(null); begin('menu'); } : null}
        onOpenStart={() => navigate('start')} onOpenTour={openTour} compact={compact} saveState={saveState} />
      {!showWelcome && !introducing && <UsageConsent theme={theme} />}
      {!QUIET_VIEWS.includes(view) && <LeaderboardTicker board={board} onOpenPool={() => navigate('pool')}
        onBoard={view === 'pool' ? null : onBoard} refreshKey={boardKey} ownName={identity.signingName} />}
      {celebrated && <Suspense fallback={null}><RecordCelebration key={celebrated.id} record={celebrated} name={celebrated.name} onClose={() => setRecord(null)}
        onOpenLeaderboard={() => openProfile(celebrated.name)} /></Suspense>}
      {introduction && <introduction.Part {...introduction.props} />}
      {touring && <Suspense fallback={null}><WorkbenchTour key={tourRun} tone={tone} onEnd={endTour} /></Suspense>}
      <div className="wb-shell">
        <div className="wb-rail">
          <MissionRail hasHashText={view === 'hash-lab' && hasHashText} progress={progress} saved={saved} report={report} guide={guide} tone={tone}
            collapsed={desktopCollapsed} preview={previewRail} onToggle={railCollapsed ? togglePreview : hideRail} onShowMe={showMe} />
        </div>
        <main id="workbench" tabIndex={-1} className="wb-main" aria-label={VIEW_LABELS[view]}>
          {/* Free play keeps a repair quiet: the block itself shows it. */}
          <FindNotice find={atDesk && !stepByStep && !find?.mined ? null : find} identity={identity} boardRows={boardRows} />
          <h1 className="card-kit-sr">{[VIEW_LABELS[view], profile ?? pageName].filter(Boolean).join(' · ')}</h1>
          <div className="wb-mbar"><MissionRail hasHashText={view === 'hash-lab' && hasHashText} progress={progress} saved={saved} report={report} guide={guide} tone={tone} variant="bar" touring={touring}
            collapsed={railCollapsed} onToggle={hideRail} onShowMe={showMe} /></div>
          {atDesk && <Panorama showFailure={showFailure} showPayment={showPayment} openMinerName={drawerMiner?.name} session={session} dock={panControls} coinName={coinName} identity={identity} boardRows={boardRows}
              stepByStep={stepByStep} coach={touring ? null : coach} suggestion={suggestion}
              introducing={introducing} onCourse={() => chooseStart('new')} welcome={showWelcome} introDue={due} direct={direct} onWelcomeClose={(hide, choice) => {
                if (hide) try { browserStorage()?.setItem('proofofwork-panorama-intro', 'hide'); } catch { /* Optional. */ }
                setWelcome(false);
                if (direct && choice !== 'intro') {
                  skip();
                  setFocusRequest({ start: true });
                } else if (choice !== 'course' && due) begin(choice === 'mine' ? 'mine' : 'look');
              }}
              onOpen={open} onNavigate={navigate} onRestart={() => setRestarting(true)} onSettings={() => setShowSettings(true)}
              theme={theme} onTheme={changeTheme} muted={muted} onMuted={changeMuted}><StepFocus request={focusRequest} /></Panorama>}
          <Suspense fallback={<p role="status" data-loading>{t('Loading')} {VIEW_LABELS[view]}…</p>}>
          {view === 'start' && <div className="wb-view"><StartChoice current={choice} progress={progress} onChoose={chooseStart}
            resume={resume ? missions.textOf(activeMission.title, tone) : null} onResume={showMe} /></div>}
          {view === 'basics' && <div className="wb-view">
            <BasicsCourse key={railCollapsed ? 'free' : 'guided'} scene={scene} saved={saved}
              destination={VIEW_LABELS[afterBasics?.view ?? 'workbench']} nextMission={afterBasics?.mission}
              block={blocks.length - 1} welcomePending={welcomePending} onSceneChange={id => navigate('basics', id)}
              onVisible={usageSharing && visibleMission ? seen : undefined}
              onBridge={hashLesson ? loadHashLab : undefined}
              progress={progress} tone={startChoice.courseToneOf(choice)} coach={coach} onLessonEvent={railCollapsed ? undefined : report}
              onContinue={continueFromBasics} />
          </div>}
          {view === 'page-challenge' && <div className="wb-view"><PageChallenge /></div>}
          {view === 'hash-lab' && <div className="wb-view">
            {/* eslint-disable-next-line pow/identity-key -- the lesson opens with its own first step; what was found stays in workComparison */}
            <HashLab key={hashLesson ?? 'free'} lesson={hashLesson} onTextDraft={setHasHashText} onLessonEvent={hashLesson ? report : undefined}
              coach={hashLesson ? coach : null} onClose={() => navigate('workbench')}
              workComparison={workComparison} onWorkComparison={setWorkComparison} />
          </div>}
          {view === 'chain-lab' && <div className="wb-view">
            <ChainLab key={railCollapsed ? 'free' : 'guided'} freePlay={railCollapsed} experiment={chainExperiment} onExperimentChange={id => navigate('chain-lab', id)} onLessonEvent={chainLesson ? report : undefined}
              coach={chainLesson ? coach : null} proofSource={proofSource} onUseExample={() => { setProofSource(null); navigate('chain-lab', 'merkle'); }}
              onClose={() => navigate('workbench')} />
          </div>}
          {view === 'pool' && <div className="wb-view"><PoolPanel name={identity.name} onNameChange={identity.setName} refreshKey={boardKey}
            onAccepted={expectBoard} onUnsent={identity.sendLater} onBoard={onBoard} refreshMs={LEADERBOARD_REFRESH_MS}
            profile={profile} onOpenProfile={openProfile} onCloseProfile={closeProfile} /></div>}
          {!atDesk && <StepFocus request={focusRequest} />}
          </Suspense>
        </main>
      </div>
      {restarting && <RestartDialog onClose={() => setRestarting(false)} onRestart={() => {
        actions.reset();
        if (atDesk && !stepByStep) {
          actions.setAutoMine(true, { source: 'auto' });
          actions.setAutoTransact(true, { source: 'auto' });
        }
        setRestarting(false);
      }} />}
      {showSettings && <Suspense fallback={null}><SettingsDialog open stepByStep={stepByStep} challenge={nextBlock.challenge} chainValid={chainValid} onResume={actions.resumeAdjustment} onClose={() => setShowSettings(false)} coinName={coinName} onCoinName={name => { const own = name === minerCoinName ? null : name; setOwnCoinName(own); writeCoinName(own); }}
        difficulty={difficulty} onDifficulty={actions.setDifficulty} halvingInterval={halvingInterval} onHalvingInterval={actions.setHalvingInterval}
        targetBlockTime={targetSeconds} onTargetBlockTime={actions.setTargetBlockTime} busy={busy || snapshot.repeating} /></Suspense>}
      {lowerTo !== null && <Suspense fallback={null}><LowerDifficultyDialog from={difficulty} to={lowerTo.to} blockCount={blocks.length - 1}
        onConfirm={confirmLower} onCancel={() => setLowerTo(null)} /></Suspense>}
      <Suspense fallback={<p role="status" data-loading className="card-kit-sr">{t('Loading transaction…')}</p>}>
        {watching && <TransactionDetailsModal expanded={false} origin={openPayment.origin} height={validHeight} transaction={followed.transaction} blockIndex={followed.blockIndex}
          followed={followed} chainValid={followed.valid} onPredict={actions.predictPayment} onShowBlock={closePayment}
          onClose={() => closePayment()} onExplain={explainFailure} coinName={coinName} />}
        {blockTx && <TransactionDetailsModal expanded={atDesk} height={validHeight} transaction={blockTx.transaction} blockIndex={blockTx.blockIndex} chainValid={blockTx.blockIndex <= validHeight} onExplain={explainFailure}
          onClose={() => setBlockTx(null)} coinName={coinName} />}
      </Suspense>
      {wallet && <Suspense fallback={<p role="status" data-loading className="card-kit-sr">{t('Loading wallet details…')}</p>}><ParticipantDetailsModal participant={wallet}
        balance={balances.find(b => b.name === wallet.name)} blocks={blocks} validHeight={validHeight} onExplain={explainFailure} describeTx={describeTx} onClose={() => setWalletDetails(null)}
        toggleMiner={actions.toggleMiner} isMining={busy} coinName={coinName}
        share={wallet.isMiner && wallet.minerEnabled ? shareOfMiner(wallet) : null}
        onOpenMiner={name => { setWalletDetails(null); openMiner(name); }} /></Suspense>}
      {atDesk && drawerMiner && <Suspense fallback={null}><MinerDrawer miner={drawerMiner} miners={racingMiners}
        progress={raceProgress.perMiner[drawerMiner.name]} difficulty={difficulty} bits={nextBlock.bits} isMining={busy} winner={raceWinner} luck={luck}
        onRename={actions.renameMiner} slowMotion={settings.slowMotion} onSlowMotion={actions.setSlowMotion} onShare={actions.setMinerShare} onClose={() => openMiner(null)}
        onOpenForkLab={() => { openMiner(null); navigate('chain-lab', 'fork'); }} /></Suspense>}
    </div>
  );
}
export default App;
