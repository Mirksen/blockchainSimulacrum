import { Fingerprint } from './basics/Fingerprint';
import './SealDisc.css';

// The print is computed from the stored value. A lifted seal still bears the
// old print until that page is re-sealed.
export default function SealDisc({ hash, className = '' }) {
  return <span className={`seal-disc ${className}`}>
    <Fingerprint hash={hash} />
  </span>;
}
