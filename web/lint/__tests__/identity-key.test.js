import { testRule } from './testRule.js';

const app = (key, load = 'const { progress } = useMissionProgress();') => `
import * as missions from './lib/missions';
import { useMissionProgress } from './hooks/useMissionProgress';
function App() {
  ${load}
  const [collapsed] = useState(false, set);
  const active = missions.activeStep(progress);
  const lesson = active?.mission ? 'work' : undefined;
  return <ChainLab key={${key}} />;
}`;

testRule('identity-key', {
  good: [
    app("collapsed ? 'free' : 'guided'"),
    app('tour.run'),
    "import { MISSIONS } from './lib/missions'; const list = MISSIONS.map(mission => <Row key={mission.id} />);",
    // A plain element holds no work of the learner.
    "import { activeMission } from './lib/missions'; const Card = ({ progress }) => <section key={activeMission(progress).id} />;",
  ],
  bad: [
    // The chain the learner had just repaired was gone with the mission.
    app("lesson ? 'lesson' : 'free'"),
    app('active.mission.id'),
    "import { activeMission } from '../lib/missions.js'; const Rail = ({ progress }) => <HashLab key={activeMission(progress)?.id ?? 'free'} />;",
  ],
});
