// The saved chain once it outgrows localStorage (lib/chainStore.js decides that and loads this
// module then): one IndexedDB store with one record per block, by height, and one `head` record
// with everything else. A save writes only the blocks that changed, all in one transaction, so
// the database always holds a complete chain: the last one that fitted.
//
// Two tabs may both save. Each run of saves has its own `writer`; when the head names another
// one, the save replaces every block, so the blocks of two chains never mix.
import { blockRecord } from './blockchain';
import { CHAIN_KEY, LONG_MARKER, serializeChain } from './chainStore';

const DATABASE = 'proofofwork-chain';
const STORE = 'chain';
const HEAD = 'head';
// A browser can leave a request unanswered; the app must not wait for it forever.
const PATIENCE_MS = 8000;

let opened = null;   // Promise of the open database.
// `blocks` are the texts as of `revision` (index 0 is block 1), `dirty` the ones not written yet.
let kept = null;
let writing = false;
let stored = false;  // Whether the database may hold something.

function open() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    const timer = setTimeout(() => reject(new Error('IndexedDB does not answer')), PATIENCE_MS);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      clearTimeout(timer);
      const database = request.result;
      database.onversionchange = () => database.close();
      database.onclose = () => { opened = null; };
      resolve(database);
    };
  }).catch(error => { opened = null; throw error; });
  return opened;
}

// Runs `work(store)` in one transaction; resolves once the browser has completed it.
async function transact(mode, work) {
  const database = await open();
  return new Promise((resolve, reject) => {
    let result;
    let transaction;
    try { transaction = database.transaction(STORE, mode); } catch (error) { opened = null; throw error; }
    transaction.oncomplete = () => resolve(result?.());
    transaction.onabort = () => reject(transaction.error ?? new Error('Save aborted'));
    result = work(transaction.objectStore(STORE));
  });
}

const start = (chain, storage, report, head, blocks) => {
  kept = { chain, storage, report, writer: `${Date.now()}-${Math.random()}`, head, blocks, revision: 0, dirty: new Set(), state: 'saving' };
};

/** Reads the saved chain into this module (`saved` returns it); false when there is none. */
export async function read() {
  stored = true;
  const [head, blocks] = await transact('readonly', store => {
    const requests = [store.get(HEAD), store.getAll(IDBKeyRange.bound(1, Number.MAX_SAFE_INTEGER))];
    return () => requests.map(request => request.result);
  });
  if (!head || head.count !== blocks.length) return false;
  start(null, null, () => {}, head.text, blocks);
  return true;
}

/** The chain as last saved or read, in the form deserializeChain takes; null when there is none. */
export function saved() {
  return kept && { ...JSON.parse(kept.head), blocks: JSON.parse(`[${kept.blocks.join(',')}]`) };
}

/** Keeps `chain`, which is `saved()` restored; `report(saveState)` hears how each save ended. */
export function hold(chain, storage, report) {
  Object.assign(kept, { chain, storage, report, state: 'saved' });
}

/** Whether `chain` is the one kept here. */
export const holds = chain => kept !== null && kept.chain === chain;

/** Starts to keep `chain` here. The marker in `storage` follows once it is written. */
export function begin(chain, storage, report) {
  start(chain, storage, report, '', []);
  return save();
}

/** Saves the kept chain in the background; returns the state of the last save that ended. */
export function save() {
  const { chain, revision } = kept;
  const from = kept.blocks.length;
  const { blocks, ...head } = serializeChain(chain, from);
  const update = (index, block) => {
    const text = JSON.stringify(block);
    if (kept.blocks[index] === text) return;
    kept.blocks[index] = text;
    kept.dirty.add(index);
  };
  // An undo or re-mine changes an old record too. New blocks already include any edits.
  for (const [height, changed] of chain.editedAt) {
    if (changed > revision && height > 0 && height <= from) update(height - 1, blockRecord(chain.blockArray[height]));
  }
  blocks.forEach((block, offset) => update(from + offset, block));
  kept.revision = chain.revision;
  kept.head = JSON.stringify(head);
  void write();
  return kept.state;
}

async function write() {
  if (writing) return;
  writing = true;
  let save, head;
  do {
    save = kept;
    head = save.head;
    const { writer } = save;
    const blocks = [...save.blocks];
    const dirty = [...save.dirty];
    save.dirty.clear();
    stored = true;
    try {
      await transact('readwrite', store => {
        const before = store.get(HEAD);
        before.onsuccess = () => {
          try {
            const mine = before.result?.writer === writer;
            if (!mine) store.clear();
            for (const index of mine ? dirty : blocks.keys()) store.put(blocks[index], index + 1);
            store.put({ writer, count: blocks.length, text: head }, HEAD);
          } catch {
            // Not every browser ends the transaction for an error thrown here.
            store.transaction.abort();
          }
        };
      });
      if (save === kept) save.storage.setItem(CHAIN_KEY, LONG_MARKER);
      save.state = 'saved';
    } catch {
      // The database keeps the last save that fitted; the next change tries again.
      dirty.forEach(index => save.dirty.add(index));
      save.state = 'too-large';
    }
    if (save === kept) save.report(save.state);
    // A second edit of the same output can change a block without changing the head.
  } while (kept && (kept !== save || (save.state === 'saved' && (save.dirty.size || save.head !== head))));
  writing = false;
}

/** Forgets the chain kept here and removes it from the database: a newer save counts now. */
export function clear() {
  kept = null;
  if (!stored) return;
  stored = false;
  transact('readwrite', store => { store.clear(); }).catch(() => { stored = true; });
}
