import { testRule } from './testRule.js';

testRule('no-glued-text', {
  good: [
    "expect(steps.map(step => step.textContent)).toEqual(['✓ The copy problem', '2 Take a fingerprint']);",
    "expect([...row.children].map(part => part.textContent)).toEqual(['#4', 'Coinbase → Lars', '1.5625']);",
    "expect(chain.textContent).toBe('GA1X');",
    "expect(button.getAttribute('aria-label')).toBe('Block2Details');",
  ],
  bad: [
    // A space between number and title turned the checks red.
    { code: "expect(steps.map(step => step.textContent)).toEqual(['✓The copy problem', '2Take a fingerprint']);", errors: 2 },
    "expect(head.textContent).toBe('HashCopy');",
    "expect(card.querySelector('h2').textContent).toContain('last 3Blocks');",
  ],
});
