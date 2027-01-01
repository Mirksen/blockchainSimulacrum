/**
 * What has exactly one home, for the rule `pow/one-home`. A row is one object:
 *
 *   what    the thing, as the message names it
 *   match   an ESLint selector for its use (https://eslint.org/docs/latest/extend/selectors)
 *   home    the one file (or folder, with a final `/`) that may use it, from the root of the
 *           repository; null when nobody may, because `use` replaces it everywhere
 *   within  optional: the functions or JSX attributes in the home that may use it
 *   use     what everybody else calls instead
 *   why     what went wrong without it
 *   area    'tests' for a row about unit tests; the others are about the app
 *
 * `__tests__/one-home.test.js` fails when a home is gone or no longer contains its thing, so
 * a row that protects nothing does not stay here.
 *
 * @type {{ what: string, match: string, home: string | null, within?: string[], use: string, why: string, area?: 'tests' }[]}
 */
export default [
  {
    what: 'The clipboard',
    match: 'MemberExpression[property.name="clipboard"], ObjectPattern > Property[key.name="clipboard"]',
    home: 'web/src/lib/clipboard.js',
    use: '`copyText` from lib/clipboard.js, or the hook `useCopy`',
    why: 'The browser can refuse or answer late, and the page said "Copied" anyway.',
  },
  {
    what: 'A WebGL context',
    match: 'CallExpression[callee.property.name="getContext"][arguments.0.value=/webgl/]',
    home: 'web/src/components/workbench/webgl.js',
    use: '`hardwareWebgl` from components/workbench/webgl.js',
    why: 'Browsers also hand out slow software renderers, and those took the frames of a block find.',
  },
  {
    what: 'Whether the focus is free',
    match: 'BinaryExpression[left.property.name="activeElement"][right.object.name="document"][right.property.name="body"]',
    home: 'web/src/lib/keepFocus.js',
    use: '`focusIsFree` from lib/keepFocus.js',
    why: 'While a block is mined the focus waits on a control nearby, and the next step took that for the choice of the visitor.',
  },
  {
    what: 'An audio context',
    match: 'NewExpression[callee.name=/AudioContext$/], NewExpression[callee.property.name=/AudioContext$/]',
    home: 'web/src/lib/sound.js',
    within: ['unlockMiningAudio'],
    use: 'the shared context that `unlockMiningAudio` opens during a click',
    why: 'Browsers keep a context silent that was opened outside a click, and each one that is not closed stays.',
  },
  {
    what: 'Removing saved data',
    match: 'CallExpression[callee.property.name="removeItem"], CallExpression[callee.property.name="clear"][callee.object.name=/[sS]torage$/]',
    home: 'web/src/lib/chainStore.js',
    within: ['prepareChain', 'loadChain', 'clearChain'],
    use: '`clearChain` for a restart the visitor confirmed; saving and loading keep what is there',
    why: 'A save that did not fit removed the older one, and a reload lost the whole chain.',
  },
  {
    what: 'The restart of the chain',
    match: 'MemberExpression[property.name="reset"]:matches([object.name="actions"], [object.property.name="actions"])',
    home: 'web/src/App.jsx',
    within: ['onRestart', 'confirmLower'],
    use: 'the confirmation dialog (`setRestarting(true)`)',
    why: 'A second way to it deleted the saved chain without asking.',
  },
  {
    what: 'A hash or signature library',
    match: ':matches(ImportDeclaration, ImportExpression, ExportNamedDeclaration, ExportAllDeclaration)[source.value=/^(crypto-js|elliptic|hash\\.js|bcrypto|@noble\\u002f|@scure\\u002f)/]',
    home: 'web/src/lib/',
    use: 'the function of the model in src/lib, such as `createHash()` or `runSearch`',
    why: 'A component computed an ID with its own formula, and a hook searched nonces on the page thread.',
  },
  {
    what: 'The time between two blocks',
    match: 'BinaryExpression[operator="-"]:matches([left.property.name="time"], [left.expression.property.name="time"]):matches([right.property.name="time"], [right.expression.property.name="time"])',
    home: 'web/src/lib/difficulty.js',
    use: '`secondsBetween` or `averagePace` from lib/difficulty.js',
    why: 'The page showed another average than the one the difficulty check decides with.',
  },
  {
    what: 'A sum of measured hash rates',
    match: 'CallExpression[callee.property.name="reduce"] > ArrowFunctionExpression MemberExpression[property.name=/^(hashrate|rate)$/]',
    home: null,
    use: 'the hashpower (`shareOf` from components/workbench/minerDetailsModel.js)',
    why: 'A miner that has not raced yet has no rate, and its odds showed 0 %.',
  },
  {
    what: 'The hash rate',
    match: 'BinaryExpression[operator="/"][left.property.name=/^(iterations|attempts)$/]:has(MemberExpression.right[property.name="elapsedMs"], .right MemberExpression[property.name="elapsedMs"])',
    home: 'web/src/components/workbench/minerDetailsModel.js',
    use: '`rateOf` from components/workbench/minerDetailsModel.js',
    why: 'Two formulas showed two rates for the same miner.',
  },
  {
    what: 'Counting zeros to decide whether a hash wins',
    match: 'BinaryExpression[operator=">="][left.property.name=/zeros$/i][right.name="difficulty"]',
    home: null,
    use: '`meetsTarget(hash, bits)` from shared/bitcoin-block.mjs',
    why: 'A hash can have enough zeros and still be above the target.',
  },
  {
    what: 'The mempool as the content of the next block',
    match: 'Property[key.name=/^(txCount|included)$/] > MemberExpression.value[property.name="length"]:matches([object.name="memPool"], [object.property.name="memPool"])',
    home: null,
    use: 'the block template of the ledger (`nextBlock.template.included`)',
    why: 'Payments that do not fit were shown in the block.',
  },
  {
    what: 'Coins added up',
    match: 'CallExpression[callee.property.name="reduce"] > ArrowFunctionExpression BinaryExpression[operator="+"] MemberExpression[property.name=/^(amount|fee|transactionFee)$/]',
    home: 'web/src/lib/',
    use: 'a figure of the model in src/lib, such as `subsidy`, `fees` or `ledger()`',
    why: 'A component added up the rewards with their fees and called them newly mined coins.',
  },
  {
    what: 'A difficulty set by an effect',
    match: 'CallExpression[callee.name=/^use(Layout)?Effect$/] CallExpression:matches([callee.name="setDifficulty"], [callee.property.name="setDifficulty"])',
    home: null,
    use: 'the adjustment in `acceptBlock` (src/lib/blockchain.js), which belongs to the chain',
    why: 'A component remembered the height of its last adjustment, and after a restart the new chain got none.',
  },
  {
    what: 'An observer for sizes',
    match: 'NewExpression[callee.name="ResizeObserver"], NewExpression[callee.property.name="ResizeObserver"]',
    home: 'web/src/lib/onResize.js',
    use: '`onResize` from lib/onResize.js',
    why: 'Measuring, scrolling or setting state inside its callback makes Safari report a resize loop.',
  },
  {
    what: 'A shortened hash or transaction id',
    match: 'TemplateLiteral:has(> TemplateElement[value.raw=/…|\\.\\.\\./]) > CallExpression[callee.property.name=/^(slice|substring|substr)$/], BinaryExpression[operator="+"][right.value=/^(…|\\.\\.\\.)/] > CallExpression.left[callee.property.name=/^(slice|substring|substr)$/], JSXExpressionContainer:has(> CallExpression[callee.property.name=/^(slice|substring|substr)$/]) + JSXText[value=/^(…|\\.\\.\\.)/]',
    home: 'web/src/lib/shortHash.js',
    use: '`shortHash(hash, prefix)` from lib/shortHash.js',
    why: 'Every place cut a hash in its own way, so nobody could compare them.',
  },
  {
    what: 'The name of a wallet, made from its public key',
    match: 'CallExpression[callee.property.name=/^(slice|substring|substr)$/]:matches([callee.object.name=/publicKey$/i], [callee.object.property.name=/publicKey$/i])',
    home: null,
    use: 'the names of the chain (`describeTx` from lib/tx/describe.js)',
    why: 'The history of a wallet named its partners by eight characters of their key, although the chain knew them.',
  },
  {
    what: 'Smooth scrolling',
    match: 'Literal[value="smooth"]',
    home: 'web/src/components/workbench/motion.js',
    use: '`scrollBehavior` from components/workbench/motion.js',
    why: 'It has to stay off for visitors who asked for less motion.',
  },
  {
    what: 'An animation played backwards',
    match: 'Property[key.name="direction"] Literal[value=/reverse/]',
    home: null,
    use: 'an animation that starts from what is on screen now (`getComputedStyle`, see useBlockZoom.js)',
    why: 'It starts at its end state, so closing a view that was still opening made it jump to full size.',
  },
  {
    what: 'A POST that ends with the page',
    match: 'ObjectExpression:has(> Property[key.name="method"][value.value="POST"]):has(> Property[key.name="headers"]):not(:has(> Property[key.name="keepalive"][value.value=true]))',
    home: null,
    use: '`keepalive: true`',
    why: 'Reports sent while the visitor left were lost.',
  },
  {
    what: 'The selector :focus-visible',
    match: 'Literal[value=/:focus-visible/]',
    home: 'web/src/lib/focusVisible.js',
    use: '`focusVisible` from lib/focusVisible.js',
    why: 'Older browsers throw on a selector they do not know.',
  },
  {
    area: 'tests',
    what: 'A test clock that is moved by hand',
    match: 'CallExpression[callee.property.name=/^(mockReturnValue|setSystemTime)/] > BinaryExpression:has(CallExpression[callee.object.name="Date"][callee.property.name="now"])',
    home: null,
    use: 'the time of the newest block plus the wanted seconds',
    why: 'The clock ran behind the chain, the pace became zero, the difficulty rose and the tests ran into their time limit.',
  },
  {
    what: 'Reading a decimal comma',
    match: 'CallExpression[callee.property.name="replace"][arguments.0.value=","][arguments.1.value="."]',
    home: 'web/src/components/workbench/blockView.js',
    within: ['typedDecimal'],
    use: '`typedDecimal` from components/workbench/blockView.js',
    why: 'Two fields took the comma only on the German page, and an iPhone from a country with a comma has no point on its keypad.',
  },
  {
    what: 'A field for a fraction that takes the point alone',
    match: 'JSXOpeningElement:has(JSXAttribute[name.name="inputMode"][value.value="decimal"]):not(:has(CallExpression[callee.name="typedDecimal"]))',
    home: null,
    use: '`typedDecimal` from components/workbench/blockView.js on what was typed',
    why: 'The keypad of a phone follows its region and not the language of the page, so "0,5" was refused.',
  },
  {
    what: 'A number field of the browser for a fraction',
    match: 'JSXOpeningElement:has(JSXAttribute[name.name="type"][value.value="number"]):has(JSXAttribute[name.name="step"])',
    home: null,
    use: '`inputMode="decimal"` with `localDecimal` and `typedDecimal` from components/workbench/blockView.js',
    why: 'Safari leaves out a comma it does not expect: 7,5 seconds became 75, without a word.',
  },
  {
    what: 'Scrolling the page by a distance',
    match: 'CallExpression[callee.property.name="scrollBy"][callee.object.name=/^(window|globalThis)$/], CallExpression[callee.name="scrollBy"]',
    home: null,
    use: '`window.scrollTo` with the position from before the change plus the distance (`SteadyPage` in components/workbench/ChangeNotes.jsx)',
    why: 'When something on the page goes, the browser may have moved it already, and Mine block jumped by the same distance again.',
  },
  {
    what: 'A button that closes something',
    match: 'JSXOpeningElement[name.name="button"]:has(JSXAttribute[name.name="aria-label"] CallExpression[callee.name="t"][arguments.0.value=/^Close\\b/])',
    home: null,
    use: '`CloseButton`',
    why: 'Each dialog had its own, and the smallest was too small for a finger.',
  },
];
