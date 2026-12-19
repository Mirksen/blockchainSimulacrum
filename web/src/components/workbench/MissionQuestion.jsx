import { useEffect, useRef } from 'react';
import { SOLUTIONS } from '../../lib/missions';
import { questions } from '../../lib/missionQuestions';
import { createHints } from '../../lib/hints';
import './MissionQuestion.css';

const { hint } = createHints({
  predict: { text: 'Choose what you expect, then try the experiment. You can change your prediction before the first step, or just explore.' },
  explain: { text: 'Apply the idea to a different case. If your answer misses something, use the explanation and try again.' }
});

export default function MissionQuestion({ id, progress, report }) {
  const { prediction, review, retry, observation, recap } = progress;
  const panel = useRef(null);
  const previous = useRef(review);
  useEffect(() => {
    // Never steal focus from the live experiment or an open dialog. On small
    // screens the rail is above the experiment, often outside the viewport.
    if (review && !previous.current && panel.current?.offsetWidth && !document.querySelector('dialog[open]')) {
      panel.current.scrollIntoView({ block: 'nearest' });
    }
    previous.current = review;
  }, [review]);
  const question = questions[id];
  const solved = questions[recap];
  if (review) {
    const { ask, choices, expected, options, reason, observed } = question;
    return <section ref={panel} className="mission-question is-current" aria-label="Apply the idea">
      <div aria-live="polite">
        <b>Apply the idea</b>
        {observation != null && observed && <p>{observed(observation)}</p>}
        <p>{prediction != null && <strong>{prediction === expected ? 'As predicted' : 'You predicted'}: {options[prediction]}. </strong>}
          {prediction != null && prediction !== expected && <>Instead: {options[expected]}. </>}{reason}</p>
      </div>
      <fieldset><legend>{ask}</legend>
        {choices.map(([label], choice) => <button key={label} type="button" {...hint('explain')}
          onClick={() => report({ type: 'explain', id, choice })}>{label}</button>)}
      </fieldset>
      <p className="mission-question-retry" aria-live="polite">{retry != null && <><strong>Try again. </strong>{choices[retry][1]}</>}</p>
    </section>;
  }
  if (progress.step) return null;
  return <div ref={panel} className="mission-question">
    {solved && <p className="mission-question-solved" role="status"><strong>Exactly. </strong>{solved.choices[SOLUTIONS[recap]][1]}</p>}
    {question && <fieldset><legend><b>Predict · optional</b>{question.predict}</legend>
      {question.options.map((label, choice) => <button type="button" key={label} aria-pressed={prediction === choice}
        {...hint('predict')} onClick={() => report({ type: 'predict', id, choice })}>{label}</button>)}
    </fieldset>}
  </div>;
}
