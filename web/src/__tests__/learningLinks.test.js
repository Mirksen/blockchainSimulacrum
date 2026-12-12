import { expect, it } from 'vitest';
import { learningLink, lessonHash } from '../lib/learningLinks';

it.each(['repair', 'fork', 'nodes', 'confirmations', 'merkle', 'keys'])('round trips the %s example', id => {
  expect(learningLink(lessonHash('chain-lab', id).slice(2))).toEqual({ view: 'chain-lab', id });
});

it('keeps the existing entry points and ignores unknown or extended lesson IDs', () => {
  expect(learningLink('basics/sealed-pages')).toEqual({ view: 'basics', id: 'sealed-pages' });
  expect(learningLink('pool/miner')).toBeNull();
  expect(learningLink('chain-lab')).toEqual({ view: 'chain-lab', id: null });
  for (const id of ['constructor', 'unlisted', 'keys/anything', 'fork?choice=a', 'keys%2Fexample']) {
    expect(learningLink('chain-lab/' + id).id).toBeNull();
    expect(lessonHash('chain-lab', id)).toBe('#/chain-lab');
  }
});
