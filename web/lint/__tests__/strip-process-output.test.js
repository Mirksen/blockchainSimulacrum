import { testRule } from './testRule.js';

const collect = "let log = ''; server.stdout.on('data', data => { log += data; });";

testRule('strip-process-output', {
  good: [
    `${collect} if (stripVTControlCharacters(log).includes(base) && (await fetch(base)).ok) ready = true;`,
    `${collect} const plain = stripVTControlCharacters(log); if (plain.includes(base)) ready = true;`,
    // Shown to a person, the colours are welcome.
    `${collect} throw new Error(\`Preview exited: \${log}\`);`,
    "let text = ''; request.on('data', data => { text += data; }); text.includes('a');",
  ],
  bad: [
    `${collect} if (log.includes(base) && (await fetch(base)).ok) ready = true;`,
    `${collect} if (/ready in/.test(log)) ready = true;`,
    `${collect} const lines = log.trim(); if (lines === 'ready') ready = true;`,
    "child.stderr.on('data', chunk => { if (String(chunk).match(/listening/)) resolve(); });",
  ],
});
