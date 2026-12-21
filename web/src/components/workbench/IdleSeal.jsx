import { useEffect, useRef } from 'react';
import { Fingerprint } from '../basics/Fingerprint';

// One pass, from dark to the crest and back. Leave the stored print untouched.
function pulse(element, peak, rise, duration, delay) {
  element.animate([
    { opacity: 0, easing: 'ease-in-out' },
    { opacity: peak, offset: rise / duration, easing: 'ease-in-out' },
    { opacity: 0 }
  ], { duration, delay });
}

export function IdleSeal({ hash }) {
  const ref = useRef(null);
  useEffect(() => {
    const layer = ref.current;
    const rings = layer.querySelectorAll('.basics-fingerprint-rings ellipse');
    const glints = layer.querySelectorAll('.idle-glint');
    let timer, repeated = false;
    let ripple = Math.random() < .5;
    function play(age = 0) {
      layer.dataset.accent = ripple ? 'rings' : 'glow';
      if (ripple) {
        // The fingerprint is already ordered from the centre outwards.
        const wave = 5600;
        rings.forEach((ring, i) => pulse(ring, 1, .085 * wave, .24 * wave, .52 * wave * i / rings.length - age));
        pulse(layer.querySelector('.idle-wash'), .32, .22 * wave, .52 * wave, -age);
      } else {
        pulse(layer.querySelector('.idle-rim'), .67, 1660, 4350, -age);
        glints.forEach((glint, i) => {
          glint.style.rotate = `${120 * i + Math.random() * 100}deg`;
          pulse(glint, .84, 360, 1340, 260 + 970 * i + Math.random() * 540 - age);
        });
      }
      const interval = ripple ? 4300 + Math.random() * 2900 : 4700 + Math.random() * 2400;
      // Let the last glint fade before the next pass. Allow a double, never a triple.
      timer = setTimeout(() => {
        repeated = !repeated && Math.random() >= .69;
        if (!repeated) ripple = !ripple;
        play();
      }, interval - age);
    }
    play(Math.random() * 3800);
    return () => {
      clearTimeout(timer);
      layer.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    };
  }, [hash]);
  return <span className="idle-accent" ref={ref} aria-hidden="true">
    <Fingerprint hash={hash} />
    <span className="idle-wash" />
    <span className="idle-rim" />
    <span className="idle-glint" /><span className="idle-glint" /><span className="idle-glint" />
  </span>;
}
