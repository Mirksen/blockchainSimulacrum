import { testRule } from './testRule.js';

testRule('patient-waits', {
  good: [
    "import './fixtures/patience'; const strip = await screen.findByRole('list', { name: 'Checks per block' });",
    "const row = await screen.findByRole('button', { name: 'Show' }, { timeout: 5000 });",
    'await waitFor(() => expect(done).toBe(true), { timeout: 30000 });',
    "const card = screen.getByRole('list');",
  ],
  bad: [
    // The checks per block did not arrive within a second.
    "const strip = await screen.findByRole('list', { name: 'Checks per block' });",
    'await waitFor(() => expect(done).toBe(true));',
    { code: "const a = await findByText('a'); const b = await within(a).findAllByRole('row');", errors: 2 },
  ],
});
