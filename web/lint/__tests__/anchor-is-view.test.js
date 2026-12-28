import { testRule } from './testRule.js';

testRule('anchor-is-view', {
  good: [
    '<a href="#/hash-lab">Hash lab</a>',
    '<a href={`#/pool/${name}`}>{name}</a>',
    '<a href="/lessons/">Lessons</a>',
    // The skip link of today: it stays in the view and moves the focus itself.
    '<a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); main.current.focus(); }}>Skip to content</a>',
  ],
  bad: [
    '<a className="skip-link" href="#workbench">Skip to workbench</a>',
    '<a href={"#top"}>Up</a>',
    '<a href={`#block-${index}`}>Block</a>',
    '<a href="#workbench" onClick={() => track("skip")}>Skip</a>',
  ],
});
