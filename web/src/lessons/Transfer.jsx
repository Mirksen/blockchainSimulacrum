import { useState } from 'react';

// A fresh case after the guided trace, independent of free-play state.
const cases = {
  fees: {
    en: ['A knows only X and finds a block first. Can X get in before Z?', 'Yes', 'No',
      'A can select X. A local waiting list is not a network-wide queue.', 'B’s higher offer is not visible to A. Restart free play and mine at A first.'],
    de: ['Nur X ist A bekannt. A findet zuerst einen Block. Kann X vor Z hineinkommen?', 'Ja', 'Nein',
      'A kann X wählen. Jeder Rechner hat seine eigene Warteliste.', 'A kennt das höhere Angebot bei B nicht. Starte den freien Versuch neu und lass zuerst A einen Block finden.'],
    correct: 0
  },
  fork: {
    en: ['X was in A1. A switches to a branch without X. Is X still confirmed for A?', 'Yes', 'No',
      'A1 is on the old branch. Choose Play network and compare who finds the third block. Watch X when the nodes reconnect.', 'The new branch contains no X. A may still keep X in its waiting list.'],
    de: ['X stand in A1. A wechselt auf einen Zweig ohne X. Ist X für A noch bestätigt?', 'Ja', 'Nein',
      'A1 steht auf dem alten Zweig. Wähle „Netzwerk abspielen“ und ändere, wer den dritten Block findet. Beobachte X beim Wiederverbinden.', 'Im neuen Zweig fehlt X. A kann X trotzdem in der Warteliste behalten.'],
    correct: 1
  },
  power: {
    en: ['At 200% power and unchanged difficulty, what is the expected wait?', '10 minutes', '5 minutes',
      'Ten minutes would require an adjustment. Set attempts to 200% and turn adjustment off.', 'Twice as many attempts per second halve the expected wait. No individual block has a deadline.'],
    de: ['Bei 200 % Leistung und unveränderter Schwierigkeit: Wie lange wartet man im Mittel?', '10 Minuten', '5 Minuten',
      'Zehn Minuten setzen hier eine Anpassung voraus. Stelle 200 % ein und schalte die Anpassung aus.', 'Doppelt so viele Versuche pro Sekunde halbieren die mittlere Wartezeit. Für einen einzelnen Block gibt es keine Frist.'],
    correct: 1
  },
  halving: {
    en: ['Keep fees constant. When does the total payout fall by exactly half?', 'Only at zero fees', 'At every fee level',
      'With no fees the payout is just the subsidy: 8 becomes 4.', 'Move the slider to 4. The payout goes from 12 to 8, not 6. Fees are not halved.'],
    de: ['Bei gleichbleibenden Gebühren: Wann halbiert sich der gesamte Ertrag genau?', 'Nur ohne Gebühren', 'Bei jeder Gebührenhöhe',
      'Ohne Gebühren bleibt nur die Ausgabe neuer Münzen: Aus 8 werden 4.', 'Stelle den Regler auf 4. Aus 12 werden 8, nicht 6. Die Gebühren halbieren sich nicht.'],
    correct: 0
  }
};

export function Transfer({ lang, topic }) {
  const [picked, setPicked] = useState(null);
  const example = cases[topic];
  const [prompt, a, b, whyA, whyB] = example[lang];
  const de = lang === 'de';
  return <section className="lesson-transfer">
    <h2>{de ? 'Ein neuer Fall' : 'A new case'}</h2>
    <p className="transfer">{prompt}</p>
    <div className="actions">{[a, b].map((label, index) => <button key={label} type="button" className="btn btn-default"
      aria-pressed={picked === index} onClick={() => setPicked(index)}>{label}</button>)}</div>
    <p role="status">{picked !== null && <><strong>{picked === example.correct ? (de ? 'Genau. ' : 'Exactly. ') : (de ? 'Prüfe noch einmal. ' : 'Check again. ')}</strong>{picked ? whyB : whyA}</>}</p>
  </section>;
}
