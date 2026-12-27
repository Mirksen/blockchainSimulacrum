/**
 * A query that ranks (ROW_NUMBER, SUM … OVER) keeps its rows narrow and its windows few.
 * SQLite copies every column of every row once per window: with `SELECT *` and a second
 * window for the total, the leaderboard took about four seconds at 20,000 rows. Rank only
 * the keys, name one WINDOW for every function, and join the winners to their full rows.
 */
import { sqlOf } from './helpers/sql.js';

const words = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** The column list of every SELECT in the statement; what is in brackets inside a list stays in it. */
function selectLists(sql) {
  const lists = [];
  const text = sql.replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
  for (const { index } of text.matchAll(/\bSELECT\b/gi)) {
    let depth = 0;
    let end = index + 'SELECT'.length;
    for (; end < text.length; end += 1) {
      if (text[end] === '(') depth += 1;
      if (text[end] === ')') depth -= 1;
      if (depth < 0 || (depth === 0 && /^\bFROM\b/i.test(text.slice(end, end + 5)) && /\W/.test(text[end - 1]))) break;
    }
    lists.push(text.slice(index + 'SELECT'.length, end));
  }
  return lists;
}

/** The part of a list that is not in brackets. */
function outside(list) {
  let depth = 0;
  return [...list].filter((char) => {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    return depth === 0 && char !== ')';
  }).join('');
}

function windowsOf(list) {
  const windows = new Set();
  for (const { index, 0: over } of list.matchAll(/\bOVER\s*/gi)) {
    const rest = list.slice(index + over.length);
    if (!rest.startsWith('(')) { windows.add(words(rest.match(/^\w+/)?.[0] ?? '')); continue; }
    let depth = 0;
    let end = 0;
    do { if (rest[end] === '(') depth += 1; if (rest[end] === ')') depth -= 1; end += 1; } while (depth > 0 && end < rest.length);
    windows.add(words(rest.slice(1, end - 1)));
  }
  return windows;
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      wide: 'This ranking copies whole rows (`*`) through a window function: rank only the keys and join the winners to their rows.',
      windows: 'Each different window copies and sorts all rows again: name one WINDOW and use it for every function, or GROUP BY.',
    },
  },
  create(context) {
    function check(node) {
      const sql = sqlOf(node);
      if (!sql || !/\bOVER\b/i.test(sql)) return;
      for (const list of selectLists(sql)) {
        const windows = windowsOf(outside(list).match(/\bOVER\b/i) ? list : '');
        if (windows.size > 0 && /(?:^|[\s,.])\*\s*(?:,|$)/.test(outside(list).trim())) context.report({ node, messageId: 'wide' });
        if (windows.size > 1) context.report({ node, messageId: 'windows' });
      }
    }
    return { Literal: check, TemplateLiteral: check };
  },
};
