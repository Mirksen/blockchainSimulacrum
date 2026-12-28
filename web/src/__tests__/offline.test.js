import { createServer, get } from 'node:http';
import { get as getSafely } from 'node:https';
import { expect, it } from 'vitest';
import { POOL_API } from '../lib/poolApi';

const asked = (/** @type {typeof get} */ ask, /** @type {string} */ url) => new Promise((answered) => {
  ask(url, answered).on('error', answered);
});

it('a unit test does not reach the leaderboard, whatever it asks with', async () => {
  const lost = await fetch(`${POOL_API}/api/health`).then(() => null, reason => reason.cause);
  expect(lost?.message).toBe(`a unit test reaches no server: ${new URL(POOL_API).hostname}`);
  expect(await asked(getSafely, `${POOL_API}/api/health`)).toBeInstanceOf(Error);
  expect(await asked(get, 'http://pool.invalid/')).toMatchObject({ message: expect.stringContaining('reaches no server') });
});

it('a server on this computer still answers', async () => {
  const server = createServer((_, response) => response.end('here'));
  await new Promise(done => server.listen(0, '127.0.0.1', () => done(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('here');
  server.close();
});
