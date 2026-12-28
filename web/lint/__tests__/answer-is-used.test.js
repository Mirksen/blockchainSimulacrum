import { fileURLToPath } from 'node:url';
import { testRule } from './testRule.js';

// A file of the app: the rule reads the modules it imports.
const filename = fileURLToPath(new URL('../../src/hooks/example.js', import.meta.url));
const code = (imports, body) => ({ filename, code: `${imports}\n${body}` });
const SAVE = "import { save } from '../lib/missions';";

testRule('answer-is-used', {
  good: [
    code(SAVE, 'useEffect(() => { setSaved(save(storage, progress)); }, [storage, progress]);'),
    code(SAVE, 'if (!save(storage, progress)) warn();'),
    code("import * as startChoice from '../lib/startChoice';", 'void startChoice.save(storage, next);'),
    // This one answers nothing.
    code("import { writeFlag } from '../lib/storedFlags';", 'writeFlag(RAIL_KEY, true);'),
    code("import { save } from 'somewhere';", 'save(storage, progress);'),
    code('', 'const save = () => {}; save(storage, progress);'),
    // The refusal reaches somebody.
    code('', 'const mine = async () => { const result = await mineBlock(); if (result.success) celebrate(result.winner); else setError(result.error); };'),
    code('', 'const mine = async () => { const result = await mineBlock(); if (result.ok) celebrate(); return result; };'),
    code('', 'const mine = async () => { const result = await mineBlock(); if (!result.ok) return; celebrate(); };'),
  ],
  bad: [
    // The effect of the missions, as it was.
    code(SAVE, 'useEffect(() => { save(storage, progress); }, [storage, progress]);'),
    code("import * as startChoice from '../lib/startChoice';", 'startChoice.save(storage, next);'),
    // Mine without an active miner: the model said why, the page did not.
    code('', 'const handleMine = async () => { const result = await mineBlock(); if (result && result.success) { celebrate(result.winner); } };'),
  ],
});
