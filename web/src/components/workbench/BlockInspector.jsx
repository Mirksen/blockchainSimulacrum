import { useEffect, useRef } from 'react';
import { CloseButton } from '../CloseButton';
import { t } from '../../i18n.js';
import { Modal } from '../Modal';

// Keep the housing and its facts together. The origin may have scrolled away
// or disappeared while the inspector was open; closing must still work.
export function BlockInspector({ label, origin, model, onClose, children }) {
  const box = useRef(null);
  const leaving = useRef(false);
  function zoom(reverse) {
    const source = typeof origin === 'string' ? document.querySelector(origin) : origin;
    const target = box.current.querySelector('.pan-model');
    if (!source || !target.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = source.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const x = a.left - b.left + (a.width - b.width) / 2;
    const y = a.top - b.top + (a.height - b.height) / 2;
    const timing = { duration: reverse ? 390 : 580, easing: 'cubic-bezier(.25,.78,.26,1)', direction: reverse ? 'reverse' : 'normal', fill: 'both' };
    const disc = target.querySelector('.seal-disc');
    if (disc) {
      // A quick dismissal reverses from the angle already visible, not a forced half turn.
      const angle = reverse ? getComputedStyle(disc).rotate : '180deg';
      disc.animate([{ rotate: '0deg' }, { rotate: angle }], timing);
    }
    box.current.querySelector('.wb-selected').animate([{ opacity: 0 }, { opacity: 1 }], timing);
    return target.animate([{ transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` }, { transform: 'none' }], timing);
  }
  useEffect(() => { zoom(false); }, [origin]); // eslint-disable-line react-hooks/exhaustive-deps
  function close() {
    if (leaving.current) return;
    leaving.current = true;
    const animation = zoom(true);
    if (animation) animation.finished.then(onClose, onClose);
    else onClose();
  }
  return <Modal label={label} onClose={close}>
    <div className="pan-inspector" ref={box}>
      <CloseButton className="pan-x" aria-label={t('Close block')} onClick={close} />
      {model}
      <div className="wb-selected">{children}</div>
    </div>
  </Modal>;
}
