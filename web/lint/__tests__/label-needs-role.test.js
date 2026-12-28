import { testRule } from './testRule.js';

testRule('label-needs-role', {
  good: [
    '<span role="img" aria-label="3 of 4 done" />',
    '<div role="group" tabIndex={0} aria-label={label} />',
    '<button aria-label="Close" />',
    '<section aria-label="Chain" />',
    '<div tabIndex={-1} ref={panel} />',
    // A component decides for itself what it does with the label.
    '<PaceMeter aria-label="Pace" />',
  ],
  bad: [
    "<span className={`chain-band-link${link.ok ? '' : ' is-broken'}`} tabIndex={0} aria-label={link.label}><LinkIcon /></span>",
    '<div aria-labelledby={id} />',
    '<code aria-label={answer}>{answer}</code>',
    { code: '<span tabIndex={0}>{short}</span>', errors: [{ messageId: 'focus' }] },
  ],
});
