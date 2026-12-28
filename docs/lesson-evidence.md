# Decision labs: publication checks

The home page (`web/index.html`) describes mining, sending and editing simulated coins; its preview depicts the workbench. The starting choices (`StartChoice.jsx`) offer Basics, free play, Panorama and direct questions. Neither page currently provides an indexable lesson per question. Keep the existing simulator, including its languages, English and German, and its analytics controls. Provide a separate, linked path for a first experiment and a class using the same fixed conditions. Do not promise learning gains, measured reach or a live multiplayer network.

## Claims before publication

- Waiting payments: proven by `web/src/lessons/network.js` (`pending`, `advance`). One slot, independent equal-sized payments. The node only considers local pending payments and picks the highest rate. Not the simulator's full package selection.
- Competing blocks: `network.js` (`advance`, `replay`) delivers histories out of order. Equal work keeps the local tip; more work replaces it. A payment missing from the new branch can wait again. Blocks are symbolic, not actual Bitcoin proofs.
- Network replay: `web/src/lessons/networkTime.js` and `web/src/__tests__/networkTime.test.js`. A cut holds in-flight and new messages. The same split with a different third miner changes which payment returns to the mempool. Times are illustrative. No peer discovery, network traffic, actual mining or double spends.
- Timing: `web/src/lessons/models.js:3-7`. A ten-minute baseline at fixed difficulty and half the rate gives twenty expected minutes. No prediction of individual arrival times or exact Bitcoin adjustment.
- Halving: `models.js:9-12`. Fictional subsidy 8 → 4, plus fees. No price variable and no promised market outcome.
- Challenge: `models.js:14-30` defines four binary predictions in fixed order. Only compare self-reported answers, never describe results as authenticated. No measured class results yet.
- Versions of the same lesson in German and English: verify reciprocal links, language, title, first question, choices, outcome and follow-up on every generated route. The language switch starts the exercise over. Tutorial recordings show these same model states, without narration or added results.

## First evaluation

Use one unassisted round with five first-time learners, from the home page to the fee question. Count how many reach the first explanation without help. Below four of five, revise discovery before adding more routes. Record the first causal explanation separately using the classroom observation sheet. These are usability observations, not a population rate. Do not infer visits to the lesson pages from simulator analytics. Indexability is checked via static HTML, canonical links and the sitemap; search ranking is not measured by this test.
