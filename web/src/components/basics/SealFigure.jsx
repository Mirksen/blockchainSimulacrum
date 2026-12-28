import SealDisc from '../SealDisc';

// A fingerprint as the round seal, with its caption. Before there is a hash the place stays empty.
export function SealFigure({ hash, className = '', children = undefined }) {
  return <figure className={`basics-seal-figure ${className}`.trim()}>
    {hash ? <SealDisc hash={hash} /> : <span className="basics-no-seal" aria-hidden="true">?</span>}
    {children && <figcaption>{children}</figcaption>}
  </figure>;
}
