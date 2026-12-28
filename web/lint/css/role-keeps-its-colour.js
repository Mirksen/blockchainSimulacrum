/**
 * Leading zeros of a hash were green, the colour of "valid", in some places and in the proof
 * colour in others. A selector that names a role in its last part takes the colour of that role.
 */
import { createRule } from './shared/createRule.js';

const word = (names) => new RegExp(`(?:^|[-_.\\s"'=#[])(?:${names})(?![a-z])`, 'i');
const ROLES = [
  { role: 'leading zeros', name: word('zeros?'), never: /var\(--(green|red|amber|blue)\)/, use: '--proof-color' },
  { role: 'a good state', name: word('valid|ok|intact'), never: /var\(--(red|amber)\)/, use: '--green' },
  { role: 'a bad state', name: word('invalid|broken|bad|err|error'), never: /var\(--(green|proof-color)\)/, use: '--red' },
];
const COLOURED = /^(color|fill|stroke|background|background-color|text-decoration|text-decoration-color|(border|outline)(-[a-z-]+)?)$/;

/** The part of a selector that names the element itself, without what it must not be. */
const subject = (selector) => selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').trim().split(/[\s>+~]+(?![^([]*[)\]])/).at(-1);

export default createRule(
  'role-keeps-its-colour',
  (selector, role, value, use) => `"${selector}" is ${role}, but gets ${value}. Use var(${use}) or a neutral text colour`,
  ({ root, report }) => root.walkDecls(COLOURED, (node) => {
    if (node.parent.type !== 'rule') return;
    for (const { role, name, never, use } of ROLES) {
      const wrong = node.value.match(never)?.[0];
      const selector = wrong && node.parent.selectors.find((item) => name.test(subject(item)));
      if (selector) report(node, selector, role, wrong, use);
    }
  }),
);
