import { topics } from './models.js';

export const languages = ['en', 'de'];
export const pages = ['', ...topics, 'fee-boost', 'challenge', 'classroom'];
export const url = (lang, page = '') => `${lang === 'de' ? '/de' : ''}/lessons/${page ? `${page}/` : ''}`;
export const other = lang => lang === 'de' ? 'en' : 'de';

// The static pages, prediction round, classroom review and individual labs all
// use the same prompts. The second choice must not change meaning in translation.
export const catalog = {
  en: {
    '': { choose: 'Choose an experiment', teachers: 'For teachers · 20 minutes in pairs', challenge: 'Challenge: 4 predictions', title: 'Bitcoin experiments', intro: 'Make a prediction. Follow a payment across three computers or change the conditions for mining. Then explain what you saw.' },
    fees: {
      name: 'Fees', title: 'Why is my Bitcoin payment still waiting?',
      intro: 'Computer B has two payments of the same size. X offers a fee of 1 satoshi per byte (sat/B), Z offers 20. A satoshi is the smallest unit of bitcoin. There is room for just one payment in the next block.',
      hintLabel: 'Selection hint', hint: 'B picks the higher rate.',
      question: 'B finds the next block. Which payment stays in its waiting list?',
      options: ['Z · 20 sat/B', 'X · 1 sat/B'],
      why: 'Z pays more per byte. B includes Z and keeps X for later. A has not heard about Z yet, so A would have picked X.',
      transfer: 'Could A confirm X even before it hears about Z? Try mining at A first in free play.',
      steps: ['B puts Z in block B1. X is still waiting.', 'A receives B1 and learns about Z.', 'C receives B1. C still knows nothing about X.', 'A puts X in block A2 on top of B1.', 'B receives A2 and removes X from its waiting list.', 'C receives A2. All three now agree.']
    },
    fork: {
      name: 'Forks', title: 'What if two miners find a block at once?',
      intro: 'A and B each find a block on top of the starting block G. Each block adds the same work. C receives B2 first, then A1. The number only counts the finds: B2 was found second. With equal work, a computer keeps the chain it saw first. The last block of a chain is its tip.',
      question: 'Which block does C keep as its tip after both deliveries?',
      options: ['B2', 'A1'],
      why: 'C saw B2 first. A1 adds no more work than B2, so C keeps B2. A can still prefer A1 until more work arrives.',
      transfer: 'Watch X when A switches branches. What would change if C received A1 first?',
      steps: ['A confirms X in A1.', 'B confirms Y in B2, also on G.', 'C receives B2 first.', 'C receives A1. Equal work: C keeps B2.', 'A hears about B2 but keeps A1. Its tip arrived first.', 'B extends B2 with B3. B still has not heard of X.', 'A adopts the chain with more work. X is unconfirmed again.', 'C adopts B3. The tips agree, but waiting lists can still differ.']
    },
    power: {
      name: 'Hash rate', title: 'What if half the mining power stops?',
      intro: 'The network finds a block every ten minutes on average. Half the attempts per second (the hash rate) disappear. The difficulty, which sets how rare a valid hit is, has not changed yet.',
      question: 'How long do we expect to wait for the next block?',
      options: ['10 minutes', '20 minutes'],
      why: 'Each attempt still has the same chance. Half as many attempts per second means twice the expected wait. A single block can still arrive much sooner or later.',
      transfer: 'What happens if twice as many attempts are made each second? Then try adjusting difficulty.'
    },
    halving: {
      name: 'Halving', title: 'What does a Bitcoin halving cut in half?',
      intro: 'A miner earns 8 newly issued coins (the subsidy) plus 2 in fees. Then comes a halving: the next block has half the subsidy and the same fees. These are example amounts.',
      question: 'How much does the miner earn in the next block?',
      options: ['6 coins', '5 coins'],
      why: 'The subsidy falls from 8 to 4. Fees stay at 2, so the total falls from 10 to 6. Bitcoin does this every 210,000 blocks, about every four years. The rule sets how many new coins appear, not their price. A price rise is not guaranteed.',
      transfer: 'Set fees to zero. When does the total reward also halve?'
    },
    'fee-boost': {
      title: 'Can a second payment get X into the block?',
      intro: 'X sends coins to Alice at 1 satoshi per byte (sat/B). Six other payments bid 5 sat/B, so X has to wait. Alice can already send some of those coins to Bob in a new payment, Y.',
      question: 'Which bid for Y gets both payments into the next block?',
      hintLabel: 'Selection hint', hint: 'If Y spends coins from X, the miner compares their combined fee per byte with the other bids.',
      options: ['5 sat/B', '20 sat/B']
    },
    challenge: { title: 'Four predictions', intro: 'Everyone gets the same four situations. Pick one answer each. Compare your reasoning after the last choice. No timer or account.' },
    classroom: { title: 'Classroom', intro: 'A 20-minute lesson in pairs. Share the challenge link, not this page. Collect four letters per pair and compare the predictions here without names.' }
  },
  de: {
    '': { choose: 'Ein Experiment auswählen', teachers: 'Für Lehrkräfte · 20 Minuten zu zweit', challenge: 'Challenge: 4 Vorhersagen', title: 'Bitcoin-Experimente', intro: 'Was glaubst du, was passiert? Verfolge eine Zahlung über drei Rechner oder ändere die Bedingungen beim Mining. Erkläre danach deine Beobachtung.' },
    fees: {
      name: 'Gebühren', title: 'Warum wartet meine Bitcoin-Zahlung noch?',
      intro: 'Rechner B kennt zwei gleich große Zahlungen. X bietet 1 Satoshi Gebühr pro Byte (sat/B), Z bietet 20. Ein Satoshi ist die kleinste Bitcoin-Einheit. In den nächsten Block passt nur eine Zahlung.',
      hintLabel: 'Tipp zur Auswahl', hint: 'B wählt die höhere Gebühr pro Byte.',
      question: 'B findet den nächsten Block. Welche Zahlung bleibt in seiner Warteliste?',
      options: ['Z · 20 sat/B', 'X · 1 sat/B'],
      why: 'Z zahlt mehr pro Byte. B nimmt Z in den Block auf und behält X für später. A kennt Z noch nicht und hätte deshalb X gewählt.',
      transfer: 'Kann A die Zahlung X bestätigen, bevor A von Z erfährt? Lass im freien Versuch zuerst A einen Block finden.',
      steps: ['B nimmt Z in Block B1 auf. X wartet weiter.', 'A erhält B1 und erfährt von Z.', 'C erhält B1. Von X weiß C noch nichts.', 'A nimmt X in den nächsten Block A2 auf.', 'B erhält A2 und streicht X von der Warteliste.', 'C erhält A2. Jetzt sind sich alle drei einig.']
    },
    fork: {
      name: 'Verzweigungen', title: 'Was passiert, wenn zwei Miner zugleich einen Block finden?',
      intro: 'A und B finden jeweils einen Block, der auf dem Startblock G aufbaut. Beide Blöcke zählen gleich viel Arbeit. C bekommt erst B2, dann A1. Die Nummer zählt nur die Funde: B2 wurde als Zweiter gefunden. Bei gleich viel Arbeit behält ein Rechner die Kette, die er zuerst kannte. Der letzte Block einer Kette ist ihre Spitze.',
      question: 'Welcher Block bleibt nach beiden Zustellungen für C an der Spitze?',
      options: ['B2', 'A1'],
      why: 'C hat B2 zuerst gesehen. A1 bringt nicht mehr Arbeit als B2. Deshalb bleibt C bei B2. A kann zur selben Zeit noch A1 bevorzugen.',
      transfer: 'Beobachte X, wenn A die Kette wechselt. Was würde sich ändern, wenn C zuerst A1 erhält?',
      steps: ['A bestätigt X in A1.', 'B bestätigt Y in B2, ebenfalls auf G.', 'C erhält zuerst B2.', 'C erhält A1. Gleichstand: C bleibt bei B2.', 'A erfährt von B2, bleibt aber bei A1. A kannte A1 zuerst.', 'B verlängert B2 mit B3. B kennt X noch nicht.', 'A übernimmt die Kette mit mehr Arbeit. X ist wieder unbestätigt.', 'C übernimmt B3. Die Spitzen stimmen überein, die Wartelisten können noch abweichen.']
    },
    power: {
      name: 'Rechenleistung', title: 'Was passiert, wenn die Hälfte der Mining-Leistung ausfällt?',
      intro: 'Das Netzwerk findet im Mittel alle zehn Minuten einen Block. Die Zahl der Versuche pro Sekunde (Hashrate) halbiert sich. Die Schwierigkeit legt fest, wie selten ein Treffer ist. Sie ist noch unverändert.',
      question: 'Wie lange warten wir im Mittel auf den nächsten Block?',
      options: ['10 Minuten', '20 Minuten'],
      why: 'Jeder Versuch hat dieselbe Chance wie zuvor. Halb so viele Versuche pro Sekunde verdoppeln die erwartete Wartezeit. Ein einzelner Block kann viel früher oder später kommen.',
      transfer: 'Was passiert bei doppelt so vielen Versuchen pro Sekunde? Probiere danach die Anpassung der Schwierigkeit aus.'
    },
    halving: {
      name: 'Halving', title: 'Was halbiert sich beim Bitcoin-Halving?',
      intro: 'Ein Miner erhält 8 neue Münzen und 2 weitere als Gebühren. Dann kommt ein Halving: Im nächsten Block gibt es nur noch halb so viele neue Münzen. Die Gebühren bleiben gleich. Die Beträge sind Beispiele.',
      question: 'Wie viele Münzen erhält der Miner im nächsten Block insgesamt?',
      options: ['6 Münzen', '5 Münzen'],
      why: 'Statt 8 neuer Münzen gibt es nur noch 4. Mit 2 Münzen Gebühren sinkt der Ertrag von 10 auf 6. Bei Bitcoin passiert das alle 210.000 Blöcke, etwa alle vier Jahre. Die Regel bestimmt nur die Menge neuer Münzen, nicht ihren Preis. Ein Preisanstieg ist nicht garantiert.',
      transfer: 'Setze die Gebühren auf null. Wann halbiert sich auch der gesamte Ertrag?'
    },
    'fee-boost': {
      title: 'Schafft es X mit einer zweiten Zahlung in den Block?',
      intro: 'Alice erwartet eine Zahlung X mit einer Gebühr von 1 Satoshi pro Byte (sat/B). Sechs andere Zahlungen bieten 5 sat/B. X muss warten. Alice kann schon einen Teil der erwarteten Münzen an Bob weitergeben. Diese zweite Zahlung heißt Y.',
      question: 'Mit welchem Gebot für Y kommen beide Zahlungen in den nächsten Block?',
      hintLabel: 'Tipp zur Auswahl', hint: 'Wenn Y Münzen aus X ausgibt, vergleicht der Miner die gemeinsame Gebühr pro Byte mit den anderen Geboten.',
      options: ['5 sat/B', '20 sat/B']
    },
    challenge: { title: 'Vier Vorhersagen', intro: 'Alle bekommen dieselben vier Situationen. Wähle jeweils eine Antwort. Vergleicht eure Begründungen nach der letzten Wahl. Ohne Zeitlimit und Konto.' },
    classroom: { title: 'Unterricht', intro: 'Eine Einheit für Zweiergruppen in 20 Minuten. Teile den Link zur Challenge, nicht diese Seite. Sammle pro Gruppe vier Buchstaben und vergleiche hier die Vorhersagen ohne Namen.' }
  }
};
