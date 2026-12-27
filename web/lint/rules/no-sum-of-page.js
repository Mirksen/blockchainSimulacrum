/**
 * The leaderboard server cuts every list it sends: 20 leaders, 200 rounds of a miner. A
 * total added up from such a list is wrong as soon as there is one row more, and a miner
 * profile showed too few blocks for that reason. The server counts over all rows; the app
 * shows its total. Adding up the list is allowed only as the fallback behind `??`.
 *
 * The rule knows the rows by the counts only the server sends: proofs, rounds, miners.
 */
const COUNTS = new Set(['proofs', 'rounds', 'miners']);

const isCount = (node) => (node.type === 'MemberExpression' && !node.computed && COUNTS.has(node.property.name)) ||
  (node.type === 'Identifier' && COUNTS.has(node.name));
/** `row.proofs`, `proofs` taken out of a row, `Number(row.proofs)`, `row.proofs ?? 0`. */
const holdsCount = (node) => isCount(node) || (node.type === 'LogicalExpression' && holdsCount(node.left)) ||
  (node.type === 'CallExpression' && node.arguments.some(holdsCount));
const LOOPS = /^(?:For|While|DoWhile)/;
/** `total + row.proofs`, in any order and with further terms. */
function addsCountTo(total, node) {
  const terms = (sum) => (sum.type === 'BinaryExpression' && sum.operator === '+' ? [...terms(sum.left), ...terms(sum.right)] : [sum]);
  const parts = terms(node);
  return parts.some((part) => part.type === 'Identifier' && part.name === total) && parts.some(holdsCount);
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { page: 'The server cuts this list, so its sum is not the total. Show the total the server counted (`summary`); a sum of the list may only be the fallback behind `??`.' },
  },
  create(context) {
    const isFallback = (node) => node.parent.type === 'LogicalExpression' && node.parent.operator === '??' && node.parent.right === node;
    const report = (node) => { if (!isFallback(node)) context.report({ node, messageId: 'page' }); };

    /** A loop or forEach() around the node, inside the same function or callback. */
    function isRepeated(node) {
      for (let inner = node, outer = node.parent; outer; inner = outer, outer = outer.parent) {
        if (LOOPS.test(outer.type) && outer.body === inner) return true;
        if (/Function/.test(outer.type)) return outer.parent.type === 'CallExpression' && outer.parent.callee.property?.name === 'forEach';
      }
      return false;
    }
    return {
      // list.reduce((total, row) => total + row.proofs, 0)
      'CallExpression[callee.property.name=/^reduce(?:Right)?$/]'(node) {
        const [step] = node.arguments;
        const total = step?.params?.[0];
        if (total?.type !== 'Identifier') return;
        const returned = step.body.type === 'BlockStatement'
          ? step.body.body.filter(({ type }) => type === 'ReturnStatement').map(({ argument }) => argument) : [step.body];
        if (returned.some((sum) => sum && addsCountTo(total.name, sum))) report(node);
      },
      // for (const row of list) total += row.proofs
      AssignmentExpression(node) {
        const adds = node.operator === '+=' ? holdsCount(node.right)
          : node.operator === '=' && node.left.type === 'Identifier' && addsCountTo(node.left.name, node.right);
        if (adds && isRepeated(node)) report(node);
      },
    };
  },
};
