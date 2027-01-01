// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MempoolCard } from '../components/workbench/MempoolCard';
import { setLanguage } from '../i18n.js';

afterEach(cleanup);

const participants = [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Chris' }];
const transactions = [{ from: 'Alice', to: 'Bob', amount: 0.25, reference: 'Coffee' }, { from: 'Chris', to: 'Alice', amount: 0.1, reference: 'Rent split' }];
const card = () => screen.getByRole('region', { name: 'Mempool' });
const newTx = () => screen.getByRole('button', { name: 'New transaction' });

describe('MempoolCard', () => {
  it('suggests following a payment only when the learner has no competing instruction', () => {
    const hint = 'Select a payment to follow it into a block.';
    const view = props => <MempoolCard nextIndex={2} transactions={transactions} onOpenTransaction={vi.fn()} {...props} />;
    const { rerender } = render(view({}));
    expect(screen.getByText(hint)).toBeTruthy();
    rerender(view({ firstPaymentReady: true }));
    expect(screen.queryByText(hint)).toBeNull();
    // On reload the recap is gone but the mission still points to the form.
    rerender(view({ coach: { target: 'workbench.new-transaction', label: 'Send a payment' } }));
    expect(screen.getByText('Send a payment')).toBeTruthy();
    expect(screen.queryByText(hint)).toBeNull();
    rerender(view({ paused: true }));
    expect(screen.queryByText(hint)).toBeNull();
    rerender(view({}));
    expect(screen.getByText(hint)).toBeTruthy();
    fireEvent.click(newTx());
    expect(screen.queryByText(hint)).toBeNull();
  });

  it('returns keyboard focus to New transaction after cancelling its inline form', () => {
    render(<MempoolCard participants={participants} nextIndex={1} />);
    expect(card().textContent).toContain('Mine block #1 first.');
    expect(card().textContent).not.toContain('Add one with + Transaction');
    newTx().focus();
    fireEvent.click(newTx());
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    cancel.focus();
    fireEvent.click(cancel);
    expect(document.activeElement).toBe(newTx());
  });
  it('idle: pending pill, rows, coinbase line and a glowing New transaction', () => {
    render(<MempoolCard transactions={transactions} nextIndex={5} participants={participants} reward={1.5625} newTxGlow />);
    const text = card().textContent;
    expect(text).toContain('2 pending');
    expect(text).toContain('goes into #5');
    expect(text).toContain('Alice → BobCoffee');
    expect(text).toContain('0.25');
    expect(text).toContain('0.10');
    expect(text).toContain('Coinbase → winner');
    expect(text).toContain('added when #5 is mined');
    expect(text).toContain('1.5625');
    expect(text).not.toContain('being mined into');
    expect(newTx().classList.contains('btn-tinted')).toBe(true);
    expect(newTx().classList.contains('is-quiet')).toBe(false);
  });

  it('mining: rows read "being mined into #N" and New transaction loses its glow', () => {
    render(<MempoolCard transactions={transactions} nextIndex={5} mining participants={participants} newTxGlow={false} />);
    expect(screen.getAllByText('being mined into #5')).toHaveLength(2);
    expect(card().textContent).toContain('2 in #5');
    expect(newTx().classList.contains('is-quiet')).toBe(true);
  });

  it('a row names way, amount and purpose apart and is described by where it goes', async () => {
    const chosen = { id: 'a', tx: { id: 'a' }, from: 'Alice', to: 'Bob', amount: 0.00000001, reference: 'Rent Split' };
    const late = { id: 'b', tx: { id: 'b' }, from: 'Bob', to: 'Chris', amount: 0.1, waits: 'full' };
    const view = props => <MempoolCard transactions={[chosen, late]} nextIndex={2} participants={participants} onOpenTransaction={vi.fn()} {...props} />;
    const { rerender } = render(view({}));
    const row = name => screen.getByRole('button', { name });
    const first = 'Details of Alice to Bob, 0.00000001, reference: Rent Split';
    const goal = name => document.getElementById(row(name).getAttribute('aria-describedby')).textContent.trim();
    expect(goal(first)).toBe('goes into #2');
    rerender(view({ mining: true }));
    expect(goal(first)).toBe('being mined into #2');
    expect(goal('Details of Bob to Chris, 0.10')).toBe('waits · block full');
    expect(card().querySelector('[aria-live], li [role=status]')).toBeNull();
    try {
      await act(async () => { await setLanguage('de'); });
      rerender(view({ mining: true }));
      expect(goal('Details: von Alice an Bob, 0,00000001, Verwendungszweck: Rent Split')).toBe('im Mining für #2');
      expect(screen.getByText('Rent Split')).toBeTruthy();
    } finally { await act(async () => { await setLanguage('en'); }); }
    rerender(view({}));
    expect(goal(first)).toBe('goes into #2');
    // While the chain is broken no next block takes it, and a receipt has no next block.
    rerender(view({ paused: true }));
    expect(row(first).getAttribute('aria-describedby')).toBeNull();
    rerender(view({ settled: 2 }));
    expect(row(first).getAttribute('aria-describedby')).toBeNull();
  });

  it('empty: says what is recorded and the next step', () => {
    render(<MempoolCard transactions={[]} nextIndex={3} participants={participants} />);
    expect(card().textContent).toContain('Empty');
    expect(card().textContent).toContain('No transactions waiting.');
    expect(card().textContent).toContain('added when #3 is mined');
  });

  it('mines only the included five while keeping all eight pending and three waiting visible', () => {
    const batch = Array.from({ length: 8 }, (_, index) => ({ from: 'Wallet Fixture', to: 'Recipient Fixture', amount: 0.1,
      waits: index < 5 ? null : 'full' }));
    render(<MempoolCard transactions={batch} space={{ bytes: 1250, capacity: 1300, included: 5, total: 8 }} nextIndex={3} mining />);
    expect(card().textContent).toContain('5 in #3');
    expect(card().textContent).toContain('8 pending · 3 waiting');
    expect(screen.getAllByText('being mined into #3')).toHaveLength(5);
    expect(card().querySelectorAll('.is-waiting')).toHaveLength(3);
    expect(card().querySelectorAll('.mempool-card-tx.is-mining')).toHaveLength(5);
  });

  it('leaves pending payments outside the historical block during re-mining', () => {
    render(<MempoolCard transactions={transactions} nextIndex={5} remining={2} />);
    expect(card().textContent).toContain('2 pending');
    expect(card().textContent).toContain('waiting during re-mine #2');
    expect(card().textContent).not.toContain('being mined into');
    expect(card().querySelectorAll('.mempool-card-tx.is-mining')).toHaveLength(0);
  });

  it('keeps the first payment draft but cannot submit before the first reward', () => {
    const onCreateTransaction = vi.fn();
    const props = { participants: ['Alice', 'Bob'], onCreateTransaction, onPreviewTransaction: vi.fn() };
    const { rerender } = render(<MempoolCard {...props} nextIndex={1} />);
    fireEvent.click(newTx());
    const form = screen.getByRole('form');
    expect(within(form).getByRole('button', { name: 'Go to mining' })).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('From'), { target: { value: 'Alice' } });
    fireEvent.change(within(form).getByLabelText('To'), { target: { value: 'Bob' } });
    fireEvent.change(within(form).getByLabelText(/^Amount/), { target: { value: '1' } });
    expect(form.querySelector('[type=submit]').disabled).toBe(true);
    fireEvent.submit(form);
    expect(onCreateTransaction).not.toHaveBeenCalled();
    expect(props.onPreviewTransaction).not.toHaveBeenCalled();
    rerender(<MempoolCard {...props} nextIndex={2} />);
    expect(within(form).queryByRole('button', { name: 'Go to mining' })).toBeNull();
    expect(form.querySelector('[type=submit]').disabled).toBe(false);
    expect(within(form).getByLabelText(/^Amount/).value).toBe('1');
    expect(props.onPreviewTransaction).toHaveBeenCalled();
  });

  it('New transaction opens the form at the top of the card and validates it', () => {
    const onCreateTransaction = vi.fn();
    render(<MempoolCard transactions={transactions} nextIndex={5} participants={participants} onCreateTransaction={onCreateTransaction} />);
    expect(newTx().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(newTx());
    expect(newTx().getAttribute('aria-expanded')).toBe('true');
    const form = screen.getByRole('form', { name: 'New transaction' });
    expect(form.compareDocumentPosition(screen.getByRole('list', { name: 'Pending transactions' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const submit = within(form).getByRole('button', { name: 'Add to mempool' });

    fireEvent.click(submit);
    expect(screen.getByRole('alert').textContent).toBe('Choose a sender and a recipient.');
    fireEvent.change(within(form).getByLabelText('From'), { target: { value: 'Alice' } });
    fireEvent.change(within(form).getByLabelText('To'), { target: { value: 'Alice' } });
    fireEvent.click(submit);
    expect(screen.getByRole('alert').textContent).toBe('Sender and recipient must be different wallets.');
    fireEvent.change(within(form).getByLabelText('To'), { target: { value: 'Bob' } });
    fireEvent.change(within(form).getByLabelText(/^Amount/), { target: { value: '0' } });
    fireEvent.click(submit);
    expect(screen.getByRole('alert').textContent).toBe('Enter an amount greater than 0.');
    expect(onCreateTransaction).not.toHaveBeenCalled();
  });

  it('keeps both wallet identities through renames and reuse of the old names', () => {
    const create = vi.fn(() => ({ ok: true }));
    const preview = vi.fn((_, amount) => ({ funded: true, amount: amount * 1e8, coins: [], fee: 0, change: 0 }));
    const view = people => <MempoolCard nextIndex={2} participants={people} onCreateTransaction={create} onPreviewTransaction={preview} />;
    const original = [{ name: 'From1', publicKey: 'key-1' }, { name: 'To1', publicKey: 'key-2' }];
    const { rerender } = render(view(original));
    fireEvent.click(newTx());
    const from = screen.getByLabelText('From');
    const to = screen.getByLabelText('To');
    fireEvent.change(from, { target: { value: 'From1' } });
    fireEvent.change(to, { target: { value: 'To1' } });
    fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: '0.01' } });
    const renamed = [{ name: 'From2', publicKey: 'key-1' }, { name: 'To2', publicKey: 'key-2' }];
    rerender(view(renamed));
    expect([from.value, to.value]).toEqual(['From2', 'To2']);
    rerender(view([...renamed, { name: 'From1', publicKey: 'key-3' }, { name: 'To1', publicKey: 'key-4' }]));
    expect(screen.getByRole('status').textContent).toContain('to To2');
    expect(preview).toHaveBeenLastCalledWith('From2', 0.01, 5, '');
    fireEvent.submit(screen.getByRole('form'));
    expect(create).toHaveBeenCalledWith('From2', 'To2', 0.01, '', 5);
  });

  it('never remaps a draft to the same names on a replacement chain', () => {
    const create = vi.fn();
    const view = key => <MempoolCard nextIndex={2} onCreateTransaction={create}
      participants={[{ name: 'Sender', publicKey: key + '1' }, { name: 'Receiver', publicKey: key + '2' }]} />;
    const { rerender } = render(view('old'));
    fireEvent.click(newTx());
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'Sender' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'Receiver' } });
    fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: '0.01' } });
    rerender(view('new'));
    expect(screen.getByLabelText('From').value).toBe('');
    expect(screen.getByLabelText('To').value).toBe('');
    fireEvent.submit(screen.getByRole('form'));
    expect(create).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText('From'));
  });

  // The keypad of a phone follows its region: with the page in English it may have a comma alone.
  it.each([['en', '0,5', '0.5'], ['en', '0.5', '0.5'], ['de', '0,5', '0,5'], ['de', '0.5', '0,5']])('takes an amount on the page in %s typed as %s', async (language, typed, shown) => {
    const create = vi.fn(() => ({ ok: true }));
    try {
      render(<MempoolCard nextIndex={2} participants={participants} onCreateTransaction={create} />);
      fireEvent.click(newTx());
      await act(() => setLanguage(language, false));
      const form = document.querySelector('#mempool-card-form');
      const [from, to] = form.querySelectorAll('select');
      fireEvent.change(from, { target: { value: 'Alice' } });
      fireEvent.change(to, { target: { value: 'Bob' } });
      const amount = form.querySelector('[inputmode=decimal]');
      fireEvent.change(amount, { target: { value: typed } });
      expect(amount.value).toBe(shown);
      fireEvent.submit(form);
      expect(create).toHaveBeenCalledExactlyOnceWith('Alice', 'Bob', 0.5, '', expect.any(Number));
    } finally { await act(() => setLanguage('en', false)); }
  });

  it('explains only the first error at its field and never previews a rejected draft', () => {
    const create = vi.fn();
    const preview = vi.fn((_, amount) => amount > 1 ? { funded: false, balance: 100000000 }
      : { funded: true, amount: amount * 1e8, coins: [], fee: 0, change: 0 });
    render(<MempoolCard nextIndex={2} participants={participants} onCreateTransaction={create} onPreviewTransaction={preview} />);
    fireEvent.click(newTx());
    const form = screen.getByRole('form');
    const from = within(form).getByLabelText('From');
    const to = within(form).getByLabelText('To');
    const amount = within(form).getByLabelText(/^Amount/);
    const ref = within(form).getByLabelText('Reference');
    const invalid = (field, text) => {
      fireEvent.submit(form);
      const note = within(form).getByRole('alert');
      expect(note.textContent).toMatch(text);
      expect(document.activeElement).toBe(field);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(field.getAttribute('aria-describedby')).toBe(note.id);
      expect(within(form).queryByRole('status')).toBeNull();
      expect(create).not.toHaveBeenCalled();
    };
    invalid(from, /Choose/);
    fireEvent.change(from, { target: { value: 'Alice' } });
    invalid(to, /Choose/);
    fireEvent.change(to, { target: { value: 'Alice' } });
    fireEvent.change(amount, { target: { value: '0.2' } });
    invalid(to, /different wallets/);
    fireEvent.change(amount, { target: { value: '0.000000001' } });
    fireEvent.change(to, { target: { value: 'Bob' } });
    invalid(amount, /8 decimal/);
    for (const value of ['0.000000010', '0.999999999999999999', '1e-4', '0x1']) {
      fireEvent.change(amount, { target: { value } });
      invalid(amount, /8 decimal/);
    }
    expect(preview).not.toHaveBeenCalled();
    fireEvent.change(amount, { target: { value: '9' } });
    invalid(amount, /Not enough/);
    fireEvent.change(amount, { target: { value: '0.00000001' } });
    expect(within(form).getByRole('status').textContent).toContain('0.00000001');
    expect(within(form).queryByRole('alert')).toBeNull();
    fireEvent.change(ref, { target: { value: 'ü'.repeat(41) } });
    invalid(ref, /80 bytes/);
    expect(amount.value).toBe('0.00000001');
  });

  it('creates a transaction, keeps inputs on error and closes on success', () => {
    const onCreateTransaction = vi.fn()
      .mockReturnValueOnce({ ok: false, error: 'Insufficient funds. Balance: 0.6, Required: 0.90000001' })
      .mockReturnValueOnce({ ok: true });
    render(<MempoolCard transactions={transactions} nextIndex={5} participants={['Alice', 'Bob']} onCreateTransaction={onCreateTransaction} />);
    fireEvent.click(newTx());
    const form = screen.getByRole('form', { name: 'New transaction' });
    fireEvent.change(within(form).getByLabelText('From'), { target: { value: 'Alice' } });
    fireEvent.change(within(form).getByLabelText('To'), { target: { value: 'Bob' } });
    fireEvent.change(within(form).getByLabelText(/^Amount/), { target: { value: '0.9' } });
    fireEvent.change(within(form).getByLabelText('Reference'), { target: { value: ' Lunch ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add to mempool' }));
    expect(onCreateTransaction).toHaveBeenLastCalledWith('Alice', 'Bob', 0.9, 'Lunch', 5);
    expect(screen.getByRole('alert').textContent).toContain('Insufficient funds');
    expect(within(form).getByLabelText(/^Amount/).value).toBe('0.9');
    fireEvent.click(within(form).getByRole('button', { name: 'Add to mempool' }));
    expect(onCreateTransaction).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('joins the Auto-transact toggle to the right of New transaction, as Auto-mine beside Mining', () => {
    const onAutoTransact = vi.fn();
    render(<MempoolCard transactions={[]} nextIndex={5} participants={participants} onAutoTransact={onAutoTransact} />);
    const group = screen.getByRole('group', { name: 'Transaction controls' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map(button => button.getAttribute('aria-label') ?? button.textContent)).toEqual(['New transaction', 'Auto-transact']);
    expect(buttons[1].textContent).toBe('Auto');
    expect(buttons[1].classList.contains('repeat-toggle')).toBe(true);
    fireEvent.click(buttons[1]);
    expect(onAutoTransact).toHaveBeenCalledWith(true);
  });

  it('full block: names the room, how many fit and why each other transfer waits', () => {
    const queued = [
      { id: 'a', from: 'Alice', to: 'Bob', amount: 0.25, inputs: 1, fee: 0.00005, size: 250, rate: 20 },
      { id: 'b', from: 'Bob', to: 'Chris', amount: 0.1, inputs: 1, fee: 0.00000226, size: 226, rate: 1, waits: 'full' },
      { id: 'c', from: 'Bob', to: 'Alice', amount: 0.1, fee: 0.0000452, size: 226, rate: 20, waits: 'parent' },
      { id: 'd', from: 'Chris', to: 'Alice', amount: 0.1, fee: null, size: 226, rate: null, waits: 'invalid' }
    ];
    render(<MempoolCard transactions={queued} nextIndex={7} participants={participants}
      space={{ bytes: 250, capacity: 1300, included: 1, total: 4 }} />);
    const text = card().textContent;
    expect(text).toContain('1 of 4 fit into #7');
    expect(text).toContain('Block space #7');
    expect(text).toContain('250 B of 1,300 B');
    expect(text).toContain('3 wait');
    expect(screen.getByRole('meter', { name: 'Block space of #7' }).getAttribute('aria-valuenow')).toBe('250');
    expect(text).toContain('250 B · 20 sat/B');
    expect(text).toContain('226 B · 1 sat/B');
    expect(screen.getByText('waits · block full').getAttribute('data-hint')).toContain('higher fees per byte');
    expect(screen.getByText('waits for another payment')).toBeTruthy();
    expect(screen.getByText('invalid after an edit').className).toContain('is-invalid');
    expect(document.querySelectorAll('.mempool-card-tx.is-waiting')).toHaveLength(3);
  });

  it('mining with a full block: the fitting rows are mined, the others keep waiting', () => {
    const queued = [
      { id: 'a', from: 'Alice', to: 'Bob', amount: 0.25, size: 250, rate: 20 },
      { id: 'b', from: 'Bob', to: 'Chris', amount: 0.1, size: 226, rate: 1, waits: 'full' }
    ];
    render(<MempoolCard transactions={queued} nextIndex={7} mining participants={participants} space={{ bytes: 250, capacity: 1300, included: 1, total: 2 }} />);
    expect(screen.getAllByText('being mined into #7')).toHaveLength(1);
    expect(screen.getAllByText('waits · block full')).toHaveLength(1);
  });

  it('a payment that came during the search waits for its end, and says why', async () => {
    const queued = [
      { id: 'a', from: 'Alice', to: 'Bob', amount: 0.25, size: 250, rate: 5 },
      { id: 'b', from: 'Bob', to: 'Chris', amount: 0.1, size: 226, rate: 20, waits: 'late' }
    ];
    const view = () => <MempoolCard transactions={queued} nextIndex={7} mining participants={participants} space={{ bytes: 250, capacity: 1300, included: 1, total: 2 }} />;
    const { rerender } = render(view());
    expect(screen.getAllByText('being mined into #7')).toHaveLength(1);
    expect(card().textContent).toContain('1 in #7');
    expect(card().textContent).toContain('2 pending · 1 waiting');
    const state = screen.getByText('waits until #7 is found');
    expect(state.className).toContain('is-late');
    expect(state.getAttribute('data-hint')).toContain('has its chance in the next block');
    try {
      await act(async () => { await setLanguage('de'); });
      rerender(view());
      expect(screen.getByText('wartet, bis #7 gefunden ist')).toBeTruthy();
    } finally { await act(async () => { await setLanguage('en'); }); }
  });

  describe('on a phone in free play', () => {
    const queue = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, tx: { id: i }, from: 'Alice', to: 'Bob', amount: (i + 1) / 10, waits: i > 4 ? 'full' : null }));
    const space = { bytes: 1130, capacity: 1300, included: 5, total: 8 };
    const amounts = () => [...document.querySelectorAll('.mempool-card-tx[data-txid] .mempool-card-amt')].map(cell => cell.textContent);
    const steps = () => [...document.querySelectorAll('.mempool-card-list > li')].map(row => row.className.split(' ').at(-1));
    const Phone = ({ waiting = queue, ...props }) => <MempoolCard queue={{ transactions: waiting, space }} transactions={waiting} space={space} showSpace={false}
      nextIndex={2} participants={participants} onOpenTransaction={vi.fn()} {...props} />;
    beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
    afterEach(() => vi.unstubAllGlobals());

    it('shows five payments, counts the others and opens the whole queue on request', () => {
      const { rerender } = render(<Phone />);
      expect(amounts()).toEqual(['0.10', '0.20', '0.30', '0.40', '0.50']);
      expect(steps().slice(-2)).toEqual(['mempool-card-more', 'is-coinbase']);
      const more = screen.getByRole('button', { name: '3 more waiting' });
      more.focus();
      fireEvent.click(more);
      expect(amounts()).toHaveLength(8);
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show fewer', expanded: true }));
      // It stays open while a block takes its payments along, and can be closed with a short queue too.
      rerender(<Phone settled={2} transactions={queue.slice(0, 5)} waiting={queue.slice(5)} />);
      rerender(<Phone waiting={queue.slice(5)} />);
      fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
      expect(amounts()).toHaveLength(3);
      expect(screen.getByText('Tap a payment to follow it.')).toBeTruthy();
      expect(screen.queryByText('Select a payment to follow it into a block.')).toBeNull();
    });

    it('says that payments wait only when the next block has no room for them', () => {
      const { rerender } = render(<Phone waiting={queue.slice(0, 6)} />);
      expect(screen.getByRole('button', { name: '1 more waiting' })).toBeTruthy();
      rerender(<Phone waiting={queue.map(tx => ({ ...tx, waits: tx.id === 'p7' ? 'full' : null }))} />);
      expect(screen.getByRole('button', { name: '3 more' })).toBeTruthy();
      rerender(<Phone waiting={queue.slice(0, 6).map(tx => ({ ...tx, waits: null }))} />);
      expect(screen.getByRole('button', { name: '1 more' })).toBeTruthy();
    });

    it('a receipt shows all its payments and still counts what waits', () => {
      render(<Phone settled={2} transactions={queue.slice(0, 6)} waiting={queue.slice(6)} />);
      expect(amounts()).toHaveLength(6);
      expect(screen.getByRole('button', { name: '2 more waiting' })).toBeTruthy();
      expect(steps().at(-1)).toBe('mempool-card-more');
    });

    it('keeps the followed payment and the one just sent in view', () => {
      const followed = { payment: { txid: 'p7' }, onOpen: vi.fn(), onStop: vi.fn() };
      const mine = { id: 'mine' };
      const waiting = [...queue, { id: 'p8', tx: mine, from: 'Alice', to: 'Bob', amount: 0.9, waits: 'full' }];
      const props = { followed, onCreateTransaction: () => ({ ok: true, tx: mine }), waiting: queue };
      const { rerender } = render(<Phone {...props} />);
      expect(amounts()).toEqual(['0.10', '0.20', '0.30', '0.40', '0.80']);
      fireEvent.click(newTx());
      const field = name => screen.getByRole('form', { name: 'New transaction' }).elements.namedItem(name);
      fireEvent.change(field('from'), { target: { value: 'Alice' } });
      fireEvent.change(field('to'), { target: { value: 'Bob' } });
      fireEvent.change(field('amount'), { target: { value: '0.9' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add to mempool' }));
      rerender(<Phone {...props} waiting={waiting} />);
      expect(amounts()).toEqual(['0.10', '0.20', '0.30', '0.80', '0.90']);
      expect(screen.getByRole('button', { name: '4 more' }), 'Two of them fit into the next block').toBeTruthy();
    });

    it('keeps the line about block space while Details are open, also behind a receipt', () => {
      const { rerender } = render(<Phone showSpace />);
      rerender(<Phone showSpace settled={1} space={null} transactions={queue.slice(0, 5)} />);
      expect(screen.getByRole('meter', { name: 'Block space of #2' }).getAttribute('aria-valuenow')).toBe('1130');
    });

    it('leaves the card of the step-by-step view and of wide windows alone', () => {
      const { unmount } = render(<Phone queue={undefined} />);
      expect(amounts()).toHaveLength(8);
      expect(steps()).not.toContain('mempool-card-more');
      unmount();
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
      render(<Phone />);
      expect(amounts()).toHaveLength(8);
      expect(steps()).not.toContain('mempool-card-more');
    });
  });

  it('everything fits: no waiting count and the familiar "goes into #N"', () => {
    render(<MempoolCard transactions={transactions} nextIndex={5} participants={participants} space={{ bytes: 452, capacity: 1300, included: 2, total: 2 }} />);
    expect(card().textContent).toContain('goes into #5');
    expect(document.querySelector('.mempool-card-space-waiting')).toBeNull();
  });

  it('prices the transfer at the chosen fee rate and shows its size in the preview', () => {
    const onCreateTransaction = vi.fn().mockReturnValue({ ok: true });
    const onPreviewTransaction = vi.fn((from, amount, rate) => ({ funded: true, coins: [{ value: 50000000 }], amount: amount * 1e8,
      change: 50000000 - amount * 1e8 - rate * 226, fee: rate * 226, size: 226, feeRate: rate }));
    render(<MempoolCard transactions={[]} nextIndex={5} participants={['Alice', 'Bob']} onCreateTransaction={onCreateTransaction} onPreviewTransaction={onPreviewTransaction} />);
    fireEvent.click(newTx());
    const form = screen.getByRole('form', { name: 'New transaction' });
    const rate = within(form).getByLabelText('Fee rate');
    expect([...rate.options].map(option => option.textContent)).toEqual(['1 sat/B · low', '5 sat/B · normal', '20 sat/B · high']);
    expect(rate.value).toBe('5');
    fireEvent.change(within(form).getByLabelText('From'), { target: { value: 'Alice' } });
    fireEvent.change(within(form).getByLabelText('To'), { target: { value: 'Bob' } });
    fireEvent.change(within(form).getByLabelText(/^Amount/), { target: { value: '0.1' } });
    fireEvent.change(rate, { target: { value: '20' } });
    expect(onPreviewTransaction).toHaveBeenLastCalledWith('Alice', 0.1, 20, '');
    expect(screen.getByRole('status').textContent).toContain('(about 226 B at 20 sat/B)');
    fireEvent.click(within(form).getByRole('button', { name: 'Add to mempool' }));
    expect(onCreateTransaction).toHaveBeenLastCalledWith('Alice', 'Bob', 0.1, '', 20);
  });

  it('marks New transaction as the coach target', () => {
    render(<MempoolCard transactions={transactions} nextIndex={5} participants={participants}
      coach={{ target: 'workbench.new-transaction', label: 'Step 1 · new transaction' }} />);
    const mark = document.querySelector('[data-coach-target="workbench.new-transaction"]');
    expect(mark.classList.contains('is-active')).toBe(true);
    expect(mark.contains(newTx())).toBe(true);
  });
});
