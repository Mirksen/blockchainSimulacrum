/**
 * Some APIs need care each time: the clipboard can refuse, a WebGL context can be a slow
 * software one, a removed save is gone. Breakages came from the second place that used one
 * without that care. So each of them has one home, listed in `../oneHome.js`; everybody else
 * uses the helper there.
 */
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { insideNamed } from '../ast.js';
import rows from '../oneHome.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

export default {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { area: { enum: ['app', 'tests'] } }, additionalProperties: false }],
    messages: {
      home: '{{what}} has one home, {{home}}. Use {{use}}. {{why}}',
      nowhere: '{{what}} is not used here. Use {{use}}. {{why}}',
    },
  },
  create(context) {
    const [{ area = 'app' } = {}] = context.options;
    const file = relative(ROOT, resolve(ROOT, context.filename)).replaceAll('\\', '/');
    const listeners = {};
    for (const row of rows) {
      if ((row.area ?? 'app') !== area) continue;
      const atHome = row.home && (row.home.endsWith('/') ? file.startsWith(row.home) : file === row.home);
      if (atHome && !row.within) continue;
      const earlier = listeners[row.match];
      listeners[row.match] = node => {
        earlier?.(node);
        if (atHome && insideNamed(node, row.within)) return;
        const home = row.home && [row.home, row.within && `(${row.within.join(', ')})`].filter(Boolean).join(' ');
        context.report({ node, messageId: home ? 'home' : 'nowhere', data: { ...row, home } });
      };
    }
    return listeners;
  },
};
