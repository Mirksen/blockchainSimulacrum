/**
 * Statements that belong together run inside the shared transaction() helper.
 * Two writes that commit one by one leave half a change behind when the second
 * fails: a new row stayed without its eviction, the client saw an error, and its
 * retry was refused as a duplicate. Two reads outside a transaction can show two
 * states of the database in one answer, because admin.js writes from its own process.
 *
 * The rule follows calls inside one file and takes the longest path: the two sides
 * of an `if` are not added up, a loop counts as many. A function that is only ever
 * called inside transaction() is covered by it.
 */
import { childrenOf, functionOf, isInside, ownerOf, variableOf } from './helpers/functions.js';
import { readsTable, sqlOf, writes } from './helpers/sql.js';

const HELPER = 'transaction';
const RUNS = new Set(['run', 'get', 'all', 'iterate']);
const REPEATS = new Set(['map', 'flatMap', 'forEach', 'filter', 'find', 'some', 'every', 'reduce', 'sort']);
const LOOPS = new Set(['ForStatement', 'ForOfStatement', 'ForInStatement', 'WhileStatement', 'DoWhileStatement']);
const NOTHING = { reads: 0, writes: 0 };
const READ = { reads: 1, writes: 0 };
const WRITE = { reads: 0, writes: 1 };

const add = (a, b) => ({ reads: a.reads + b.reads, writes: a.writes + b.writes });
const larger = (a, b) => ({ reads: Math.max(a.reads, b.reads), writes: Math.max(a.writes, b.writes) });
const twice = (a) => add(a, a);
const isMany = ({ reads, writes: changes }) => reads > 1 || changes > 1;
const isHelperCall = (node) => node.type === 'CallExpression' &&
  (node.callee.name === HELPER || node.callee.property?.name === HELPER);
const isFunction = (node) => /Function/.test(node?.type ?? '');
const leaves = (node) => /^(?:Return|Throw|Continue|Break)Statement$/.test(node?.type ?? '') ||
  (node?.type === 'BlockStatement' && leaves(node.body.at(-1)));

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      writes: 'Several writes that belong together commit one by one here: run them inside transaction(() => …).',
      reads: 'This answer reads the tables more than once and could mix two states: run the reads inside transaction(() => …).',
      helper: 'Open a transaction only in the shared transaction() helper; it also rolls back.',
      async: 'transaction() ends when its function returns: await before it, not inside.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    const { visitorKeys } = sourceCode;
    const functions = [];
    const costs = new Map();

    /** The SQL behind `statement.run(…)`: a prepared constant or prepare() in place. */
    function statementOf(node) {
      let source = node;
      if (node.type === 'Identifier') source = variableOf(node, sourceCode)?.defs[0]?.node.init;
      return source?.type === 'CallExpression' && source.callee.property?.name === 'prepare' ? sqlOf(source.arguments[0]) : null;
    }

    function callCost(node) {
      const { callee } = node;
      const method = callee.type === 'MemberExpression' ? callee.property.name : null;
      const sql = RUNS.has(method) ? statementOf(callee.object) : method === 'exec' ? sqlOf(node.arguments[0]) : null;
      if (sql !== null) return writes(sql) ? WRITE : readsTable(sql) ? READ : NOTHING;
      const called = functionOf(callee, sourceCode);
      if (!called) return NOTHING;
      const cost = functionCost(called);
      // A function with too many statements is reported itself, not once more at each caller.
      return isMany(cost) ? NOTHING : cost;
    }

    function costOf(node) {
      if (!node || isHelperCall(node) || isFunction(node)) return NOTHING;
      if (node.type === 'BlockStatement' || node.type === 'Program') return costOfList(node.body);
      if (node.type === 'IfStatement' || node.type === 'ConditionalExpression') {
        return add(costOf(node.test), larger(costOf(node.consequent), costOf(node.alternate)));
      }
      if (node.type === 'SwitchStatement') {
        return node.cases.reduce((most, { consequent }) => larger(most, costOfList(consequent)), costOf(node.discriminant));
      }
      if (LOOPS.has(node.type)) return twice(costOf(node.body));
      let cost = childrenOf(node, visitorKeys).reduce((sum, child) => add(sum, costOf(child)), NOTHING);
      if (node.type === 'CallExpression') {
        cost = add(cost, callCost(node));
        // A function handed over runs too, once per element for the array methods.
        for (const given of node.arguments.filter(isFunction)) {
          const inner = costOf(given.body);
          cost = add(cost, REPEATS.has(node.callee.property?.name) ? twice(inner) : inner);
        }
      }
      return cost;
    }

    function costOfList(nodes) {
      let cost = NOTHING;
      for (const [index, node] of nodes.entries()) {
        if (node.type === 'IfStatement' && !node.alternate && leaves(node.consequent)) {
          return add(add(cost, costOf(node.test)), larger(costOf(node.consequent), costOfList(nodes.slice(index + 1))));
        }
        cost = add(cost, costOf(node));
        if (leaves(node)) break;
      }
      return cost;
    }

    function functionCost(node) {
      if (!costs.has(node)) {
        costs.set(node, NOTHING); // A function that calls itself is counted once.
        costs.set(node, costOf(node.body));
      }
      return costs.get(node);
    }

    function inTransaction(node) {
      for (let inner = node, outer = node.parent; outer; inner = outer, outer = outer.parent) {
        if (isHelperCall(outer) && outer.arguments.includes(inner)) return true;
      }
      return false;
    }

    const nameOf = (node) => (node.type === 'FunctionDeclaration' ? node.id
      : node.parent.type === 'VariableDeclarator' ? node.parent.id : null);

    /** Every use of the function is a call inside transaction(), or inside another covered function. */
    function isCovered(node, seen = new Set()) {
      if (inTransaction(node)) return true;
      const name = nameOf(node);
      if (!name || seen.has(node)) return false;
      seen.add(node);
      const variable = variableOf(name, sourceCode);
      const uses = (variable?.references ?? []).map(({ identifier }) => identifier).filter((use) => !isInside(use, node) && use !== name);
      return uses.length > 0 && uses.every((use) => inTransaction(use) ||
        (use.parent.type === 'CallExpression' && isFunction(ownerOf(use)) && isCovered(ownerOf(use), seen)));
    }

    /** A function written as an argument is part of the function around it. */
    const isPartOfAnother = (node) => node.parent.type === 'CallExpression' && node.parent.arguments.includes(node);

    return {
      ':function'(node) { functions.push(node); },
      CallExpression(node) {
        if (isHelperCall(node) && node.arguments[0] && functionOf(node.arguments[0], sourceCode)?.async) {
          context.report({ node, messageId: 'async' });
        }
        if (node.callee.property?.name !== 'exec' || !/^\s*(?:BEGIN|SAVEPOINT)\b/i.test(sqlOf(node.arguments[0]) ?? '')) return;
        const owner = ownerOf(node);
        if (!isFunction(owner) || nameOf(owner)?.name !== HELPER) context.report({ node, messageId: 'helper' });
      },
      'Program:exit'(program) {
        const report = (node, cost) => {
          if (isMany(cost)) context.report({ loc: (nameOf(node) ?? node).loc, messageId: cost.writes > 1 ? 'writes' : 'reads' });
        };
        for (const node of functions) if (!isPartOfAnother(node) && !isCovered(node)) report(node, functionCost(node));
        const cost = costOfList(program.body);
        if (isMany(cost)) context.report({ loc: program.body[0].loc, messageId: cost.writes > 1 ? 'writes' : 'reads' });
      },
    };
  },
};
