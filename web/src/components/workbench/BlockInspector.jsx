import { Suspense } from 'react';
import { useBlockZoom } from './useBlockZoom';
import { CloseButton } from '../CloseButton';
import { t } from '../../i18n.js';
import { Modal } from '../Modal';

// Keep the housing and its facts together. The origin may have scrolled away
// or disappeared while the inspector was open; closing must still work.
export function BlockInspector({ label, origin, model, onClose, children }) {
  const [setFacts, close] = useBlockZoom(origin, onClose);
  return <Modal label={label} onClose={close}>
    <div className="pan-inspector">
      <CloseButton className="pan-x" aria-label={t('Close block')} onClick={close} />
      <Suspense fallback={<p role="status" data-loading>{t('Loading block details…')}</p>}>
        {model}
        <div ref={setFacts} className="wb-selected">{children}</div>
      </Suspense>
    </div>
  </Modal>;
}
