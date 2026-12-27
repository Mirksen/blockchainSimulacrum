import { expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { comesLater } from '../lazyParts.js';
import { testRule } from './testRule.js';

// A test file of the app: the rule reads what App loads at once and what on demand.
const filename = fileURLToPath(new URL('../../src/__tests__/Example.test.jsx', import.meta.url));
const test = body => ({ filename, code: `import App from '../App'; ${body}` });

testRule('lazy-part-awaited', {
  good: [
    test(`async function edit() {
      fireEvent.click(tile());
      fireEvent.click(await arrived(() => screen.queryByRole('button', { name: 'Tamper with this block' })));
      expect(screen.getByLabelText('New amount')).toBeTruthy();
    }`),
    test("async function edit() { fireEvent.click(tile()); fireEvent.click(await screen.findByRole('button', { name: 'Tamper with this block' })); }"),
    // This text is part of the page itself.
    test("function skip() { fireEvent.click(tile()); screen.getByText('Skip to content'); }"),
    test("function look() { return screen.getByRole('button', { name: 'Tamper with this block' }); }"),
    // Imported directly, the part is there at once.
    { filename, code: "import { SelectedBlockCard } from '../components/workbench/SelectedBlockCard'; function edit() { render(<SelectedBlockCard />); screen.getByRole('button', { name: 'Tamper with this block' }); }" },
  ],
  bad: [
    // The block card had not been loaded yet, now and then.
    test("function edit() { fireEvent.click(tile()); fireEvent.click(screen.getByRole('button', { name: 'Tamper with this block' })); }"),
    // One round was enough on a fast machine: the card loads its sections after itself.
    test("async function edit() { fireEvent.click(tile()); await act(async () => { await vi.dynamicImportSettled(); }); fireEvent.click(screen.getByRole('button', { name: 'Tamper with this block' })); }"),
    // Any other pause is over before the part is there.
    test("async function edit() { fireEvent.click(tile()); await Promise.resolve(); screen.getByRole('button', { name: 'Tamper with this block' }); }"),
    test("async function edit() { await userEvent.click(tile()); screen.getByRole('button', { name: 'Tamper with this block' }); }"),
    test("async function edit() { await mine(); fireEvent.click(tile()); const button = screen.getByRole('button', { name: 'Tamper with this block' }); }"),
  ],
});

it('knows which texts of the app come later', () => {
  expect(comesLater(filename, ['../App'], 'Tamper with this block')).toBe(true);
  expect(comesLater(filename, ['../App'], 'Skip to content')).toBe(false);
  expect(comesLater(filename, ['../App'], 'No such text')).toBe(false);
});
