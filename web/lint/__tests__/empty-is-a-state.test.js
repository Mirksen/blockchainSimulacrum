import { testRule } from './testRule.js';

testRule('empty-is-a-state', {
  good: [
    // Only "no answer yet" shows nothing.
    'function Ticker() { const [rows, setRows] = useState(null); if (!rows) return null; return <List rows={rows} />; }',
    'function Ticker() { const [rows, setRows] = useState([]); if (rows.length === 0) return <p>No blocks yet</p>; return <List rows={rows} />; }',
    // What a parent hands over is the business of the parent.
    'function List({ rows }) { if (!rows.length) return null; return <ul />; }',
  ],
  bad: [
    'function Ticker() { const [rows, setRows] = useState(null); if (!rows || rows.length === 0) return null; return <List rows={rows} />; }',
    'function Ticker() { const [board, setBoard] = useState({ rows: [] }); if (!board.rows.length) { return null; } return <List rows={board.rows} />; }',
    'function Ticker() { const [rows, setRows] = React.useState([]); if (rows?.length < 1) return null; return <List rows={rows} />; }',
  ],
});
