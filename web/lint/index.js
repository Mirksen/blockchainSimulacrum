import { defineConfig, globalIgnores } from 'eslint/config';
import base from './config/base.js';
import app from './config/app.js';
import a11y from './config/a11y.js';
import text from './config/text.js';
import tests from './config/tests.js';
import scripts from './config/scripts.js';
import server from './config/server.js';
import terminal from './config/terminal.js';

export default defineConfig([
  globalIgnores(['**/dist/**', '**/node_modules/**', '**/.wrangler/**']),
  ...base,
  ...app,
  ...a11y,
  ...text,
  ...tests,
  ...scripts,
  ...server,
  ...terminal,
]);
