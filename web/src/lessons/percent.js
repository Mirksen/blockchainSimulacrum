// German sets a space before the percent sign, English does not. The lessons get their
// language as a prop; the simulator has percentText in src/lib/percentText.js.
export const percent = (value, de) => `${value}${de ? ' ' : ''}%`;
