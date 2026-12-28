import { t } from '../i18n.js';
import { createHints } from '../lib/hints';

const { hint } = createHints({
  replay: { get text() { return t('Go to the diagram and review this step. This keeps your answers and results unchanged.'); } }
});

export function LabReplay({ onShow, children = undefined }) {
  return <div className="lab-replay">
    {children && <span>{children}</span>}
    <button type="button" className="btn btn-default" {...hint('replay')} onClick={onShow}>{t('Show sequence')}</button>
  </div>;
}
