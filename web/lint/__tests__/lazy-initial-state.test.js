import { testRule } from './testRule.js';

testRule('lazy-initial-state', {
  good: [
    'const [chain] = useState(() => createBlockchain(config));',
    'const [view, setView] = useState(viewFromHash);',
    'const [open, setOpen] = useState(Boolean(props.open));',
    'const seen = useRef(new Map());',
    'const [size, setSize] = useState(first ?? 4);',
    'const run = useRef({ stop: () => cancel() });',
  ],
  bad: [
    // Every render built a whole chain with new keys.
    'const blockchainRef = useRef(createBlockchain(config));',
    'const [worker] = useState(new Worker(url));',
    'const [index, setIndex] = useState(source?.index ?? defaultIndex(8));',
    'const [form, setForm] = React.useState({ id: createId() });',
  ],
});
