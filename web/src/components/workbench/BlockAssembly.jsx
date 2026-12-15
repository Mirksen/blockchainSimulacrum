import { memo } from 'react';
import SealDisc from '../SealDisc';
import './BlockAssembly.css';

// Three Blender layers and their light pass share a camera and origin. Only the seal
// comes from the block, so a candidate never displays a made-up proof.
function BlockAssembly({ hash }) {
  return (
    <span className="block-assembly" aria-hidden="true">
      <span className="block-base" />
      <span className="block-body" />
      <span className="block-lid"><span className="block-light" /></span>
      {/^[0-9a-f]{64}$/.test(hash) && <span className="block-stamp"><SealDisc hash={hash} /></span>}
    </span>
  );
}

export default memo(BlockAssembly);
