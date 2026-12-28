// No unit test leaves this computer. The app talks to the real leaderboard unless told otherwise, so
// for eight weeks every run put the blocks it mined on it. Whatever a test asks elsewhere (fetch,
// XMLHttpRequest, a package) ends at the socket, and the app sees what it sees without a network.
import process from 'node:process';
import { Socket } from 'node:net';

const HERE = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const open = Socket.prototype.connect;

/** Where a call of `connect` goes: `(options)`, `(port, host)`, `(path)`, or node's own list of these. */
function hostOf(/** @type {any[]} */ args) {
  const [first, second] = Array.isArray(args[0]) ? args[0] : args;
  if (first && typeof first === 'object') return first.path ? 'localhost' : first.host ?? 'localhost';
  return typeof second === 'string' ? second : 'localhost';
}

Socket.prototype.connect = function connect(/** @type {any[]} */ ...args) {
  const host = hostOf(args);
  if (HERE.has(host)) return open.apply(this, /** @type {any} */ (args));
  process.nextTick(() => this.destroy(new Error(`a unit test reaches no server: ${host}`)));
  return this;
};
