// The parts of crypto-js this app uses; the package ships no types.
declare module 'crypto-js/core.js' {
  export interface WordArray { words: number[]; sigBytes: number }
  export interface Hasher {
    clone(): Hasher;
    update(data: string | WordArray): Hasher;
    finalize(): WordArray;
    reset(): void;
  }
  export type Hash = (data: string | WordArray) => WordArray;
  const CryptoJS: {
    SHA256: Hash;
    enc: { Hex: { parse(hex: string): WordArray } };
    lib: { WordArray: { create(words: number[], bytes?: number): WordArray } };
    algo: { SHA256: { create(): Hasher } };
  };
  export default CryptoJS;
}
declare module 'crypto-js/core' { export { default } from 'crypto-js/core.js'; }
declare module 'crypto-js/sha256.js';
declare module 'crypto-js/sha256' { const hash: import('crypto-js/core.js').Hash; export default hash; }
declare module 'crypto-js/ripemd160' { const hash: import('crypto-js/core.js').Hash; export default hash; }
