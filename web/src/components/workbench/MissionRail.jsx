import { Component, lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../../i18n.js';
import { CHAPTERS, MISSIONS, activeStep, earnedBadges, missionStatus, textOf, totalXp } from '../../lib/missions';
import { hint } from '../../lib/hints';
import { CloseButton } from '../CloseButton';
import { media } from '../../hooks/media';
import { canMove, enterDialog } from './motion';
import { late } from './lateMotion';
import { returnFocus } from './returnFocus';
import { onResize } from '../../lib/onResize';
import { focusIsFree } from '../../lib/keepFocus';
import './MissionRail.css';

// Mission rail (web/DESIGN.md, "Mission rail").
// variant="rail": open form (248 px) or, with `collapsed`, one 56 px missions entry.
// variant="bar": the slim mission bar for < 1024 px that opens the full list as a sheet.
// onShowMe receives activeStep(progress) ({ mission, step, view, target }); the parent switches
// to that view and scrolls to the coach target.
// The list is grouped by chapter (CHAPTERS); mission numbers run on across chapters. `tone`
// ('plain' | 'technical') picks the variant of every mission text (textOf).

const TOTAL = MISSIONS.length;
const [onWideChange] = media('(min-width: 1024px)');
const MissionQuestion = lazy(() => import('./MissionQuestion'));

function Thinking({ info }) {
  return info.report && (info.current || info.progress.recap) && <Suspense fallback={null}>
    <MissionQuestion id={info.current?.mission.id} progress={info.progress} report={info.report} />
  </Suspense>;
}

const Icon = {
  check: size => <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  skip: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 3l3 3-3 3M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  lock: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="5.5" width="7" height="5" rx="1.2" fill="currentColor" /><path d="M4 5.5V4a2 2 0 014 0v1.5" stroke="currentColor" strokeWidth="1.4" fill="none" /></svg>,
  flag: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.5v13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><path d="M4.5 2.5h8l-2 3 2 3h-8z" fill="currentColor" /></svg>,
  collapse: <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M8.5 3L4.5 7l4 4M12 2v10" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  expand: <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M5.5 3l4 4-4 4M2 2v10" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  arrow: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6h8M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  chevron: <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 8.5L7 5l3.5 3.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

const STATUS_WORD = {
  done: () => t('done'),
  skipped: () => t('skipped'),
  active: () => t('in progress'),
  locked: () => t('later in the course')
};

function rewardText({ xp, badge }, tone) {
  return badge
    ? t('+{xp} XP · {badge} badge', { xp, badge: textOf(badge, tone) })
    : t('+{xp} XP', { xp });
}


// Everything the open form, the icon form and the bar need, derived once from progress.
function summarize(progress, current, report, saved) {
  const index = current ? MISSIONS.indexOf(current.mission) : -1;
  const stepsDone = current ? progress.step : 0;
  const stepCount = current ? current.mission.steps.length : 0;
  const badges = earnedBadges(progress).length;
  return {
    current, index, stepsDone, stepCount, badges, progress, report, saved,
    xp: totalXp(progress), done: progress.completed.length, skipped: (progress.skipped ?? []).length,
    fraction: stepCount ? stepsDone / stepCount : 0,
  };
}

// The end of the track: every mission done, or the rest skipped.
function finishedText({ done, skipped }) {
  return skipped
    ? t('{done} of {total} missions done, {skipped} skipped', { done, total: TOTAL, skipped })
    : t('All {total} missions done', { total: TOTAL });
}

function Stats({ info }) {
  return (
    <>
      <div className="mission-rail-xp">
        <span><b>{info.xp}</b> XP</span>
        <span><b>{info.badges}</b> {info.badges === 1 ? t('badge') : t('badges')}</span>
        <span>{t('{done} of {total} done', { done: <b>{info.done}</b>, total: TOTAL })}</span>
      </div>
      {info.warning && <p className="mission-rail-warning" id={info.warning}>
        {t('Switch to the course? You’ll lose your text in Hash lab.')}
      </p>}
    </>
  );
}

const DESTINATION = {
  basics: () => t('Go to Basics'),
  'hash-lab': () => t('Go to Hash lab'),
  'chain-lab': () => t('Go to Chain lab'),
  workbench: () => t('Go to Panorama')
};

function ActiveBody({ info, tone, onShowMe }) {
  const { current, stepsDone, stepCount } = info;
  const mission = current.mission;
  const stepTextId = useId();
  const describedBy = info.warning ? `${info.warning} ${stepTextId}` : stepTextId;
  const progressLabel = t('{p0} of {p1} steps', { p0: stepsDone, p1: stepCount });
  return (
    <>
      <div className="mission-rail-progress" role="progressbar" aria-label={progressLabel}
        aria-valuemin={0} aria-valuemax={stepCount} aria-valuenow={stepsDone}>
        <i style={{ width: `${info.fraction * 100}%` }} />
      </div>
      <div className="mission-rail-n">{progressLabel}</div>
      <ol className="mission-rail-steps">
        {mission.steps.map((step, index) => {
          const state = index < stepsDone ? 'done' : index === stepsDone ? 'current' : 'next';
          return (
            <li key={step.id} className={`mission-rail-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
              <span className="mission-rail-step-ck">{state === 'done' && Icon.check(10)}</span>
              <span className="mission-rail-step-txt">
                <span id={state === 'current' ? stepTextId : undefined}>{textOf(state === 'current' && current.instruction ? current.instruction : step.text, tone)}</span>
                {state === 'done' && <span className="mission-rail-sr"> {t('(done)')}</span>}
                {state === 'current' && (
                  <button type="button" className="mission-rail-show" aria-describedby={describedBy}
                    {...(info.preview ? hint('mission.enter') : hint('mission.show-me'))} onClick={() => onShowMe?.(current)}>
                    {Icon.arrow}{info.preview ? DESTINATION[current.view]() : t('Show me')}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mission-rail-hint">{textOf(mission.hint, tone)}</div>

    </>
  );
}

function MissionItem({ mission, index, progress, info, tone, onShowMe, onSelectMission }) {
  const status = missionStatus(progress, mission.id);
  const label = textOf(mission.title, tone);
  const title = onSelectMission && status !== 'locked'
    ? <button type="button" className="mission-rail-title is-button" onClick={() => onSelectMission(mission.id)}>{label}</button>
    : <div className="mission-rail-title" {...(mission.hintKey ? hint(mission.hintKey) : {})}>{label}</div>;
  return (
    <li className={`mission-rail-mission is-${status}`} aria-current={status === 'active' ? 'step' : undefined}>
      <span className="mission-rail-ic" aria-hidden="true">
        {status === 'done' ? Icon.check(12) : status === 'skipped' ? Icon.skip : status === 'locked' ? Icon.lock : index + 1}
      </span>
      <div className="mission-rail-body">
        <div className="mission-rail-n">{t('Mission {number} · {status}', { number: index + 1, status: STATUS_WORD[status]() })}</div>
        {title}
        {status === 'active' && (!info.preview || progress.review) && <Thinking info={info} />}
        {status === 'active' && !progress.review && <ActiveBody info={info} tone={tone} onShowMe={onShowMe} />}
        {status === 'done' && <div className="mission-rail-earned">{rewardText(mission.reward)}</div>}
        {status === 'done' && <details>
          <summary {...hint('mission.recap')}>{t('What you learned')}</summary>
          <p>{textOf(mission.result, tone)}</p>
        </details>}
      </div>
    </li>
  );
}

// Only a class sees the page right before React changes it. From there a finished step moves on.
class FinishedStep extends Component {
  getSnapshotBeforeUpdate(/** @type {import('./moves/mission').Shown} */ before) {
    return late(this.props.at.current, moves => moves.finishStep(before, /** @type {typeof before} */ (this.props), reveal)) || null;
  }
  componentDidUpdate(_props, _state, play) { play?.(); }
  render() { return null; }
}

// Keep the preceding station or chapter heading if it fits; on short screens give the current
// instruction priority.
function reveal(pane, active) {
  const box = pane.getBoundingClientRect();
  // The desktop rail is also mounted at phone widths. A station that still moves has its place already.
  if (!box.height || active.getAnimations?.().length) return;
  const prior = active.previousElementSibling ?? active.closest('.mission-rail-chapter');
  const item = active.getBoundingClientRect();
  const before = prior.getBoundingClientRect().top;
  const start = item.bottom - before <= box.height ? before : item.top;
  const step = active.querySelector('li.is-current')?.getBoundingClientRect(); // None while the idea is applied.
  pane.scrollTop += step ? Math.max(start - box.top, step.bottom - box.bottom) : item.top - box.top;
}

function MissionList({ progress, info, tone, onShowMe, onSelectMission }) {
  const scroll = useRef(null);
  // Reveal the station after the sheet's showModal().
  useEffect(() => {
    const pane = scroll.current;
    const active = pane.querySelector('.mission-rail-mission.is-active');
    if (!active) {
      pane.scrollTop = 0;
      return;
    }
    const follow = () => reveal(pane, active);
    follow();
    // A lazy question can resize both the mission and its scroll pane in one layout pass.
    return onResize([pane, active], follow);
  }, [info.index, info.stepsDone, info.current?.target, tone, progress.review]);

  return (
    <div className="mission-rail-scroll" ref={scroll}>
      <FinishedStep at={scroll} info={info} />
      {!info.current && <><Thinking info={info} /><Complete info={info} /></>}
      {CHAPTERS.map(chapter => {
        const missions = MISSIONS.filter(mission => mission.chapter === chapter.id);
        if (!missions.length) return null;
        const done = missions.filter(mission => progress.completed.includes(mission.id)).length;
        return (
          <div key={chapter.id} className="mission-rail-chapter">
            <h3 className="mission-rail-chapter-title">{textOf(chapter.title, tone)}</h3>
            <span className="mission-rail-count">{done} {t('of')} {missions.length} {t('done')}</span>
            <ol className="mission-rail-list">
              {missions.map(mission => <MissionItem key={mission.id} mission={mission} index={MISSIONS.indexOf(mission)}
                progress={progress} info={info} tone={tone} onShowMe={onShowMe} onSelectMission={onSelectMission} />)}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

function Complete({ info }) {
  return (
    <div className="mission-rail-complete" role="status">
      {Icon.check(12)}<span>{t('{summary}. Free play is open.', { summary: finishedText(info) })}</span>
    </div>
  );
}

function CollapsedAccess({ onToggle, button }) {
  return (
    <div className="mission-rail-mini">
      <button ref={button} type="button" className="mission-rail-icon-btn mission-rail-access"
        aria-label={t('Missions – expand')} aria-expanded="false" {...hint('mission.open')} onClick={onToggle}>
        {Icon.flag}<span>{t('Missions')}</span>
      </button>
    </div>
  );
}

function Footer({ saved, sheet = undefined }) {
  return <div className="mission-rail-foot" aria-live="polite">
    {!saved ? t('Only for this visit. Your browser couldn’t save mission progress.')
      : sheet ? t('You can explore freely at any time. Your mission progress stays in this browser.')
        : t('Hide missions to make more room. Your progress stays in this browser.')}
  </div>;
}

function MissionSheet({ progress, info, tone, onClose, onShowMe, onSelectMission }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    enterDialog(dialog, { transform: 'translateY(100%)' }, 336, .7, 178);
    return () => {
      late(dialog, moves => moves.leaveSheet(dialog));
      dialog.close();
    };
  }, []);
  return (
    // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-noninteractive-element-interactions -- a click beside the dialog closes it, as Escape does (onCancel)
    <dialog ref={ref} className="mission-rail-sheet" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="mission-rail-full">
        <div className="mission-rail-head">
          <span className="mission-rail-flag">{Icon.flag}</span>
          <h2 id={titleId}>{t('Missions')}</h2>
          <CloseButton aria-label={t('Close missions')} onClick={onClose} />
        </div>
        <Stats info={info} />
        <MissionList progress={progress} info={info} tone={tone} onSelectMission={onSelectMission}
          onShowMe={step => { onClose(); onShowMe?.(step); }} />
        <Footer saved={info.saved} sheet />
      </div>
    </dialog>
  );
}

function Bar({ progress, info, tone, onShowMe, onSelectMission, collapsed, onToggle, touring }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const returnTo = useRef(null);
  useLayoutEffect(() => {
    if (!open) {
      // Restore focus after the dialog is removed and the new layout is committed.
      const button = returnTo.current;
      returnTo.current = null;
      return returnFocus(button);
    }
    returnTo.current = trigger.current;
    // Back leads to another page; the sheet belongs to this one, and so does its focus.
    const leave = () => { returnTo.current = null; setOpen(false); };
    window.addEventListener('hashchange', leave);
    // A native dialog in the hidden mobile bar would leave the desktop inert.
    const unwatch = onWideChange(({ matches }) => {
      if (!matches) return;
      returnTo.current = document.querySelector('.wb-rail .mission-rail-icon-btn');
      setOpen(false);
    });
    return () => { window.removeEventListener('hashchange', leave); unwatch(); };
  }, [open]);
  const { current, index, stepsDone, stepCount } = info;
  const title = current ? textOf(current.mission.title, tone) : '';
  const label = collapsed ? t('Open missions') : progress.review ? t('Mission {p0}, {p1}, Apply the idea. Open missions', { p0: index + 1, p1: title }) : current
    ? t('Mission {p0}, {p1}, {p2} of {p3} steps. Open missions', { p0: index + 1, p1: title, p2: stepsDone, p3: stepCount })
    : t('{p0}. Open missions', { p0: finishedText(info) });
  return (<>
    <FinishedStep at={trigger} info={info} />
    <div className={`mission-rail is-bar${collapsed ? ' is-free-play' : ''}`}>
      <button ref={trigger} type="button" className="mission-rail-bar" {...hint('mission.open')} aria-haspopup="dialog" aria-expanded={open} aria-label={label}
        onClick={() => setOpen(true)}>
        <span className={`mission-rail-bar-n${!collapsed && !current ? ' is-done' : ''}`}>{collapsed ? Icon.flag : current ? index + 1 : Icon.check(12)}</span>
        {collapsed ? <span className="mission-rail-bar-txt"><b>{t('Missions')}</b></span> : current ? (
          <span className="mission-rail-bar-txt">
            <b>{t('Mission {number}', { number: index + 1 })}</b>
            <span className="mission-rail-bar-title"> · {title}</span>
            {' · '}{progress.review ? t('Review') : t('{p0} of {p1} steps', { p0: stepsDone, p1: stepCount })}
          </span>
        ) : (
          <span className="mission-rail-bar-txt"><b>{finishedText(info)}</b> · {info.xp} XP</span>
        )}
        {!collapsed && current && !progress.review && <span className="mission-rail-bar-prog" aria-hidden="true"><i style={{ width: `${info.fraction * 100}%` }} /></span>}
        <span className="mission-rail-bar-chev">{Icon.chevron}</span>
      </button>
      {!collapsed && <button type="button" className="mission-rail-hide" {...hint('mission.collapse')} onClick={() => { setOpen(false); onToggle?.(); }}>{t('Hide missions')}</button>}
      {open && <MissionSheet progress={progress} info={info} tone={tone} onClose={() => setOpen(false)}
        onShowMe={onShowMe} onSelectMission={onSelectMission} />}
    </div>
    {/* A late question above the workbench would move the tour target without
        resizing it. Keep the inline prompt for after the tour, not over it. */}
    {!collapsed && !open && !touring && <Thinking info={info} />}
  </>);
}

export function MissionRail({ progress, saved = true, report, guide = activeStep(progress), tone = 'technical', collapsed = false, preview = false, hasHashText = false, onToggle, onShowMe, onSelectMission = undefined, variant = 'rail', touring = false }) {
  const browsing = preview || (variant === 'bar' && collapsed);
  const warningId = useId();
  const info = { ...summarize(progress, guide, report, saved), preview: browsing,
    warning: browsing && hasHashText && guide && !progress.review ? warningId : null };
  const button = useRef(null);
  const restore = useRef(null);
  const toggle = () => {
    const rail = button.current?.closest('.wb-rail');
    restore.current = { rail, width: canMove(rail) ? rail.getBoundingClientRect().width : 0 };
    onToggle?.();
  };
  useLayoutEffect(() => {
    const previous = restore.current;
    restore.current = null;
    if (!previous) return;
    button.current?.focus({ preventScroll: true });
    if (previous.width) return late(previous.rail, moves => moves.resizeRail(previous.rail, previous.width));
  }, [collapsed]);
  useLayoutEffect(() => {
    if (!preview) return;
    return onWideChange(({ matches }) => {
      if (matches) return;
      onToggle?.();
      if (focusIsFree() || document.activeElement.closest('.wb-rail')) {
        document.querySelector('.mission-rail-bar')?.focus({ preventScroll: true });
      }
    });
  }, [preview, onToggle]);
  if (variant === 'bar') return <Bar touring={touring} progress={progress} info={info} tone={tone} onShowMe={onShowMe} onSelectMission={onSelectMission}
    collapsed={collapsed} onToggle={onToggle} />;
  return (
    <aside className={`mission-rail${collapsed ? ' is-collapsed' : ''}`} aria-label={t('Missions')}
      onKeyDown={event => { if (preview && event.key === 'Escape') toggle(); }}>
      {collapsed ? (
        <CollapsedAccess onToggle={toggle} button={button} />
      ) : (
        <div className="mission-rail-full">
          <div className="mission-rail-head">
            <span className="mission-rail-flag">{Icon.flag}</span>
            <h2>{t('Missions')}</h2>
            <button ref={button} type="button" className="mission-rail-icon-btn" aria-label={t('Collapse mission rail')} aria-expanded="true"
              {...hint('mission.collapse')} onClick={toggle}>{Icon.collapse}</button>
          </div>
          <Stats info={info} />
          <MissionList progress={progress} info={info} tone={tone} onShowMe={onShowMe} onSelectMission={onSelectMission} />
          <Footer saved={info.saved} />
        </div>
      )}
    </aside>
  );
}
