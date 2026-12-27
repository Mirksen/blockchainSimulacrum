/** The leaderboard server and the proof rules it shares with the app. */
import { APP } from '../files.js';

/** What runs in production; the server's tests may take shortcuts. */
const RUNNING = ['server/src/**/*.js', 'shared/**/*.mjs'];

export default [
  {
    files: RUNNING,
    rules: {
      'pow/statements-in-transaction': 'error',
      'pow/publish-after-last-await': 'error',
      'pow/interval-has-owner': 'error',
      'pow/narrow-ranking-query': 'error',
      'pow/no-url-base': 'error',
    },
  },
  // What the app may do with the answers of this server.
  { files: APP, rules: { 'pow/no-sum-of-page': 'error' } },
];
