// Every value the app offers for keeping must bring back what it stands for. This stands for
// recovery phrases that were made up beside the key, so nobody could ever recover a wallet with
// one. The only invariant here with the real, slow derivation of keys from words.
import { expect, it, vi } from 'vitest';
import { Blockchain, createBlockchain, Participant } from '../../lib/blockchain';
// A slow machine may take its time: nothing here depends on speed.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

it('the shown recovery phrase recovers exactly its own wallet', () => {
  const chain = createBlockchain({ participants: ['MinerA', 'WalletB'], miners: ['MinerA'] });
  chain.addWallet('WalletC');
  chain.addMiner('MinerD');
  const keys = ({ privateKey, publicKey, address, scriptPubKey }) => ({ privateKey, publicKey, address, scriptPubKey });
  const phrases = new Set();
  // Also after a reload, which knows the wallets only by their phrases.
  const reloaded = Blockchain.fromSaved(JSON.parse(JSON.stringify(chain.toSaved())));
  chain.participants.forEach((participant, index) => {
    expect(keys(Participant.fromSeedPhrase('Recovered', participant.seedPhrase)), participant.name).toEqual(keys(participant));
    expect(keys(reloaded.participants[index]), participant.name).toEqual(keys(participant));
    phrases.add(participant.seedPhrase);
  });
  expect(phrases.size).toBe(4);
});
