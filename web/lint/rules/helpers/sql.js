/** The SQL in a string or template; a name filled in with ${…} stands as `$`. */
export function sqlOf(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis.map((part) => part.value.cooked).join('$');
  return null;
}

export const writes = (sql) => /^\s*(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql) ||
  (/^\s*WITH\b/i.test(sql) && /\)\s*(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql));
/** `PRAGMA data_version` or `SELECT total_changes()` ask the connection, not a table. */
export const readsTable = (sql) => !writes(sql) && /\bFROM\b/i.test(sql);
