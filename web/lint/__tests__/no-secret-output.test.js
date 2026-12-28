import { testRule } from './testRule.js';

testRule('no-secret-output', {
  good: [
    'console.log(`participant joined: ${participant.name}, public key: ${participant.publicKey}`);',
    'console.log(`${tokens} tokens, phrase of ${mnemonic.length} characters`);',
    'console.log(Boolean(process.env.API_TOKEN), token === expected);',
    'sign(transaction, participant.privateKey);',
  ],
  bad: [
    'console.log(`joined: ${this.participants[i].name} private key: ${this.participants[i].privateKey}`);',
    "log('wallet ' + wallet.mnemonic);",
    'console.error(JSON.stringify({ name, seedPhrase }));',
    "track('wallet_created', { phrase: wallet.recoveryPhrase });",
    'process.stdout.write(process.env.API_TOKEN);',
    'console.log(participant.keyPair);',
  ],
});
