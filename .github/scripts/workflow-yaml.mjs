// Reads the part of YAML that the files in .github/ use: nested maps and lists, one-line
// `[a, b]` and `{ a: b }`, quoted text, block text (`|`, `>`) and comments. Anything else is an
// error, never a guess: a check that misreads a workflow would pass without looking at it.
//
// `lineOf(node, key)` tells where an entry stands, for a finding that names its line.
const LINES = Symbol('lines');
export const lineOf = (node, key) => node?.[LINES]?.[key] ?? 1;

const KEY = /^("[^"]*"|'[^']*'|[^\s#[\]{}&*!|>%@`,'"-][^#]*?|-[^\s#][^#]*?)\s*:(?=\s|$)/;

export function parseYaml(text) {
  const rows = text.split('\n').map((raw, index) => ({ raw, line: index + 1, indent: raw.search(/\S|$/) }));
  let at = 0;
  const fail = (line, why) => { throw new Error(`line ${line}: ${why}`); };
  const skip = () => { while (at < rows.length && /^\s*(#.*)?$/.test(rows[at].raw)) at += 1; };
  const node = (value) => Object.assign(value, { [LINES]: {} });

  // Text up to a comment, outside quotes.
  function bare(source) {
    let quote = '';
    for (let i = 0; i < source.length; i += 1) {
      const c = source[i];
      if (quote) { if (c === quote) quote = ''; } else if ((c === '"' || c === "'") && /^$|[\s[{,:]$/.test(source.slice(0, i))) quote = c;
      else if (c === '#' && (i === 0 || /\s/.test(source[i - 1]))) return source.slice(0, i).trimEnd();
    }
    return source.trimEnd();
  }

  function scalar(source, line) {
    if (/^"(?:[^"\\]|\\.)*"$/.test(source)) return JSON.parse(source);
    if (/^'(?:[^']|'')*'$/.test(source)) return source.slice(1, -1).replaceAll("''", "'");
    if (/^["'&*!%@`]/.test(source)) fail(line, `cannot read ${source}`);
    if (source === 'true' || source === 'false') return source === 'true';
    if (source === '' || source === 'null' || source === '~') return null;
    return /^-?\d+(\.\d+)?$/.test(source) ? Number(source) : source;
  }

  function flow(source, line) {
    let i = 0;
    const space = () => { while (/\s/.test(source[i] ?? '')) i += 1; };
    function value() {
      space();
      const close = { '[': ']', '{': '}' }[source[i]];
      if (!close) {
        const found = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,[\]{}]+?)(?=\s*(?:[,\]}]|:\s|$))/.exec(source.slice(i)) ?? fail(line, `cannot read ${source}`);
        i += found[0].length;
        return scalar(found[1], line);
      }
      const result = node(close === ']' ? [] : {});
      i += 1;
      for (space(); source[i] !== close; space()) {
        if (i >= source.length) fail(line, `${close} is missing`);
        const first = value();
        space();
        if (close === ']') { result.push(first); result[LINES][result.length - 1] = line; } else {
          if (source[i] !== ':') fail(line, 'a map entry needs `key: value`');
          i += 1;
          result[first] = value();
          result[LINES][first] = line;
          space();
        }
        if (source[i] === ',') i += 1; else if (source[i] !== close) fail(line, `cannot read ${source.slice(i)}`);
      }
      i += 1;
      return result;
    }
    const result = value();
    space();
    if (i < source.length) fail(line, `cannot read ${source.slice(i)}`);
    return result;
  }

  function blockText(style, parent) {
    const lines = [];
    while (at < rows.length && (rows[at].indent > parent || !rows[at].raw.trim())) lines.push(rows[at++].raw);
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)));
    const body = lines.map((line) => line.slice(indent));
    return (style[0] === '|' ? body.join('\n') : body.join('\n').replace(/(\S)\n(?=\S)/g, '$1 ')) + (style.endsWith('-') ? '' : '\n');
  }

  // What stands behind `key:` or `- `. `parent` is the column of that key or dash.
  function inline(source, parent, line, isMapValue) {
    const rest = bare(source);
    at += 1;
    if (/^[|>][-+]?$/.test(rest)) return blockText(rest, parent);
    if (rest) return /^[[{]/.test(rest) ? flow(rest, line) : scalar(rest, line);
    skip();
    const next = rows[at];
    const listBelowKey = isMapValue && next?.indent === parent && /^-(\s|$)/.test(next.raw.trim());
    return next && (next.indent > parent || listBelowKey) ? block(next.indent) : null;
  }

  function block(indent) {
    const isList = /^-(\s|$)/.test(rows[at].raw.slice(indent));
    const result = node(isList ? [] : {});
    for (skip(); at < rows.length && rows[at].indent === indent; skip()) {
      const { raw, line } = rows[at];
      const content = raw.slice(indent);
      if (isList !== /^-(\s|$)/.test(content)) { if (isList) break; fail(line, 'a list entry between map entries'); }
      if (isList) {
        const entry = content.slice(1).trimStart();
        result[LINES][result.length] = line;
        // `- key: value` opens a map whose column is that of the key.
        if (KEY.test(entry) && !/^[[{]/.test(entry)) {
          const column = indent + content.length - entry.length;
          rows[at] = { raw: ' '.repeat(column) + entry, line, indent: column };
          result.push(block(column));
        } else result.push(inline(entry, indent, line, false));
        continue;
      }
      const key = KEY.exec(content) ?? fail(line, `cannot read ${content}`);
      const name = String(scalar(key[1], line));
      if (Object.hasOwn(result, name)) fail(line, `${name} twice`);
      result[LINES][name] = line;
      result[name] = inline(content.slice(key[0].length).trimStart(), indent, line, true);
    }
    if (at < rows.length && rows[at].indent > indent) fail(rows[at].line, 'unexpected indentation');
    return result;
  }

  skip();
  if (at >= rows.length) return null;
  const result = block(rows[at].indent);
  if (at < rows.length) fail(rows[at].line, 'unexpected indentation');
  return result;
}
