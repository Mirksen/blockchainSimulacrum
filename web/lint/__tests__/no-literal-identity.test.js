import { testRule } from './testRule.js';

testRule('no-literal-identity', {
  good: [
    'const wallet = participants.find((entry) => entry.name === name);',
    'const miner = participants.find((entry) => entry.publicKey === config.miner);',
    "const isEmpty = entry.name === '';",
    'const isCoinbase = tx.sender === null;',
    "const isOpen = panel.state === 'open';",
  ],
  bad: [
    'const wallet = participants[participants.findIndex((x) => x.name === "Someone")];',
    "const others = participants.filter((entry) => 'Someone' !== entry.name);",
    'const first = list.find((entry) => entry?.id == `first`);',
  ],
});
