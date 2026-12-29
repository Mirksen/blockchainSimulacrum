// Operator commands for miner names. Uses the same DB_PATH as main.js, also while the server runs.
//   node src/admin.js hide <name>     hide a name (and every spelling that folds to it)
//   node src/admin.js unhide <name>   show it again
//   node src/admin.js list-hidden     one line per hidden (folded) name
//   node src/admin.js show <name>     everything stored under exactly this name, as JSON
//   node src/admin.js delete <name>   delete all of it for good
import { DatabaseSync } from 'node:sqlite';
import { NAME_RE, createHiddenNames, foldName } from './names.js';
import { deleteName, similarNames, storedUnder, tablesWithNames } from './storedNames.js';

const USAGE = 'usage: node src/admin.js hide <name> | unhide <name> | list-hidden | show <name> | delete <name>';

const [command, name, ...extra] = process.argv.slice(2);
const usageOk = ['hide', 'unhide', 'show', 'delete'].includes(command)
  ? typeof name === 'string' && NAME_RE.test(name) && extra.length === 0
  : command === 'list-hidden' && name === undefined;
if (!usageOk) {
  console.error(USAGE);
  process.exit(1);
}

const dbPath = process.env.DB_PATH || '/data/leaderboard.sqlite';
const db = new DatabaseSync(dbPath);
try {
  db.exec('PRAGMA busy_timeout = 5000;');
  // A mistyped path opens a new, empty file. "Nothing stored" would then be a wrong answer.
  if (tablesWithNames(db).length === 0) throw new Error(`no leaderboard in ${dbPath}`);
  const hidden = createHiddenNames(db);
  const label = name === undefined ? '' : `${name} (folded: ${foldName(name)})`;
  if (command === 'hide') {
    console.log(`${hidden.hide(name, Date.now()) ? 'hidden' : 'already hidden'}: ${label}`);
  } else if (command === 'unhide') {
    console.log(`${hidden.unhide(name) ? 'unhidden' : 'not hidden'}: ${label}`);
  } else if (command === 'show') {
    console.log(JSON.stringify({ name, hidden: hidden.isHidden(name), similar: similarNames(db, name), stored: storedUnder(db, name) }, null, 2));
  } else if (command === 'delete') {
    const { deleted, isLogEmpty } = deleteName(db, name);
    const rows = Object.values(deleted).reduce((sum, count) => sum + count, 0);
    console.log(rows === 0 ? `nothing stored: ${name}` : `deleted: ${name} (${Object.entries(deleted).map(([table, count]) => `${table} ${count}`).join(', ')})`);
    const similar = similarNames(db, name);
    if (similar.length > 0) console.log(`other spellings are still stored: ${similar.join(', ')}`);
    if (hidden.isHidden(name)) console.log(`still on the list of hidden names: ${foldName(name)}`);
    if (!isLogEmpty) throw new Error('the write-ahead log is in use and may still hold the name: run this command again');
  } else {
    const rows = hidden.list();
    for (const row of rows) console.log(`${row.folded}\t${new Date(Number(row.hiddenAt)).toISOString()}`);
    if (rows.length === 0) console.log('no hidden names');
  }
} catch (error) {
  console.error(/** @type {Error} */ (error).message);
  process.exitCode = 1;
} finally {
  db.close();
}
