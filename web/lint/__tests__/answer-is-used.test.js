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
  ],
  bad: [
    // The effect of the missions, as it was.
    code(SAVE, 'useEffect(() => { save(storage, progress); }, [storage, progress]);'),
    code("import * as startChoice from '../lib/startChoice';", 'startChoice.save(storage, next);'),
  ],
});
