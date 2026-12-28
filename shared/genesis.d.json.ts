// The type of genesis.json is what its writer returns (mine-genesis.mjs), not what TypeScript
// reads out of the file: there every text is just `string`, and a comparison with a status that
// nobody writes goes unnoticed.
import type { genesisFields } from './mine-genesis.mjs';

declare const genesis: ReturnType<typeof genesisFields> & { txid: string; coinbaseHex: string; headerHex: string; hash: string };
export default genesis;
