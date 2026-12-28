import { testRule } from './testRule.js';

testRule('number-said-twice', {
  good: [
    '<li><span className="mission-rail-ic" aria-hidden="true">{done ? <Check /> : index + 1}</span><span>Mission {index + 1}</span></li>',
    // Two numbers that differ.
    '<li><b>{height}</b><span>{count} blocks</span></li>',
    // The whole row has one name.
    '<li aria-label={label}><b>{index + 1}</b><span>Mission {index + 1}</span></li>',
  ],
  bad: [
    '<li><span className="mission-rail-ic">{done ? <Check /> : index + 1}</span><span className="mission-rail-tx"><small>Mission {index + 1}</small></span></li>',
    '<li><i>{n}</i><span>{t("Step {n}", { n })}</span></li>',
  ],
});
