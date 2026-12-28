import { lazyPart } from '../../lib/lazyPart';

// The line with the miner name stands above the controls of the first card in Step by step. Coming later
// it would move them away under a finger. So the first picture waits a moment for it (main.jsx), the view
// says that it is loading after that (Panorama.jsx), and free play loads it ahead (Workbench.jsx).
export const [MinerName, loadMinerName] = lazyPart(() => import('./MinerName').then(module => ({ default: module.MinerName })));
