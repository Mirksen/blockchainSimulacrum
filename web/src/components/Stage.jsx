import { BlockModel } from './workbench/BlockModel';
import { LessonLink } from './LessonLink';
import './Stage.css';

// The shared frame of every view below Panorama: one question with its verdict, the
// stage that shows the mechanism, then the cards that change it (web/DESIGN.md, "Stage frame").
// `headingRef` marks a title that takes focus when its view opens.
export function StageHead({ id, title, pill = undefined, lead = undefined, link = undefined, headingRef = undefined, children = undefined }) {
  return <header className="stage-head">
    <h2 id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2>
    {pill}
    <div className="stage-tools">
      {children}
      {link && <LessonLink key={link.id} {...link} />}
    </div>
    {lead && <p className="stage-lead">{lead}</p>}
  </header>;
}

// The verdict lives here once; tone adds color, the words carry it.
export function StagePill({ tone = 'quiet', children, ...props }) {
  return <span className="stage-pill" data-tone={tone}><span {...props}>{children}</span></span>;
}

export function ResetButton({ label, ...props }) {
  return <button type="button" className="round-button" aria-label={label} {...props}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10a9 9 0 1 1 1.6 7M3 4v6h6" />
    </svg>
  </button>;
}

// A housing with its stored seal and a short line on the display.
export function StageBlock({ hash, lifted = false, children }) {
  return <span className="stage-block" data-lifted={lifted}>
    <BlockModel hash={hash} />
    <span className="stage-block-screen">{children}</span>
  </span>;
}
